import type { GeoPoint } from '../types';
import { cached, createLimiter, DAY, fetchJson } from './http';

/**
 * Nasjonal vegdatabank (Statens vegvesen), offene Daten unter NLOD, ohne Schlüssel.
 * 45 = Bomstasjon (Mautstation), 591 = Høydebegrensning (Höhenbegrenzung).
 */
const BASE = 'https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4/vegobjekter';
const limit = createLimiter(300, 2);

interface NvdbEgenskap {
  navn: string;
  verdi?: string | number;
}
interface NvdbObjekt {
  id: number;
  egenskaper?: NvdbEgenskap[];
  geometri?: { wkt: string };
}
interface NvdbPage {
  objekter: NvdbObjekt[];
  metadata?: { returnert: number; neste?: { href: string } };
}

export interface TollStation extends GeoPoint {
  id: number;
  name: string;
  /** NOK für Fahrzeuge bis 3,5 t */
  small: number | null;
  /** NOK für Fahrzeuge über 3,5 t */
  large: number | null;
  /** Stationen einer Passiergruppe mit Stundenregel kosten innerhalb einer Stunde nur einmal */
  group?: number | null;
}

export interface HeightLimit extends GeoPoint {
  id: number;
  name: string;
  heightM: number;
  kind: string;
}

/** WKT in srid 4326 liefert die NVDB als "lat lon [z]". Gibt alle Punkte zurück. */
export function parseWktPoints(wkt: string): GeoPoint[] {
  const nums = wkt.replace(/^[A-Z ]+/, '').match(/-?\d+(\.\d+)?(\s+-?\d+(\.\d+)?){1,2}/g) ?? [];
  return nums.map((t) => {
    const [lat, lon] = t.trim().split(/\s+/).map(Number);
    return { lat, lon };
  });
}

const prop = (o: NvdbObjekt, name: string) => o.egenskaper?.find((e) => e.navn === name)?.verdi;
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

async function fetchType(type: number, bbox: [number, number, number, number]): Promise<NvdbObjekt[]> {
  const b = bbox.map((v) => v.toFixed(3)).join(',');
  let url: string | null = `${BASE}/${type}?inkluder=egenskaper,geometri&srid=4326&antall=1000&kartutsnitt=${b}`;
  return cached(`nvdb:${type}:${b}`, 30 * DAY, async () => {
    const out: NvdbObjekt[] = [];
    for (let page = 0; url && page < 5; page++) {
      const data: NvdbPage = await limit(() => fetchJson<NvdbPage>(url!, { headers: { Accept: 'application/json' } }, 30000));
      out.push(...data.objekter);
      url = data.metadata && data.metadata.returnert > 0 ? (data.metadata.neste?.href ?? null) : null;
    }
    return out;
  });
}

export async function tollStations(bbox: [number, number, number, number]): Promise<TollStation[]> {
  const objs = await fetchType(45, bbox);
  return objs.flatMap((o) => {
    const p = o.geometri ? parseWktPoints(o.geometri.wkt)[0] : null;
    if (!p) return [];
    return [
      {
        id: o.id,
        ...p,
        name: String(prop(o, 'Navn bomstasjon') ?? prop(o, 'Navn bompengeanlegg') ?? 'Mautstation'),
        small: num(prop(o, 'Takst liten bil')),
        large: num(prop(o, 'Takst stor bil')),
        group: num(prop(o, 'Timesregel, passeringsgruppe')),
      },
    ];
  });
}

export async function heightLimits(bbox: [number, number, number, number]): Promise<(HeightLimit & { line: GeoPoint[] })[]> {
  const objs = await fetchType(591, bbox);
  return objs.flatMap((o) => {
    const line = o.geometri ? parseWktPoints(o.geometri.wkt) : [];
    const h = num(prop(o, 'Skilta høyde')) ?? num(prop(o, 'Beregnet høyde')) ?? num(prop(o, 'H-min, midt'));
    if (!line.length || h == null) return [];
    return [{ id: o.id, ...line[0], line, name: String(prop(o, 'Navn') ?? 'Durchfahrt'), heightM: h, kind: String(prop(o, 'Type hinder') ?? '') }];
  });
}
