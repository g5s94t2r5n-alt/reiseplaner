import type { Destination } from '../data/destinations';
import { addDays, tripMonths } from '../lib/dates';
import { estimateHours, estimateKm } from '../lib/geo';
import type { Feedback, Gateway, GeoPoint, Pace, Place, TripSettings } from '../types';
import { GATEWAYS } from '../data/gateways';
import { estimateMotorwayHours } from './approach';
import { rankDestinations, type Scored } from './score';
import { planTransit, type Transit, type TravelDay } from './approach';

export interface PlannedStop {
  dest: Destination;
  scored: Scored;
  nights: number;
  /** Tag (1-basiert), an dem man ankommt */
  arriveDay: number;
  /** vom Nutzer festgelegt */
  pinned?: boolean;
}

export interface Leg {
  from: Place;
  to: Place;
  hours: number;
  km: number;
  /** Übernachtungen unterwegs, weil die Strecke länger als die Tagesfahrzeit ist */
  transitNights: number;
  /** Kurze Halte ohne Übernachtung auf dieser Etappe */
  passBy: Destination[];
}

export type DayKind = 'drive' | 'stay' | 'arrive' | 'depart' | 'travel';

export interface DayPlan {
  day: number;
  date: string;
  kind: DayKind;
  /** Wo man abends ist */
  sleepAt: string | null;
  title: string;
  driveHours?: number;
  stopId?: string;
  legIndex?: number;
  passBy?: Destination[];
  ferry?: TravelDay['ferry'];
}

export interface Plan {
  /** tatsächlich genutzter Weg nach Norwegen und zurück */
  start: Gateway;
  end: Gateway | null;
  /** automatisch gewählt, mit Begründung */
  autoReason?: string;
  /** An- und Rückreise von zu Hause (nur mit Startort) */
  transit?: { out: Transit; back: Transit };
  /** erster und letzter Tag in Norwegen */
  norwayFrom: number;
  norwayTo: number;
  stops: PlannedStop[];
  legs: Leg[];
  days: DayPlan[];
  totalDriveHours: number;
  totalKm: number;
  /** Nächte, die nicht sinnvoll verplant werden konnten (negativ = zu wenig Zeit) */
  slackNights: number;
  warnings: string[];
  /** gute Orte, die nicht mehr reingepasst haben */
  alternatives: Scored[];
}

export interface PlanOptions {
  feedback?: Feedback[];
  /** Orte, die auf jeden Fall rein sollen */
  pinned?: string[];
  /** Fahrzeitfunktion (Stunden), Standard: Schätzung über Luftlinie */
  hours?: (a: GeoPoint, b: GeoPoint) => number;
}

const PACE_FACTOR: Record<Pace, number> = { relaxed: 1.4, normal: 1, fast: 0.7 };

export function nightsFor(d: Destination, pace: Pace): number {
  if (d.nights === 0) return 0;
  return Math.max(1, Math.round(d.nights * PACE_FACTOR[pace]));
}

/** Nächte unterwegs für eine Strecke von h Stunden bei höchstens maxH pro Tag */
export function transitNightsFor(h: number, maxH: number): number {
  return Math.max(0, Math.ceil(h / maxH - 0.15) - 1);
}

/** Fahrzeit und Nächte unterwegs. Punkte mit nights === 0 sind kurze Halte ohne Übernachtung. */
function routeCost(points: (GeoPoint & { nights?: number })[], hours: (a: GeoPoint, b: GeoPoint) => number, maxH: number) {
  let h = 0;
  let transit = 0;
  let leg = 0;
  for (let i = 0; i < points.length - 1; i++) {
    leg += hours(points[i], points[i + 1]);
    const next = points[i + 1];
    if (next.nights === 0 && i + 1 < points.length - 1) continue;
    h += leg;
    transit += transitNightsFor(leg, maxH);
    leg = 0;
  }
  return { h, transit };
}

/** Verbessert die Reihenfolge (2-opt), Start und Ende bleiben fest. */
function improveOrder<T extends GeoPoint & { nights: number }>(
  start: GeoPoint,
  mid: T[],
  end: GeoPoint,
  hours: (a: GeoPoint, b: GeoPoint) => number,
  maxH: number,
): T[] {
  let best = mid.slice();
  const cost = (arr: T[]) => {
    const c = routeCost([start, ...arr, end], hours, maxH);
    return c.h + c.transit * maxH * 2;
  };
  let bestCost = cost(best);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const cand = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const c = cost(cand);
        if (c < bestCost - 1e-6) {
          best = cand;
          bestCost = c;
          improved = true;
        }
      }
    }
  }
  return best;
}

