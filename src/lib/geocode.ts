import type { Gateway } from '../types';

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
    osm_id: number;
    osm_type: string;
  };
}

/** Norwegen grob (West, Süd, Ost, Nord) */
const NORWAY_BBOX = '4.0,57.8,31.5,71.3';

/** Ortssuche in Norwegen (Photon/komoot, OpenStreetMap, kostenlos, ohne Schlüssel). */
export async function searchNorway(query: string, signal?: AbortSignal): Promise<Gateway[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=de&limit=8&bbox=${NORWAY_BBOX}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Ortssuche fehlgeschlagen (${res.status})`);
  const data = (await res.json()) as { features: PhotonFeature[] };
  return data.features
    .filter((f) => f.properties.countrycode === 'NO' && f.properties.name)
    .map((f) => {
      const p = f.properties;
      const label = [p.city !== p.name ? p.city : undefined, p.county, p.state].filter(Boolean).join(', ');
      return {
        id: `osm-${p.osm_type}${p.osm_id}`,
        name: p.name!,
        label,
        via: 'Eigener Startpunkt',
        kind: 'custom' as const,
        lat: f.geometry.coordinates[1],
        lon: f.geometry.coordinates[0],
      };
    });
}
