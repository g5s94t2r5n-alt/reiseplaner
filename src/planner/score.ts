import { DESTINATIONS, type Destination } from '../data/destinations';
import { INTERESTS } from '../data/interests';
import type { Feedback, InterestId, Liking, TripSettings } from '../types';

/** Gewicht je Vorliebe */
const WEIGHT: Record<Liking, number> = { [-1]: -1.5, 0: 0, 1: 1, 2: 2.2 };

/** Nördlich davon sind Mitternachtssonne und Nordlicht realistisch */
const ARCTIC_LAT = 66.3;

export interface Scored {
  dest: Destination;
  score: number;
  /** passende Interessen, stärkste zuerst */
  matches: { id: InterestId; label: string; icon: string; strength: number }[];
  /** Begründung in Worten */
  reasons: string[];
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

export function scoreDestination(d: Destination, s: TripSettings, months: number[], feedback: Feedback[] = []): Scored | null {
  if (!reachable(d, months)) return null;
  const fb = feedback.find((f) => f.id === d.id);
  if (fb && !fb.liked) return null;

  const likes: Partial<Record<InterestId, Liking>> = { ...s.prefs.interests };
  if (s.travelers.children > 0 && (likes.family ?? 0) === 0) likes.family = 1;

  let score = 0;
  const matches: Scored['matches'] = [];
  for (const [tag, strength] of Object.entries(d.tags) as [InterestId, number][]) {
    if (!tagActive(d, tag, months)) continue;
    const w = WEIGHT[likes[tag] ?? 0];
    score += w * strength;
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

  // Bekanntheit nur als kleiner Bonus, wenn der Ort überhaupt passt
  if (score > 0) score += d.fame * 0.6;
  if (fb?.liked) score += 3;

  const reasons: string[] = [];
  if (matches.length) reasons.push(`Passt zu: ${matches.slice(0, 3).map((m) => m.label).join(', ')}`);
  if (d.fame === 3) reasons.push('Einer der bekanntesten Orte Norwegens');
  if (d.fame === 1 && score > 0) reasons.push('Eher ein Geheimtipp');
  if (fb?.liked) reasons.push('Hat euch gefallen');

  return { dest: d, score: Math.round(score * 10) / 10, matches, reasons };
}

export function rankDestinations(s: TripSettings, months: number[], feedback: Feedback[] = []): Scored[] {
  return DESTINATIONS.map((d) => scoreDestination(d, s, months, feedback))
    .filter((x): x is Scored => x !== null)
    .sort((a, b) => b.score - a.score);
}
