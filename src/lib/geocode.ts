import type { Gateway } from '../types';

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
    country?: string;
    postcode?: string;
    osm_id: number;
    osm_type: string;
  };
}

/** Norwegen grob (West, Süd, Ost, Nord) */
const NORWAY_BBOX = '4.0,57.8,31.5,71.3';

/** Europa grob, für den Startort zu Hause */
const EUROPE_BBOX = '-11,35,32,72';

/** Ortssuche (Photon/komoot, OpenStreetMap, kostenlos, ohne Schlüssel): in Norwegen oder in ganz Europa. */
export async function searchNorway(query: string, signal?: AbortSignal, scope: 'norway' | 'europe' = 'norway'): Promise<Gateway[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=de&limit=8&bbox=${scope === 'norway' ? NORWAY_BBOX : EUROPE_BBOX}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Ortssuche fehlgeschlagen (${res.status})`);
  const data = (await res.json()) as { features: PhotonFeature[] };
  return data.features
    .filter((f) => (scope === 'europe' || f.properties.countrycode === 'NO') && f.properties.name)
    .map((f) => {
      const p = f.properties;
      const label = [p.postcode, p.city !== p.name ? p.city : undefined, scope === 'europe' ? p.country : p.county, scope === 'europe' ? undefined : p.state]
        .filter(Boolean)
        .join(', ');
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

/** Name des nächsten Orts zu einer Koordinate (Photon-Rückwärtssuche). */
export async function reverseName(p: { lat: number; lon: number }): Promise<string | null> {
  const url = `https://photon.komoot.io/reverse?lat=${p.lat.toFixed(4)}&lon=${p.lon.toFixed(4)}&lang=de&limit=1`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as { features: PhotonFeature[] };
  const f = data.features[0]?.properties;
  return f ? (f.city ?? f.name ?? f.county ?? null) : null;
}
