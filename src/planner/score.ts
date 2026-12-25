import { DESTINATIONS, type Destination } from '../data/destinations';
import { INTERESTS } from '../data/interests';
import type { Feedback, InterestId, Liking, TripSettings } from '../types';

/** Gewicht je Vorliebe */
const WEIGHT: Record<Liking, number> = { [-1]: -1.5, 0: 0, 1: 1, 2: 2.2 };

/** Höhepunkte (3) zählen überproportional, „passt etwas“ (1) nur wenig */
const STRENGTH = [0, 0.7, 2, 3.6];

/** Bekanntheit als Qualitätsmerkmal: Klassiker sollen nicht hinter Durchschnittsorten verschwinden */
const FAME_BONUS = [0, 0.4, 1.5, 3];

/** Ohne eigene Vorlieben gilt, was die meisten an Norwegen lieben */
const CLASSIC: Partial<Record<InterestId, Liking>> = { fjords: 1, scenicRoads: 1, waterfalls: 1, easyHikes: 1, towns: 1, islands: 1 };

/** Jeder weitere Ort mit demselben Schwerpunkt zählt etwas weniger, damit die Route abwechslungsreich bleibt */
const REPEAT = 0.86;

/** Wert einer Auswahl von Orten als Ganzes, mit abnehmendem Reiz bei Wiederholung. */
export function selectionValue(list: Scored[]): number {
  const seen: Partial<Record<InterestId, number>> = {};
  let sum = 0;
  for (const sc of list.slice().sort((a, b) => b.score - a.score || a.dest.id.localeCompare(b.dest.id))) {
    let v = sc.score;
    for (const p of sc.parts) {
      if (p.value > 0) v -= p.value * (1 - REPEAT ** (seen[p.id] ?? 0));
      if ((sc.dest.tags[p.id] ?? 0) >= 2) seen[p.id] = (seen[p.id] ?? 0) + (sc.dest.nights === 0 ? 0.5 : 1);
    }
    sum += v;
  }
  return sum;
}

/** Nördlich davon sind Mitternachtssonne und Nordlicht realistisch */
const ARCTIC_LAT = 66.3;

export interface Scored {
  dest: Destination;
  score: number;
  /** passende Interessen, stärkste zuerst */
  matches: { id: InterestId; label: string; icon: string; strength: number }[];
  /** Beitrag je Merkmal zur Bewertung (für Abwechslung in der Route) */
  parts: { id: InterestId; value: number }[];
  /** z. B. Klassiker oder Geheimtipp */
  badge?: string;
}

/** Zählt ein Merkmal des Orts im Reisezeitraum? */
export function tagActive(d: Destination, tag: InterestId, months: number[]): boolean {
  const seasonal = d.seasonalTags?.[tag];
  if (seasonal && !months.some((m) => seasonal.includes(m))) return false;
  const def = INTERESTS.find((i) => i.id === tag);
  if (def?.months) {
    if (!months.some((m) => def.months!.includes(m))) return false;
    if ((tag === 'northernLights' || tag === 'midnightSun') && d.lat < ARCTIC_LAT) return false;
  }
  return true;
}

/** Ist der Ort in mindestens einem Reisemonat mit dem Camper erreichbar? */
export function reachable(d: Destination, months: number[]): boolean {
  return !d.months || months.some((m) => d.months!.includes(m));
}

/** Merkmale eines Orts, die bei Rückmeldungen gelernt werden (nur deutliche Stärken) */
export function feedbackTags(d: Destination): string[] {
  return Object.entries(d.tags)
    .filter(([, s]) => (s ?? 0) >= 2)
    .map(([t]) => t);
}

function withoutNeutral(p: Partial<Record<InterestId, Liking>>): Partial<Record<InterestId, Liking>> {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== 0));
}

export function scoreDestination(d: Destination, s: TripSettings, months: number[], feedback: Feedback[] = []): Scored | null {
  if (!reachable(d, months)) return null;
  const fb = feedback.find((f) => f.id === d.id);
  if (fb && !fb.liked) return null;

  const own = Object.values(s.prefs.interests);
  const likes: Partial<Record<InterestId, Liking>> = own.some((v) => v > 0) ? { ...s.prefs.interests } : { ...CLASSIC, ...withoutNeutral(s.prefs.interests) };
  if (s.travelers.children > 0 && (likes.family ?? 0) === 0) likes.family = 1;

  let score = 0;
  const matches: Scored['matches'] = [];
  const parts: Scored['parts'] = [];
  for (const [tag, strength] of Object.entries(d.tags) as [InterestId, number][]) {
    if (!tagActive(d, tag, months)) continue;
    const w = WEIGHT[likes[tag] ?? 0];
    if (w === 0) continue;
    const value = w * STRENGTH[strength];
    score += value;
    parts.push({ id: tag, value });
    if (w > 0) {
      const def = INTERESTS.find((i) => i.id === tag)!;
      matches.push({ id: tag, label: def.label, icon: def.icon, strength });
    }
  }
  matches.sort((a, b) => b.strength * WEIGHT[likes[b.id] ?? 0] - a.strength * WEIGHT[likes[a.id] ?? 0]);

  // Rückmeldungen: ähnliche Orte stärker oder schwächer gewichten
  const tags = feedbackTags(d);
  for (const f of feedback) {
    if (f.id === d.id) continue;
    const overlap = f.tags.filter((t) => tags.includes(t)).length;
    score += (f.liked ? 0.4 : -0.5) * overlap;
  }

  if (score >= 0) score += FAME_BONUS[d.fame];
  if (fb?.liked) score += 3;

  const badge = d.fame === 3 ? 'Klassiker' : d.fame === 1 && score > 0 ? 'Geheimtipp' : undefined;

  return { dest: d, score: Math.round(score * 10) / 10, matches, parts, badge };
}

export function rankDestinations(s: TripSettings, months: number[], feedback: Feedback[] = []): Scored[] {
  return DESTINATIONS.map((d) => scoreDestination(d, s, months, feedback))
    .filter((x): x is Scored => x !== null)
    .sort((a, b) => b.score - a.score);
}
