import { useEffect, useMemo, useState } from 'react';
import { nearbyPlaces, type NearbyPlaces } from '../api/places';
import { durationMatrix, routeLeg, type RoutedLeg } from '../api/osrm';
import { climateHistory, forecast } from '../api/weather';
import { estimateHours } from '../lib/geo';
import { reverseName } from '../lib/geocode';
import { isForecastRange, summarizeWeather, type WeatherSummary } from '../lib/weatherSummary';
import { checkLeg, type LegCheck } from '../planner/roadcheck';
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

/* ---------- echte Fahrzeiten ---------- */

export type HoursFn = (a: GeoPoint, b: GeoPoint) => number;

/** Fahrzeit-Matrix für Start, Ende und alle Ziele; liefert eine Fahrzeitfunktion (oder null, solange sie lädt). */
export function useMatrixHours(points: GeoPoint[]): { hours: HoursFn | null; error: string | null } {
  const key = points.map(k).join(';');
  const q = useAsync(points.length > 1 ? key : null, () => durationMatrix(points));
  const hours = useMemo<HoursFn | null>(() => {
    if (!q.data) return null;
    const idx = new Map(points.map((p, i) => [k(p), i]));
    const m = q.data;
    return (a, b) => {
      const i = idx.get(k(a));
      const j = idx.get(k(b));
      const v = i != null && j != null ? m[i][j] : null;
      return v ?? estimateHours(a, b);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, key]);
  return { hours, error: q.error };
}

/* ---------- Maut und Höhen entlang der Etappen ---------- */

export function useLegChecks(routed: (RoutedLeg | null)[], opts: { heavy: boolean; heightM: number }): (LegCheck | null)[] {
  const [out, setOut] = useState<(LegCheck | null)[]>([]);
  const ready = routed.map((r) => (r ? r.geometry.length : 0)).join(',');
  useEffect(() => {
    let alive = true;
    (async () => {
      for (let i = 0; i < routed.length; i++) {
        const r = routed[i];
        if (!r) continue;
        try {
          const line = r.geometry.map(([lat, lon]) => ({ lat, lon }));
          const res = await checkLeg(line, opts);
          if (!alive) return;
          setOut((prev) => {
            const next = prev.slice();
            next[i] = res;
            return next;
          });
        } catch {
          // NVDB nicht erreichbar: ohne Maut/Höhen weiter
          if (!alive) return;
          setOut((prev) => {
            const next = prev.slice();
            next[i] = { tolls: [], tollNok: 0, tooLow: [], failed: true };
            return next;
          });
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, opts.heavy, opts.heightM]);
  return out;
}

/* ---------- Wetter ---------- */

export function useWeather(p: GeoPoint | null, dates: string[]): Async<WeatherSummary | null> {
  const fc = isForecastRange(dates);
  return useAsync(p && dates.length ? `${k(p)}:${dates[0]}:${dates.length}:${fc}` : null, async () => {
    const series = fc ? await forecast(p!) : await climateHistory(p!);
    return summarizeWeather(series, dates, fc);
  });
}

/* ---------- Ortsname zu Koordinaten ---------- */

export function usePlaceName(p: GeoPoint | null): string | null {
  const q = useAsync(p ? `rev:${k(p)}` : null, () => reverseName(p!));
  return q.data ?? null;
}
