import type { GeoPoint } from '../types';
import { cached, createLimiter, DAY, fetchJson } from './http';

/** Öffentlicher OSRM-Demo-Server (kostenlos, Auto-Routing auf OpenStreetMap, fair use). */
const OSRM = 'https://router.project-osrm.org';
const limit = createLimiter(1000, 1);

export interface Ferry {
  name: string;
  minutes: number;
  km: number;
  /** [lat, lon] Anleger */
  at: [number, number];
}

export interface RoutedLeg {
  hours: number;
  km: number;
  /** Fahrzeit ohne Fähren */
  driveHours: number;
  ferries: Ferry[];
  /** [lat, lon] */
  geometry: [number, number][];
}

interface OsrmStep {
  mode: string;
  name: string;
  ref?: string;
  duration: number;
  distance: number;
  maneuver: { location: [number, number] };
}

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: { coordinates: [number, number][] };
  legs: { steps: OsrmStep[] }[];
}

const coordStr = (pts: GeoPoint[]) => pts.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';');

/** Fasst aufeinanderfolgende Fähr-Abschnitte zu einer Fähre zusammen. */
export function extractFerries(steps: OsrmStep[]): Ferry[] {
  const out: Ferry[] = [];
  let cur: Ferry | null = null;
  for (const s of steps) {
    if (s.mode === 'ferry') {
      if (!cur) {
        cur = {
          name: s.name || s.ref || 'Fähre',
          minutes: 0,
          km: 0,
          at: [s.maneuver.location[1], s.maneuver.location[0]],
        };
        out.push(cur);
      }
      cur.minutes += s.duration / 60;
      cur.km += s.distance / 1000;
    } else {
      cur = null;
    }
  }
  return out.map((f) => ({ ...f, minutes: Math.round(f.minutes), km: Math.round(f.km * 10) / 10 }));
}

/** Route zwischen zwei Orten mit Fähren. */
export async function routeLeg(a: GeoPoint, b: GeoPoint): Promise<RoutedLeg> {
  const key = coordStr([a, b]);
  const url = `${OSRM}/route/v1/driving/${key}?overview=full&geometries=geojson&steps=true`;
  const data = await cached(`osrm-leg2:${key}`, 14 * DAY, () =>
    limit(() => fetchJson<{ code: string; routes?: OsrmRoute[]; message?: string }>(url, {}, 30000)),
  );
  const r = data.routes?.[0];
  if (data.code !== 'Ok' || !r) throw new Error(`Route nicht gefunden (${data.message ?? data.code})`);
  const steps = r.legs.flatMap((l) => l.steps);
  const ferries = extractFerries(steps);
  // Camper sind langsamer als der Pkw-Durchschnitt von OSRM, und Fähren brauchen Wartezeit.
  const ferryH = ferries.reduce((h, f) => h + f.minutes / 60, 0);
  const roadH = (r.duration / 3600 - ferryH) * 1.15;
  const waitH = ferries.length * 0.4;
  return {
    hours: roadH + ferryH + waitH,
    driveHours: roadH,
    km: r.distance / 1000,
    ferries,
    geometry: r.geometry.coordinates.map(([lon, lat]) => [+lat.toFixed(5), +lon.toFixed(5)]),
  };
}

/**
 * Fahrzeit-Matrix in Stunden (Camper-Faktor eingerechnet, null = nicht erreichbar).
 * Der Demo-Server erlaubt bis zu 100 Punkte pro Anfrage.
 */
export async function durationMatrix(points: GeoPoint[]): Promise<(number | null)[][]> {
  const key = coordStr(points);
  const url = `${OSRM}/table/v1/driving/${key}?annotations=duration`;
  const data = await cached(`osrm-table:${key}`, 14 * DAY, () =>
    limit(() => fetchJson<{ code: string; durations?: (number | null)[][]; message?: string }>(url, {}, 45000)),
  );
  if (data.code !== 'Ok' || !data.durations) throw new Error(`Fahrzeiten nicht verfügbar (${data.message ?? data.code})`);
  return data.durations.map((row) => row.map((sec) => (sec == null ? null : (sec / 3600) * 1.15)));
}
