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

/** Mautstationen und zu niedrige Durchfahrten entlang einer Route (NVDB). */
export async function checkLeg(line: GeoPoint[], opts: { heavy: boolean; heightM: number }): Promise<LegCheck> {
  // Lange Etappen in Kacheln abfragen, damit die Rechtecke nicht ganz Norwegen umfassen
  const chunks: GeoPoint[][] = [];
  const step = 1000;
  for (let i = 0; i < line.length; i += step) chunks.push(line.slice(i, i + step + 1));
  const seen = new Set<number>();
  const tolls: LegCheck['tolls'] = [];
  const tooLow: LegCheck['tooLow'] = [];
  for (const part of chunks) {
    const bbox = bboxOf(part, 0.01);
    const [ts, hs] = await Promise.all([tollStations(bbox), heightLimits(bbox)]);
    for (const t of ts) {
      if (seen.has(t.id) || distToLineKm(t, part) > ON_ROUTE_KM) continue;
      seen.add(t.id);
      const nok = (opts.heavy ? t.large : t.small) ?? t.small ?? 0;
      if (nok > 0) tolls.push({ name: t.name, nok });
    }
    for (const h of hs) {
      if (seen.has(h.id) || h.heightM >= opts.heightM + 0.1) continue;
      if (!h.line.some((p) => distToLineKm(p, part) <= ON_ROUTE_KM)) continue;
      seen.add(h.id);
      tooLow.push({ name: h.name, heightM: h.heightM, kind: h.kind });
    }
  }
  return { tolls, tollNok: tolls.reduce((s, t) => s + t.nok, 0), tooLow };
}
