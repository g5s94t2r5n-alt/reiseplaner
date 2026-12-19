import type { GeoPoint } from '../types';

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Straßen in Norwegen winden sich um Fjorde: Luftlinie × 1,45 */
export const ROAD_FACTOR = 1.45;
/** Durchschnitt mit dem Camper inkl. kurzer Pausen, Fähren grob eingerechnet */
export const AVG_KMH = 58;

/** Geschätzte Fahrzeit in Stunden (bevor echte Routendaten da sind) */
export function estimateHours(a: GeoPoint, b: GeoPoint): number {
  return (haversineKm(a, b) * ROAD_FACTOR) / AVG_KMH;
}

export function estimateKm(a: GeoPoint, b: GeoPoint): number {
  return haversineKm(a, b) * ROAD_FACTOR;
}

/** Punkt bei Anteil t (0–1) auf der Luftlinie */
export function lerp(a: GeoPoint, b: GeoPoint, t: number): GeoPoint {
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
}

/** Abstand eines Punkts zu einer Strecke a–b in km (lokal eben genähert). */
export function distToSegmentKm(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const kx = 111.32 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110.57;
  const ax = (a.lon - p.lon) * kx;
  const ay = (a.lat - p.lat) * ky;
  const bx = (b.lon - p.lon) * kx;
  const by = (b.lat - p.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return Math.sqrt(x * x + y * y);
}

/** Kleinster Abstand eines Punkts zu einer Linie in km. */
export function distToLineKm(p: GeoPoint, line: GeoPoint[]): number {
  if (line.length === 1) return haversineKm(p, line[0]);
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    // grober Vorfilter: Segmente weit weg überspringen
    const a = line[i];
    const b = line[i + 1];
    if (Math.abs(a.lat - p.lat) > 0.2 && Math.abs(b.lat - p.lat) > 0.2 && Math.sign(a.lat - p.lat) === Math.sign(b.lat - p.lat)) continue;
    best = Math.min(best, distToSegmentKm(p, a, b));
  }
  return best;
}

export function bboxOf(points: GeoPoint[], padDeg = 0.01): [number, number, number, number] {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of points) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [w - padDeg, s - padDeg, e + padDeg, n + padDeg];
}

/** Punkt bei Anteil t (0–1) der Länge einer Linie */
export function pointAlong(line: GeoPoint[], t: number): GeoPoint {
  if (line.length < 2) return line[0];
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const d = haversineKm(line[i], line[i + 1]);
    seg.push(d);
    total += d;
  }
  let target = total * Math.max(0, Math.min(1, t));
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i]) return lerp(line[i], line[i + 1], seg[i] ? target / seg[i] : 0);
    target -= seg[i];
  }
  return line[line.length - 1];
}
