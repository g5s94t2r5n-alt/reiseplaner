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
