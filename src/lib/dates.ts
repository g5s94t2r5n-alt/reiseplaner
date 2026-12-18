/** Datums-Hilfen. Alle Daten als ISO-String YYYY-MM-DD, gerechnet in UTC (keine Zeitzonen-Sprünge). */

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

/** Letzter Tag einer Reise mit `days` Tagen (Starttag zählt als Tag 1). */
export function endDate(startISO: string, days: number): string {
  return addDays(startISO, Math.max(1, days) - 1);
}

/** Anzahl Tage von start bis end, beide eingeschlossen. */
export function daysBetween(startISO: string, endISO: string): number {
  return Math.round((parseISO(endISO).getTime() - parseISO(startISO).getTime()) / 86_400_000) + 1;
}

/** Alle Monate (1–12), die die Reise berührt, in Reihenfolge, ohne Doppelte. */
export function tripMonths(startISO: string, days: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.max(1, days); i++) {
    const m = parseISO(addDays(startISO, i)).getUTCMonth() + 1;
    if (!out.includes(m)) out.push(m);
  }
  return out;
}

const fmtDay = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const fmtDayYear = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const fmtShort = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export function formatDay(iso: string): string {
  return fmtShort.format(parseISO(iso));
}

/** "3. – 24. Juli 2027" bzw. "28. Juni – 12. Juli 2027" */
export function formatRange(startISO: string, days: number): string {
  const s = parseISO(startISO);
  const e = parseISO(endDate(startISO, days));
  if (s.getUTCFullYear() !== e.getUTCFullYear()) return `${fmtDayYear.format(s)} – ${fmtDayYear.format(e)}`;
  if (s.getUTCMonth() === e.getUTCMonth()) return `${s.getUTCDate()}. – ${fmtDayYear.format(e)}`;
  return `${fmtDay.format(s)} – ${fmtDayYear.format(e)}`;
}

/** Frühester sinnvoller Starttag: morgen. */
export function tomorrowISO(now = new Date()): string {
  return addDays(toISO(now), 1);
}
