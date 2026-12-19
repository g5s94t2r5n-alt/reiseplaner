import type { DailySeries } from '../api/weather';
import { addDays, parseISO } from './dates';

export interface WeatherSummary {
  /** Durchschnitt der Tageshöchst- und Tiefstwerte in °C */
  tmax: number;
  tmin: number;
  /** Anteil Tage mit mehr als 1 mm Niederschlag (0–1) */
  rainShare: number;
  /** Vorhersage statt Klima */
  forecast: boolean;
  /** Anzahl ausgewerteter Tage */
  n: number;
}

const md = (iso: string) => iso.slice(5, 10);

/**
 * Typisches Wetter für die Reisetage: alle Tage der Vorjahre im Fenster ±3 Tage um jeden Reisetag.
 * Mit `forecast` werden genau die Reisetage aus der Vorhersage genommen.
 */
export function summarizeWeather(series: DailySeries, dates: string[], forecast = false): WeatherSummary | null {
  const wanted = new Set<string>();
  if (forecast) dates.forEach((d) => wanted.add(d));
  else for (const d of dates) for (let k = -3; k <= 3; k++) wanted.add(md(addDays(d, k)));
  let tmax = 0;
  let tmin = 0;
  let rain = 0;
  let n = 0;
  series.time.forEach((t, i) => {
    if (!wanted.has(forecast ? t : md(t))) return;
    const a = series.tmax[i];
    const b = series.tmin[i];
    if (a == null || b == null) return;
    tmax += a;
    tmin += b;
    if ((series.precip[i] ?? 0) > 1) rain++;
    n++;
  });
  if (!n) return null;
  return { tmax: tmax / n, tmin: tmin / n, rainShare: rain / n, forecast, n };
}

/** Beginnt die Reise innerhalb der Vorhersage-Reichweite (ca. 14 Tage)? */
export function isForecastRange(dates: string[], today = new Date()): boolean {
  if (!dates.length) return false;
  const last = parseISO(dates[dates.length - 1]).getTime();
  return last - today.getTime() < 14 * 86_400_000 && last >= today.getTime() - 86_400_000;
}