function planNorway(s: TripSettings, opts: PlanOptions = {}): Plan {
  const hours = opts.hours ?? estimateHours;
  const months = tripMonths(s.startDate, s.days);
  const maxH = s.prefs.maxDriveHours;
  const budget = Math.max(0, s.days - 1);
  const start: Place = s.start;
  const end: Place = s.end ?? s.start;
  const pinned = new Set(opts.pinned ?? []);

  const ranked = rankDestinations(s, months, opts.feedback);
  const best = ranked[0]?.score ?? 0;
  const threshold = Math.max(0.5, best * 0.35);
  const pool = ranked.filter((r) => pinned.has(r.dest.id) || r.score >= threshold);

  type Item = { lat: number; lon: number; sc: Scored; nights: number };
  let chosen: Item[] = [];
  const nightsOf = (arr: Item[]) => arr.reduce((n, x) => n + x.nights, 0);
  const total = (arr: Item[]) => nightsOf(arr) + routeCost([start, ...arr, end], hours, maxH).transit;

  const insertBest = (arr: Item[], it: Item) => {
    let bestArr: Item[] | null = null;
    let bestH = Infinity;
    for (let i = 0; i <= arr.length; i++) {
      const cand = [...arr.slice(0, i), it, ...arr.slice(i)];
      const c = routeCost([start, ...cand, end], hours, maxH);
      const v = c.h + c.transit * maxH;
      if (v < bestH) {
        bestH = v;
        bestArr = cand;
      }
    }
    return bestArr!;
  };

  const toItem = (sc: Scored): Item => ({ lat: sc.dest.lat, lon: sc.dest.lon, sc, nights: nightsFor(sc.dest, s.prefs.pace) });

  // 1. Festgelegte Orte zuerst
  for (const sc of pool.filter((r) => pinned.has(r.dest.id))) chosen = insertBest(chosen, toItem(sc));

  // 2. Gierig einfügen: bester Wert pro verbrauchter Nacht. Ruhetage werden vorher freigehalten.
  const restWanted = s.prefs.restDayEvery > 0 ? Math.floor(s.days / (s.prefs.restDayEvery + 1)) : 0;
  const selBudget = Math.max(0, budget - restWanted);
  let remaining = pool.filter((r) => !pinned.has(r.dest.id));
  for (;;) {
    const base = total(chosen);
    const baseH = routeCost([start, ...chosen, end], hours, maxH).h;
    let pick: { arr: Item[]; idx: number; value: number } | null = null;
    remaining.forEach((sc, idx) => {
      const arr = insertBest(chosen, toItem(sc));
      const t = total(arr);
      if (t > selBudget && !(chosen.length === 0 && t <= budget)) return;
      const extraNights = t - base;
      const extraH = routeCost([start, ...arr, end], hours, maxH).h - baseH;
      const value = sc.score ** 2 / (extraNights + extraH / maxH + 0.4);
      if (!pick || value > pick.value) pick = { arr, idx, value };
    });
    if (!pick) break;
    const p = pick as { arr: Item[]; idx: number; value: number };
    const better = improveOrder(start, p.arr, end, hours, maxH);
    chosen = total(better) <= budget ? better : p.arr;
    remaining = remaining.filter((_, i) => i !== p.idx);
  }

  // 3. Übrige Nächte an die besten Orte (Ruhetage), höchstens +2 je Ort
  let slack = budget - total(chosen);
  const byScore = chosen.filter((c) => c.nights > 0).sort((a, b) => b.sc.score - a.sc.score);
  let guard = 0;
  while (slack > 0 && byScore.length && guard++ < 100) {
    const target = byScore.find((c) => c.nights < nightsFor(c.sc.dest, s.prefs.pace) + 2) ?? null;
    if (!target) break;
    target.nights++;
    slack--;
    byScore.sort((a, b) => b.sc.score / (b.nights + 1) - a.sc.score / (a.nights + 1));
  }

  // Rest gleichmäßig verteilen, falls die Obergrenze erreicht ist
  const withNights = chosen.filter((c) => c.nights > 0).sort((a, b) => b.sc.score - a.sc.score);
  for (let i = 0; slack > 0 && withNights.length; i++, slack--) withNights[i % withNights.length].nights++;

  // 4. Etappen und Tage
  const points: Place[] = [start, ...chosen.map((c) => ({ name: c.sc.dest.name, lat: c.lat, lon: c.lon })), end];
  const overnight = chosen.filter((c) => c.nights > 0);
  const legs: Leg[] = [];
  const stops: PlannedStop[] = [];
  let legFrom: Place = start;
  let passBy: Destination[] = [];
  let legH = 0;
  let legKm = 0;
  let prev: GeoPoint = start;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    legH += hours(prev, p);
    legKm += estimateKm(prev, p);
    prev = p;
    const item = chosen[i - 1];
    if (item && item.nights === 0) {
      passBy.push(item.sc.dest);
      continue;
    }
    legs.push({ from: legFrom, to: p, hours: legH, km: legKm, transitNights: transitNightsFor(legH, maxH), passBy });
    legFrom = p;
    passBy = [];
    legH = 0;
    legKm = 0;
  }

  const days: DayPlan[] = [];
  let day = 1;
  const dateOf = (d: number) => addDays(s.startDate, d - 1);
  legs.forEach((leg, li) => {
    const isLast = li === legs.length - 1;
    const driveDays = leg.transitNights + 1;
    for (let k = 0; k < driveDays; k++) {
      const lastPart = k === driveDays - 1;
      days.push({
        day,
        date: dateOf(day),
        kind: li === 0 && k === 0 ? 'arrive' : isLast && lastPart ? 'depart' : 'drive',
        sleepAt: lastPart ? (isLast ? null : leg.to.name) : 'Unterwegs',
        title: lastPart ? `${k > 0 ? 'Weiter' : leg.from.name} → ${leg.to.name}` : `${leg.from.name} → Richtung ${leg.to.name}`,
        driveHours: leg.hours / driveDays,
        legIndex: li,
        passBy: lastPart ? leg.passBy : undefined,
      });
      day++;
    }
    if (!isLast) {
      const stop = overnight[li];
      stops.push({ dest: stop.sc.dest, scored: stop.sc, nights: stop.nights, arriveDay: day - 1, pinned: pinned.has(stop.sc.dest.id) });
      for (let n = 1; n < stop.nights; n++) {
        days.push({ day, date: dateOf(day), kind: 'stay', sleepAt: stop.sc.dest.name, title: stop.sc.dest.name, stopId: stop.sc.dest.id });
        day++;
      }
    }
  });

  const warnings: string[] = [];
  const minNeeded = routeCost([start, end], hours, maxH).transit;
  if (minNeeded > budget) warnings.push('Für diese Strecke reicht die Zeit kaum. Mehr Tage einplanen, die Fahrzeit pro Tag erhöhen oder ein näheres Ziel wählen.');
  if (restWanted > 0 && overnight.every((c) => c.nights < 2)) warnings.push('Für Ruhetage ist die Route recht voll. Mit „Gemütlich“ oder weniger Zielen wird es entspannter.');
  const tooLong = legs.filter((l) => l.hours / (l.transitNights + 1) > maxH + 0.5);
  if (tooLong.length) warnings.push('Einige Fahrtage sind länger als gewünscht.');

  const chosenIds = new Set(chosen.map((c) => c.sc.dest.id));
  return {
    start: s.start,
    end: s.end,
    norwayFrom: 1,
    norwayTo: days.length,
    stops,
    legs,
    days,
    totalDriveHours: legs.reduce((h, l) => h + l.hours, 0),
    totalKm: legs.reduce((k, l) => k + l.km, 0),
    slackNights: slack,
    warnings,
    alternatives: ranked.filter((r) => !chosenIds.has(r.dest.id) && r.score > 0).slice(0, 8),
  };
}

