import type { Activity, Destination } from '../data/destinations';
import type { TripSettings } from '../types';

const asActivity = (t: string | Activity): Activity => (typeof t === 'string' ? { text: t } : t);

/**
 * Unternehmungen an einem Ort, passend zu Reisezeit und Vorlieben, beste zuerst.
 * Lange Bergtouren erscheinen nur, wenn man anspruchsvolle Touren mag oder ohne Kinder reist und sie nicht ablehnt.
 */
export function activitiesFor(d: Destination, s: TripSettings, months: number[]): Activity[] {
  const likes = s.prefs.interests;
  const peak = likes.peakHikes ?? 0;
  return d.todo
    .map(asActivity)
    .filter((a) => !a.months || a.months.some((m) => months.includes(m)))
    .filter((a) => !a.hard || peak > 0 || (peak === 0 && s.travelers.children === 0))
    .filter((a) => !a.for?.length || a.for.some((t) => likes[t] !== -1))
    .map((a, i) => {
      const fit = Math.max(0, ...(a.for ?? []).map((t) => (t === 'family' && s.travelers.children > 0 ? 2 : (likes[t] ?? 0))));
      return { a, i, v: fit - (a.hard && peak < 1 ? 1.5 : 0) };
    })
    .sort((x, y) => y.v - x.v || x.i - y.i)
    .map((x) => x.a);
}

/**
 * Verteilt die Unternehmungen auf die Tage an einem Ort: Index 0 ist der Ankunftstag, danach die Tage ohne Fahrt.
 * Ganztagestouren kommen nur auf freie Tage, und nichts wird doppelt vorgeschlagen.
 */
export function spreadIdeas(d: Destination, s: TripSettings, months: number[], nights: number, timeOnArrival: boolean): string[][] {
  const left = activitiesFor(d, s, months);
  const out: string[][] = Array.from({ length: Math.max(1, nights) }, () => []);
  const take = (ok: (a: Activity) => boolean) => {
    const i = left.findIndex(ok);
    return i < 0 ? null : left.splice(i, 1)[0];
  };
  for (let n = 1; n < nights; n++) {
    const a = take(() => true);
    if (a) out[n].push(a.text);
  }
  if (timeOnArrival) {
    const a = take((x) => !x.hard);
    if (a) out[0].push(a.text);
  }
  // Was übrig ist, als zweite Idee auf Tage ohne Ganztagestour
  for (let n = 1; n < nights; n++) {
    if (d.todo.some((t) => typeof t !== 'string' && t.hard && t.text === out[n][0])) continue;
    const a = take((x) => !x.hard) ?? take(() => true);
    if (a) out[n].push(a.hard ? `oder ${a.text}` : a.text);
  }
  return out;
}
