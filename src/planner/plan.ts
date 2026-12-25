import type { Destination } from '../data/destinations';
import { addDays, parseISO, tripMonths } from '../lib/dates';
import { estimateHours, estimateKm } from '../lib/geo';
import type { Feedback, Gateway, GeoPoint, Pace, Place, TripSettings } from '../types';
import { GATEWAYS } from '../data/gateways';
import { INTERESTS } from '../data/interests';
import { estimateMotorwayHours } from './approach';
import { reachable, rankDestinations, selectionValue, type Scored } from './score';
import { activitiesFor, spreadIdeas } from './activities';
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
  /** Vorschläge für diesen Tag, passend zu den Vorlieben */
  ideas?: string[];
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
  /** kurze Halte ohne Übernachtung */
  passBy: Scored[];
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

/** So viele Stunden darf ein Fahrtag über dem Wunsch liegen */
const DAY_TOLERANCE = 0.5;

/** Nächte unterwegs für eine Strecke von h Stunden bei höchstens maxH pro Tag */
export function transitNightsFor(h: number, maxH: number): number {
  return Math.max(0, Math.ceil((h - DAY_TOLERANCE) / maxH) - 1);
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
    // einzelnen Ort an eine andere Stelle schieben
    for (let i = 0; i < best.length; i++) {
      for (let j = 0; j < best.length; j++) {
        if (i === j) continue;
        const cand = best.slice();
        cand.splice(j, 0, ...cand.splice(i, 1));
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

/** So viel ist es wert, eine Nacht an einem echten Ort statt irgendwo unterwegs zu verbringen */
const TRANSIT_NIGHT = 4;
/** Fahrstunden kosten Reisefreude */
const DRIVE_HOUR = 0.8;
/** Nächte, für die es keinen eigenen Ort gibt und die nur Aufenthalte strecken */
const IDLE_NIGHT = 1;
/** Auf kurzen Reisen fällt jede Fahrstunde stärker ins Gewicht als auf langen */
const driveWeight = (days: number) => Math.min(1.3, Math.max(0.5, 14 / days));
/** Nördlich davon beginnt Nordnorwegen, für das man die lange Anfahrt einplanen muss */
const NORTH_LAT = 65;
/** Kurzer Halt: höchstens so viel Umweg in Stunden */
const MAX_DETOUR = 1.2;

/** Plant Norwegen; Orte, die am Ankunftstag noch oder schon gesperrt wären, fallen raus. */
function planNorway(s: TripSettings, opts: PlanOptions = {}, thorough = true): Plan {
  const closed = new Set<string>();
  let plan = planSelection(s, opts, closed, thorough);
  for (let round = 0; round < 6; round++) {
    const bad = closedOnArrival(plan).filter((id) => !opts.pinned?.includes(id));
    if (!bad.length) break;
    for (const id of bad) closed.add(id);
    plan = planSelection(s, opts, closed, thorough);
  }
  const pinnedBad = closedOnArrival(plan);
  if (pinnedBad.length) {
    const names = [...plan.stops, ...plan.passBy].filter((x) => pinnedBad.includes(x.dest.id)).map((x) => x.dest.name);
    plan.warnings.push(`Am geplanten Tag vermutlich noch oder schon gesperrt: ${names.join(', ')}. Bitte vorher prüfen.`);
  }
  return plan;
}

function closedOnArrival(plan: Plan): string[] {
  const out: string[] = [];
  const month = (iso: string) => parseISO(iso).getUTCMonth() + 1;
  for (const st of plan.stops) {
    const day = plan.days.find((d) => d.day === st.arriveDay);
    if (day && !reachable(st.dest, [month(day.date)])) out.push(st.dest.id);
  }
  for (const d of plan.days) for (const p of d.passBy ?? []) if (!reachable(p, [month(d.date)])) out.push(p.id);
  return out;
}

function planSelection(s: TripSettings, opts: PlanOptions, closed: Set<string>, thorough: boolean): Plan {
  const rawHours = opts.hours ?? estimateHours;
  const months = tripMonths(s.startDate, s.days);
  const maxH = s.prefs.maxDriveHours;
  const budget = Math.max(0, s.days - 1);
  const start: Place = s.start;
  const end: Place = s.end ?? s.start;
  const pinned = new Set(opts.pinned ?? []);

  const ranked = rankDestinations(s, months, opts.feedback).filter((r) => !closed.has(r.dest.id));
  const best = ranked[0]?.score ?? 0;
  const threshold = Math.max(0.5, best * 0.35);
  // Schwächere Orte kommen nur infrage, wenn sie eine Nacht „unterwegs“ ersetzen
  const pool = ranked.filter((r) => pinned.has(r.dest.id) || r.score > 0);

  // Fahrzeiten werden sehr oft gebraucht: einmal je Strecke berechnen, Zugriff über die Nummer des Orts
  type Item = { lat: number; lon: number; sc: Scored; nights: number; ix: number };
  const size = pool.length + 2;
  const table = new Float64Array(size * size).fill(-1);
  const hours = (a: GeoPoint, b: GeoPoint) => {
    const i = (a as Item).ix * size + (b as Item).ix;
    return table[i] >= 0 ? table[i] : (table[i] = rawHours(a, b));
  };
  const from = { ...start, ix: 0 };
  const to = { ...end, ix: 1 };
  let chosen: Item[] = [];
  const nightsOf = (arr: Item[]) => arr.reduce((n, x) => n + x.nights, 0);
  const total = (arr: Item[]) => nightsOf(arr) + routeCost([from, ...arr, to], hours, maxH).transit;

  /** Fügt einen Ort dort ein, wo er am wenigsten Umweg macht (Umweg je Lücke, ohne die ganze Route neu zu rechnen) */
  const insertBest = (arr: Item[], it: Item) => {
    let at = 0;
    let bestV = Infinity;
    const cost = (h: number) => h + transitNightsFor(h, maxH) * maxH;
    for (let i = 0; i <= arr.length; i++) {
      const a = i === 0 ? from : arr[i - 1];
      const b = i === arr.length ? to : arr[i];
      const h1 = hours(a, it);
      const h2 = hours(it, b);
      const v = (it.nights === 0 ? cost(h1 + h2) : cost(h1) + cost(h2)) - cost(hours(a, b));
      if (v < bestV) {
        bestV = v;
        at = i;
      }
    }
    return [...arr.slice(0, at), it, ...arr.slice(at)];
  };

  const items = new Map(pool.map((sc, i) => [sc, { lat: sc.dest.lat, lon: sc.dest.lon, sc, nights: nightsFor(sc.dest, s.prefs.pace), ix: i + 2 }]));
  const toItem = (sc: Scored): Item => items.get(sc)!;

  // 1. Festgelegte Orte zuerst
  for (const sc of pool.filter((r) => pinned.has(r.dest.id))) chosen = insertBest(chosen, toItem(sc));

  // Zu viele Festlegungen für die Zeit: dort nur je eine Nacht
  if (total(chosen) > budget) for (const c of chosen) c.nights = Math.min(c.nights, 1);

  // 2. Orte auswählen: hoher Wert, wenig Fahrerei, kaum Nächte im Nirgendwo.
  // Tage ohne Fahren entstehen schon durch Orte mit mehreren Nächten; nur was fehlt, wird freigehalten.
  const restWanted = s.prefs.restDayEvery > 0 ? Math.floor(s.days / (s.prefs.restDayEvery + 1)) : 0;
  const stayDays = (arr: Item[]) => arr.reduce((n, x) => n + Math.max(0, x.nights - 1), 0);
  const fits = (arr: Item[]) => total(arr) + (arr.some((x) => x.nights > 0) && arr.length > 1 ? Math.max(0, restWanted - stayDays(arr)) : 0) <= budget;
  const perHour = DRIVE_HOUR * driveWeight(s.days);
  const quality = (arr: Item[]) => {
    const c = routeCost([from, ...arr, to], hours, maxH);
    const idle = Math.max(0, budget - restWanted - nightsOf(arr) - c.transit);
    return selectionValue(arr.map((x) => x.sc)) - c.h * perHour - c.transit * TRANSIT_NIGHT - idle * IDLE_NIGHT;
  };
  const drive = (arr: Item[]) => routeCost([from, ...arr, to], hours, maxH).h;
  const allowed = (it: Item, before: Item[], after: Item[]) => {
    if (it.nights === 0) return it.sc.score >= threshold && before.length > 0 && drive(after) - drive(before) <= MAX_DETOUR;
    return it.sc.score >= threshold || total(after) <= total(before);
  };

  const fill = (arr: Item[]): Item[] => {
    for (;;) {
      const base = total(arr);
      const baseH = drive(arr);
      const baseQ = quality(arr);
      const used = new Set(arr.map((x) => x.sc.dest.id));
      const hasTransit = base > nightsOf(arr);
      let pick: { arr: Item[]; value: number } | null = null;
      for (const sc of pool) {
        if (used.has(sc.dest.id) || (sc.score < threshold && (!hasTransit || sc.dest.nights === 0))) continue;
        const it = toItem(sc);
        const cand = insertBest(arr, it);
        if (!fits(cand) || !allowed(it, arr, cand)) continue;
        const gain = quality(cand) - baseQ;
        if (gain <= 0) continue;
        const value = gain ** 2 / (Math.max(0, total(cand) - base) + Math.max(0, drive(cand) - baseH) / maxH + 0.4);
        if (!pick || value > pick.value) pick = { arr: cand, value };
      }
      if (!pick) return arr;
      const better = improveOrder(from, pick.arr, to, hours, maxH);
      arr = fits(better) && quality(better) >= quality(pick.arr) ? better : pick.arr;
    }
  };
  // Von mehreren Ausgangspunkten aus planen: Weit entfernte Regionen wie die Lofoten lohnen sich erst
  // mit mehreren Zielen zusammen und würden Ort für Ort nie gewählt.
  const starts: Item[][] = [chosen];
  const strong = pool.filter((r) => r.dest.nights > 0 && !pinned.has(r.dest.id));
  const north = strong.find((r) => r.dest.lat > NORTH_LAT);
  for (const sc of thorough ? [strong[0], north, strong.find((r) => r.dest.lat < NORTH_LAT)] : [north]) {
    if (!sc || starts.some((x) => x.length === chosen.length + 1 && x.some((y) => y.sc === sc))) continue;
    const cand = insertBest(chosen, toItem(sc));
    if (total(cand) <= budget) starts.push(cand);
  }
  chosen = starts.map(fill).reduce((a, b) => (quality(b) > quality(a) ? b : a));

  // Nachbessern: einen Ort weglassen und die Lücke neu füllen, solange die Route dadurch besser wird
  if (thorough) {
    for (let round = 0; round < 4; round++) {
      let best = { arr: chosen, q: quality(chosen) };
      for (const out of chosen) {
        if (pinned.has(out.sc.dest.id)) continue;
        const rest = chosen.filter((x) => x !== out);
        const restQ = quality(rest);
        for (const sc of pool) {
          if (sc.score < threshold || restQ + sc.score + 2 * (TRANSIT_NIGHT + IDLE_NIGHT) <= best.q || chosen.some((x) => x.sc.dest.id === sc.dest.id)) continue;
          const it = toItem(sc);
          const cand = insertBest(rest, it);
          if (!fits(cand) || !allowed(it, rest, cand)) continue;
          const q = quality(cand);
          if (q > best.q + 0.2) best = { arr: cand, q };
        }
      }
      if (best.arr === chosen) break;
      chosen = fill(improveOrder(from, best.arr, to, hours, maxH));
    }
  }

  // 3. Übrige Nächte dorthin, wo es am meisten zu tun gibt, höchstens +2 je Ort
  let slack = budget - total(chosen);
  const todoCount = (c: Item) => activitiesFor(c.sc.dest, s, months).length;
  const room = (c: Item) => Math.min(nightsFor(c.sc.dest, s.prefs.pace) + 2, Math.max(2, todoCount(c)));
  const byScore = chosen.filter((c) => c.nights > 0);
  while (slack > 0) {
    const target = byScore.filter((c) => c.nights < room(c)).sort((a, b) => b.sc.score / (b.nights + 1) - a.sc.score / (a.nights + 1))[0];
    if (!target) break;
    target.nights++;
    slack--;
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
    legH += rawHours(prev, p);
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
      const last = days[days.length - 1];
      // Nach kurzer Fahrt bleibt am Ankunftstag noch Zeit
      const ideas = spreadIdeas(stop.sc.dest, s, tripMonths(last.date, stop.nights), stop.nights, (last.driveHours ?? 0) <= 3.5);
      last.ideas = ideas[0];
      stops.push({ dest: stop.sc.dest, scored: stop.sc, nights: stop.nights, arriveDay: day - 1, pinned: pinned.has(stop.sc.dest.id) });
      for (let n = 1; n < stop.nights; n++) {
        days.push({ day, date: dateOf(day), kind: 'stay', sleepAt: stop.sc.dest.name, title: stop.sc.dest.name, stopId: stop.sc.dest.id, ideas: ideas[n] });
        day++;
      }
    }
  });

  const warnings: string[] = [];
  const minNeeded = routeCost([from, to], hours, maxH).transit;
  if (minNeeded > budget) warnings.push('Für diese Strecke reicht die Zeit kaum. Mehr Tage einplanen, die Fahrzeit pro Tag erhöhen oder ein näheres Ziel wählen.');
  if (restWanted > 0 && overnight.length > 0 && overnight.every((c) => c.nights < 2)) warnings.push('Für Ruhetage ist die Route recht voll. Mit „Gemütlich“ oder weniger Zielen wird es entspannter.');
  if (days.length > s.days) warnings.push(`Eure festgelegten Orte brauchen ${days.length - s.days} ${days.length - s.days === 1 ? 'Tag' : 'Tage'} mehr, als ihr Zeit habt. Bitte einen Ort lösen oder länger planen.`);
  if (!overnight.length && budget > 0) warnings.push('Für diese Angaben finde ich keine passenden Ziele. Blendet Orte wieder ein, ändert die Vorlieben oder gebt mehr Fahrzeit pro Tag frei.');
  // Was euch besonders wichtig ist, aber in dieser Zeit nicht erreichbar war
  const missing = INTERESTS.filter(
    (i) =>
      s.prefs.interests[i.id] === 2 &&
      ranked.some((r) => (r.dest.tags[i.id] ?? 0) >= 2 && r.matches.some((m) => m.id === i.id)) &&
      !chosen.some((c) => (c.sc.dest.tags[i.id] ?? 0) >= 2),
  );
  if (overnight.length && missing.length)
    warnings.push(`Dafür reicht die Zeit nicht: ${missing.map((i) => i.label).join(', ')}. Mit mehr Tagen oder mehr Fahrzeit pro Tag lässt sich das eher einplanen.`);
  const tooLong = legs.filter((l) => l.hours > maxH * (l.transitNights + 1) + DAY_TOLERANCE + 0.01);
  if (tooLong.length) warnings.push('Einige Fahrtage sind länger als gewünscht.');

  // Alternativen: gute Orte in der Nähe der Route zuerst, nicht am anderen Ende des Landes
  const chosenIds = new Set(chosen.map((c) => c.sc.dest.id));
  const routeH = drive(chosen);
  const alternatives = pool
    .filter((r) => !chosenIds.has(r.dest.id))
    .map((sc) => ({ sc, v: sc.score - (drive(insertBest(chosen, toItem(sc))) - routeH) * perHour }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 8)
    .map((x) => x.sc);
  return {
    start: s.start,
    end: s.end,
    norwayFrom: 1,
    norwayTo: days.length,
    stops,
    passBy: chosen.filter((c) => c.nights === 0).map((c) => c.sc),
    legs,
    days,
    totalDriveHours: legs.reduce((h, l) => h + l.hours, 0),
    totalKm: legs.reduce((k, l) => k + l.km, 0),
    slackNights: slack,
    warnings,
    alternatives,
  };
}

/** Plant die Reise; mit Startort zu Hause inklusive An- und Rückreise. */
function planFixed(s: TripSettings, opts: PlanOptions = {}, thorough = true): Plan {
  if (!s.home) return planNorway(s, opts, thorough);
  const maxT = s.transitMaxHours ?? 8;
  const end = s.end ?? s.start;
  const out = planTransit(s.home, s.start, maxT, 'out');
  const back = planTransit(s.home, end, maxT, 'back');
  const nOut = out.days.length;
  const nBack = back.days.length;
  const norwayDays = Math.max(1, s.days - nOut - nBack);
  const inner = planNorway({ ...s, home: null, startDate: addDays(s.startDate, nOut), days: norwayDays }, opts, thorough);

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
  const stops =
    selectionValue([...p.stops.map((st) => st.scored), ...p.passBy]) +
    p.stops.reduce((v, st) => v + st.scored.score * 0.15 * Math.max(0, Math.min(st.nights, nightsFor(st.dest, s.prefs.pace) + 1) - 1), 0);
  let travel = p.totalDriveHours * DRIVE_HOUR * driveWeight(p.norwayTo - p.norwayFrom + 1) + p.legs.reduce((n, l) => n + l.transitNights, 0) * TRANSIT_NIGHT;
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
  // Erst alle Wege grob vergleichen, den besten dann gründlich planen
  const evalPlan = (start: Gateway, end: Gateway | null) => {
    const p = planFixed({ ...s, start, end }, opts, false);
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
  const p = planFixed({ ...s, start: best.p.start, end: best.p.end }, opts);
  const way = (g: Gateway, back: boolean) => (g.port ? `${back ? g.back : g.via}` : g.via);
  const endG = p.end ?? p.start;
  const reason =
    endG.id === p.start.id
      ? `Hin und zurück über ${p.start.name} (${way(p.start, false)}), weil eure Ziele von dort am besten erreichbar sind.`
      : `Hin über ${p.start.name} (${way(p.start, false)}), zurück über ${endG.name} (${way(endG, true)}). So fahrt ihr keine Strecke doppelt.`;
  return { ...p, autoReason: reason };
}
