import { cached, createLimiter, DAY, HttpError } from './http';

/**
 * Overpass API (OpenStreetMap-Daten). Die öffentlichen Server sind oft ausgelastet,
 * deshalb probieren wir mehrere Spiegel-Server nacheinander.
 */
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
let preferred = 0;
/** Sind alle Server ausgefallen, eine Weile keine automatischen Anfragen mehr stellen. */
let downUntil = 0;
const limit = createLimiter(500, 2);

/** Antwortet ein Server nicht innerhalb dieser Zeit, wird zusätzlich der nächste gefragt. */
const HEDGE_MS = 5000;

/**
 * Fragt zuerst den zuletzt funktionierenden Server. Kommt keine schnelle Antwort,
 * wird gestaffelt der nächste Spiegel-Server dazugenommen; die erste Antwort gewinnt.
 */
function runQuery<T>(ql: string, timeoutMs: number, force: boolean): Promise<T> {
  if (!force && Date.now() < downUntil) {
    return Promise.reject(new Error('OpenStreetMap-Server (Overpass) sind gerade ausgelastet.'));
  }
  return new Promise<T>((resolve, reject) => {
    const n = ENDPOINTS.length;
    const first = preferred;
    const ctrls: AbortController[] = [];
    const hedges: ReturnType<typeof setTimeout>[] = [];
    let started = 0;
    let failed = 0;
    let settled = false;
    let lastErr: unknown;

    const finish = () => {
      settled = true;
      hedges.forEach(clearTimeout);
      ctrls.forEach((c) => c.abort());
    };

    const startNext = () => {
      if (settled || started >= n) return;
      const idx = (first + started++) % n;
      const ctrl = new AbortController();
      ctrls.push(ctrl);
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      fetch(ENDPOINTS[idx], { method: 'POST', body: new URLSearchParams({ data: ql }), signal: ctrl.signal })
        .then((res) => {
          if (!res.ok) throw new HttpError(`Overpass ${res.status}`, res.status);
          return res.json() as Promise<T>;
        })
        .then((json) => {
          if (settled) return;
          preferred = idx;
          downUntil = 0;
          finish();
          resolve(json);
        })
        .catch((e) => {
          if (settled) return;
          lastErr = e;
          if (++failed >= n) {
            finish();
            downUntil = Date.now() + 3 * 60 * 1000;
            const detail =
              (lastErr as Error)?.name === 'AbortError' ? 'Zeitüberschreitung' : String((lastErr as Error)?.message ?? lastErr);
            reject(
              new Error(
                `OpenStreetMap-Server (Overpass) sind gerade nicht erreichbar oder ausgelastet. Bitte später erneut versuchen. (${detail})`,
              ),
            );
          } else {
            startNext();
          }
        })
        .finally(() => clearTimeout(timer));
      if (started < n) hedges.push(setTimeout(startNext, HEDGE_MS));
    };
    startNext();
  });
}

export function overpass<T>(
  ql: string,
  cacheKey: string,
  opts: { ttlMs?: number; timeoutMs?: number; force?: boolean } = {},
): Promise<T> {
  return cached(`ovp:${cacheKey}`, opts.ttlMs ?? 7 * DAY, () =>
    limit(() => runQuery<T>(ql, opts.timeoutMs ?? 20000, opts.force ?? false)),
  );
}

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}
