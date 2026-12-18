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

export function useLeg(a: GeoPoint, b: GeoPoint): Async<RoutedLeg> {
  const same = Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon) < 0.01;
  return useAsync(same ? null : `${k(a)}>${k(b)}`, () => routeLeg(a, b));
}

export function useNearby(p: GeoPoint | null): Async<NearbyPlaces> {
  return useAsync(p ? k(p) : null, () => nearbyPlaces(p!));
}