/** Plant die Reise; mit Startort zu Hause inklusive An- und Rückreise. */
function planFixed(s: TripSettings, opts: PlanOptions = {}): Plan {
  if (!s.home) return planNorway(s, opts);
  const maxT = s.transitMaxHours ?? 8;
  const end = s.end ?? s.start;
  const out = planTransit(s.home, s.start, maxT, 'out');
  const back = planTransit(s.home, end, maxT, 'back');
  const nOut = out.days.length;
  const nBack = back.days.length;
  const norwayDays = Math.max(1, s.days - nOut - nBack);
  const inner = planNorway({ ...s, home: null, startDate: addDays(s.startDate, nOut), days: norwayDays }, opts);

  const travelDay = (t: TravelDay, day: number): DayPlan => ({
    day,
    date: addDays(s.startDate, day - 1),
    kind: 'travel',
    sleepAt: t.sleepAt,
    title: t.title,
    driveHours: t.driveHours || undefined,
    ferry: t.ferry,
  });
  const days: DayPlan[] = [
    ...out.days.map((t, i) => travelDay(t, i + 1)),
    ...inner.days.map((d) => ({ ...d, day: d.day + nOut })),
  ];
  // Kurze Fähre am Ankunftstag in Norwegen
  if (s.start.port && !s.start.overnight && days[nOut]) {
    days[nOut] = { ...days[nOut], ferry: { from: s.start.port.name, to: s.start.name, hours: s.start.crossingHours ?? 0, overnight: false } };
  }
  // Nachtfähre zurück legt am letzten Norwegen-Tag ab
  const lastN = days[days.length - 1];
  if (end.port && end.overnight && lastN) {
    days[days.length - 1] = { ...lastN, sleepAt: 'Auf der Fähre', ferry: { from: end.name, to: end.port.name, hours: end.crossingHours ?? 0, overnight: true } };
  }
  const startBack = days.length + 1;
  back.days.forEach((t, i) => days.push(travelDay(t, startBack + i)));

  const warnings = inner.warnings.slice();
  if (s.days - nOut - nBack < 4) {
    warnings.unshift(`An- und Rückreise brauchen zusammen etwa ${nOut + nBack} Tage. Für Norwegen bleiben nur ${Math.max(0, s.days - nOut - nBack)} Tage.`);
  }
  return {
    ...inner,
    transit: { out, back },
    norwayFrom: nOut + 1,
    norwayTo: nOut + norwayDays,
    stops: inner.stops.map((st) => ({ ...st, arriveDay: st.arriveDay + nOut })),
    days,
    warnings,
  };
}

