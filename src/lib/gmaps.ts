import type { GeoPoint } from '../types';

const ll = (p: GeoPoint) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

/** Google-Maps-Route (Auto) durch die Punkte. Google erlaubt höchstens 9 Zwischenziele. */
export function directionsUrl(points: GeoPoint[]): string {
  const origin = points[0];
  const dest = points[points.length - 1];
  const via = points.slice(1, -1).slice(0, 9);
  const params = new URLSearchParams({ api: '1', origin: ll(origin), destination: ll(dest), travelmode: 'driving' });
  if (via.length) params.set('waypoints', via.map(ll).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Ganze Route in Abschnitte mit höchstens 9 Zwischenzielen teilen. */
export function directionsChunks(points: GeoPoint[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < points.length - 1; i += 10) out.push(directionsUrl(points.slice(i, i + 11)));
  return out;
}
