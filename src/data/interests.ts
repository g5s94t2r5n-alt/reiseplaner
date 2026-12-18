import type { FoodStyleId, InterestId } from '../types';

export interface InterestDef {
  id: InterestId;
  label: string;
  icon: string;
  hint: string;
  /** Monate (1–12), in denen das Interesse überhaupt erlebbar ist */
  months?: number[];
}

export interface InterestGroup {
  title: string;
  items: InterestDef[];
}

export const INTEREST_GROUPS: InterestGroup[] = [
  {
    title: 'Natur & Landschaft',
    items: [
      { id: 'fjords', label: 'Fjorde', icon: '🏞️', hint: 'Geirangerfjord, Nærøyfjord, Lysefjord …' },
      { id: 'waterfalls', label: 'Wasserfälle', icon: '💦', hint: 'Vøringsfossen, Låtefossen, Sieben Schwestern …' },
      { id: 'glaciers', label: 'Gletscher', icon: '🧊', hint: 'Briksdalsbreen, Nigardsbreen, Folgefonna …' },
      { id: 'scenicRoads', label: 'Panoramastraßen', icon: '🛣️', hint: 'Nationale Touristenstraßen, Pässe, Trollstigen …' },
      { id: 'islands', label: 'Küste & Inseln', icon: '🏝️', hint: 'Lofoten, Vesterålen, Atlantikstraße …' },
      { id: 'beaches', label: 'Strände & Baden', icon: '🏖️', hint: 'Südküste, Schären, weiße Sandstrände im Norden' },
      { id: 'remote', label: 'Ruhe & Abgeschiedenheit', icon: '🌲', hint: 'Weniger Trubel, kleine Orte, Hochebenen' },
    ],
  },
  {
    title: 'Aktiv',
    items: [
      { id: 'easyHikes', label: 'Leichte Wanderungen', icon: '🥾', hint: 'Bis ca. 3 Stunden, gut markierte Wege' },
      { id: 'peakHikes', label: 'Anspruchsvolle Touren', icon: '⛰️', hint: 'Preikestolen, Trolltunga, Besseggen …' },
      { id: 'paddling', label: 'Kajak & Paddeln', icon: '🛶', hint: 'Geführte Touren oder Verleih am Fjord' },
      { id: 'fishing', label: 'Angeln', icon: '🎣', hint: 'Meer- und Fjordangeln (Meer ohne Angelschein)' },
    ],
  },
  {
    title: 'Erlebnisse',
    items: [
      { id: 'wildlife', label: 'Tiere beobachten', icon: '🐋', hint: 'Elche, Moschusochsen, Wale, Papageientaucher' },
      {
        id: 'northernLights',
        label: 'Nordlicht',
        icon: '🌌',
        hint: 'Nur dunkle Monate, vor allem nördlich des Polarkreises',
        months: [1, 2, 3, 9, 10, 11, 12],
      },
      {
        id: 'midnightSun',
        label: 'Mitternachtssonne',
        icon: '🌞',
        hint: 'Ende Mai bis Juli nördlich des Polarkreises',
        months: [5, 6, 7],
      },
      { id: 'family', label: 'Mit Kindern', icon: '👨‍👩‍👧', hint: 'Spielplätze, Tierparks, kurze Wege' },
    ],
  },
  {
    title: 'Kultur & Genuss',
    items: [
      { id: 'towns', label: 'Städte & Hafenorte', icon: '🏘️', hint: 'Bergen, Ålesund, Trondheim, Holzhausstädtchen' },
      { id: 'history', label: 'Geschichte', icon: '⛪', hint: 'Stabkirchen, Wikinger, Bergwerksstadt Røros' },
      { id: 'museums', label: 'Museen', icon: '🏛️', hint: 'Freilichtmuseen, Kunst, Seefahrt' },
      { id: 'food', label: 'Gut essen', icon: '🍽️', hint: 'Lokale Spezialitäten, Fischrestaurants, Hofläden' },
    ],
  },
];

export const INTERESTS: InterestDef[] = INTEREST_GROUPS.flatMap((g) => g.items);

export const FOOD_STYLES: { id: FoodStyleId; label: string; icon: string }[] = [
  { id: 'seafood', label: 'Fisch & Meeresfrüchte', icon: '🐟' },
  { id: 'traditional', label: 'Norwegische Küche', icon: '🥘' },
  { id: 'cafes', label: 'Cafés & Bäckereien', icon: '🥐' },
  { id: 'streetFood', label: 'Imbiss & Fischbuden', icon: '🌭' },
  { id: 'vegetarian', label: 'Vegetarisch', icon: '🥗' },
  { id: 'fineDining', label: 'Besonderes Essen', icon: '🍷' },
];

export const LIKING_LABELS: Record<number, string> = {
  [-1]: 'Lieber nicht',
  0: 'Egal',
  1: 'Gern',
  2: 'Sehr gern',
};

/** Interessen, die im Reisezeitraum nicht erlebbar sind */
export function unavailableInterests(months: number[]): InterestDef[] {
  return INTERESTS.filter((i) => i.months && !months.some((m) => i.months!.includes(m)));
}