/** Ohne Startort rechnen wir die Anfahrt grob ab Hamburg, nur um Wege zu vergleichen. */
const DEFAULT_ORIGIN = { lat: 53.55, lon: 9.99 };

/**
 * Wert eines Plans: Summe der Zielbewertungen (längere Aufenthalte zählen etwas mehr)
 * abzüglich Fahrzeit. So gewinnt der Weg, der am meisten Passendes in die Tage bringt.
 */
export function planValue(p: Plan, s: TripSettings): number {
  const stops = p.stops.reduce((v, st) => v + st.scored.score * (1 + 0.25 * Math.max(0, st.nights - 1)), 0);
  let travel = p.totalDriveHours * 0.35;
  for (const g of [p.start, p.end ?? p.start]) {
    if (!s.home) travel += (estimateMotorwayHours(DEFAULT_ORIGIN, g.port ?? g) + (g.crossingHours ?? 0) * 0.5) * 0.15;
    if (g.overnight) travel += 1;
  }
  if (p.transit) travel += (p.transit.out.driveHours + p.transit.back.driveHours) * 0.15;
  return stops - travel;
}

/** Plant die Reise. Mit automatischer Wahl werden alle Wege nach Norwegen durchprobiert. */
export function planTrip(s: TripSettings, opts: PlanOptions = {}): Plan {
  if (!s.autoGateway) return planFixed(s, opts);
  const evalPlan = (start: Gateway, end: Gateway | null) => {
    const p = planFixed({ ...s, start, end }, opts);
    return { p, v: planValue(p, s) };
  };
  // 1. gleicher Weg hin und zurück
  let best = GATEWAYS.map((g) => evalPlan(g, null)).sort((a, b) => b.v - a.v)[0];
  // 2. mit dem besten Hinweg jeden anderen Rückweg probieren, dann umgekehrt
  for (const e of GATEWAYS) {
    if (e.id === best.p.start.id) continue;
    const c = evalPlan(best.p.start, e);
    if (c.v > best.v + 0.5) best = c;
  }
  const backId = (best.p.end ?? best.p.start).id;
  for (const g of GATEWAYS) {
    if (g.id === best.p.start.id) continue;
    const c = evalPlan(g, backId === g.id ? null : (best.p.end ?? best.p.start));
    if (c.v > best.v + 0.5) best = c;
  }
  const p = best.p;
  const way = (g: Gateway, back: boolean) => (g.port ? `${back ? g.back : g.via}` : g.via);
  const endG = p.end ?? p.start;
  const reason =
    endG.id === p.start.id
      ? `Hin und zurück über ${p.start.name} (${way(p.start, false)}), weil eure Ziele von dort am besten erreichbar sind.`
      : `Hin über ${p.start.name} (${way(p.start, false)}), zurück über ${endG.name} (${way(endG, true)}). So fahrt ihr keine Strecke doppelt.`;
  return { ...p, autoReason: reason };
}
