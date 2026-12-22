import { heightLimits, tollStations } from '../api/nvdb';
import { bboxOf, distToLineKm } from '../lib/geo';
import type { GeoPoint } from '../types';

export interface LegCheck {
  tolls: { name: string; nok: number }[];
  tollNok: number;
  /** Durchfahrten, die für den Camper zu niedrig sind */
  tooLow: { name: string; heightM: number; kind: string }[];
  /** Straßendatenbank nicht erreichbar */
  failed?: boolean;
}

/** Stationen gelten als „auf der Route“, wenn sie höchstens so weit von der Linie entfernt sind. */
const ON_ROUTE_KM = 0.08;

/** Auf- und Abfahrten kosten nur, wenn man genau dort abfährt. Die Route streift sie oft nur. */
const RAMP = /^(på og avkjøring|påkjøring|avkjøring)\b/i;

/**
 * Fasst Mautstationen einer Etappe zusammen: Rampen fallen weg, Stationen einer Passiergruppe
 * (Stundenregel, z. B. der Osloer Ring) und gleichnamige Stationen beider Richtungen zählen einmal,
 * mit dem höchsten Preis.
 */
export function sumTolls(stations: { name: string; nok: number; group?: number | null }[]): { name: string; nok: number }[] {
  const by = new Map<string, { name: string; nok: number }>();
  for (const s of stations) {
    if (RAMP.test(s.name.trim()) || s.nok <= 0) continue;
    const key = s.group != null ? `g${s.group}` : `n${s.name.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    const prev = by.get(key);
    if (!prev || s.nok > prev.nok) by.set(key, { name: s.name, nok: s.nok });
  }
  return [...by.values()];
}

/** Mautstationen und zu niedrige Durchfahrten entlang einer Route (NVDB). */
export async function checkLeg(line: GeoPoint[], opts: { heavy: boolean; heightM: number }): Promise<LegCheck> {
  // Lange Etappen in Kacheln abfragen, damit die Rechtecke nicht ganz Norwegen umfassen
  const chunks: GeoPoint[][] = [];
  const step = 1000;
  for (let i = 0; i < line.length; i += step) chunks.push(line.slice(i, i + step + 1));
  const seen = new Set<number>();
  const raw: { name: string; nok: number; group?: number | null }[] = [];
  const tooLow: LegCheck['tooLow'] = [];
  for (const part of chunks) {
    const bbox = bboxOf(part, 0.01);
    const [ts, hs] = await Promise.all([tollStations(bbox), heightLimits(bbox)]);
    for (const t of ts) {
      if (seen.has(t.id) || distToLineKm(t, part) > ON_ROUTE_KM) continue;
      seen.add(t.id);
      const nok = (opts.heavy ? t.large : t.small) ?? t.small ?? 0;
      raw.push({ name: t.name, nok, group: t.group });
    }
    for (const h of hs) {
      if (seen.has(h.id) || h.heightM >= opts.heightM + 0.1) continue;
      if (!h.line.some((p) => distToLineKm(p, part) <= ON_ROUTE_KM)) continue;
      seen.add(h.id);
      tooLow.push({ name: h.name, heightM: h.heightM, kind: h.kind });
    }
  }
  const tolls = sumTolls(raw);
  return { tolls, tollNok: tolls.reduce((s, t) => s + t.nok, 0), tooLow };
}
