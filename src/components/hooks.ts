import { useEffect, useState } from 'react';
import { nearbyPlaces, type NearbyPlaces } from '../api/places';
import { routeLeg, type RoutedLeg } from '../api/osrm';
import type { GeoPoint } from '../types';

export interface Async<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

function useAsync<T>(key: string | null, load: () => Promise<T>): Async<T> {
  const [state, setState] = useState<Async<T>>({ data: null, error: null, loading: false });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    setState({ data: null, error: null, loading: true });
    load()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((e: unknown) => alive && setState({ data: null, error: (e as Error).message, loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

const k = (p: GeoPoint) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;

export function useNearby(p: GeoPoint | null, attempt = 0): Async<NearbyPlaces & { fallback?: boolean }> {
  return useAsync(p ? `${k(p)}#${attempt}` : null, () => nearbyPlaces(p!, { force: attempt > 0 }));
}

/** Alle Etappen nacheinander routen (der OSRM-Server ist gedrosselt). */
export function useLegs(pairs: [GeoPoint, GeoPoint][]): (RoutedLeg | null)[] {
  const key = pairs.map(([a, b]) => `${k(a)}>${k(b)}`).join('|');
  const [out, setOut] = useState<(RoutedLeg | null)[]>([]);
  useEffect(() => {
    let alive = true;
    setOut(pairs.map(() => null));
    (async () => {
      for (let i = 0; i < pairs.length; i++) {
        const [a, b] = pairs[i];
        if (Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon) < 0.01) continue;
        try {
          const r = await routeLeg(a, b);
          if (!alive) return;
          setOut((prev) => {
            const next = prev.slice();
            next[i] = r;
            return next;
          });
        } catch {
          // Schätzung bleibt stehen
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return out;
}
