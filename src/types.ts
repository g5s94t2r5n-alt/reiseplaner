export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface Place extends GeoPoint {
  name: string;
  /** Längere Beschreibung, z. B. "Bergen, Vestland" */
  label?: string;
}

/** Wie gern man etwas mag: -1 lieber nicht, 0 egal, 1 gern, 2 sehr gern */
export type Liking = -1 | 0 | 1 | 2;

export type InterestId =
  | 'fjords'
  | 'waterfalls'
  | 'glaciers'
  | 'scenicRoads'
  | 'easyHikes'
  | 'peakHikes'
  | 'paddling'
  | 'fishing'
  | 'wildlife'
  | 'islands'
  | 'beaches'
  | 'northernLights'
  | 'midnightSun'
  | 'towns'
  | 'history'
  | 'museums'
  | 'food'
  | 'family'
  | 'remote';

export type FoodStyleId = 'seafood' | 'traditional' | 'vegetarian' | 'cafes' | 'fineDining' | 'streetFood';

/** Preisniveau beim Essen: 1 günstig, 2 mittel, 3 gehoben */
export type PriceLevel = 1 | 2 | 3;

export type Pace = 'relaxed' | 'normal' | 'fast';

export type SleepStyle = 'campsite' | 'mixed' | 'wild';

export interface Camper {
  /** Länge in Metern */
  lengthM: number;
  /** Höhe in Metern */
  heightM: number;
  /** zulässiges Gesamtgewicht über 3,5 t (Mautklasse, Fähre, Straßen) */
  heavy: boolean;
}

export interface Travelers {
  adults: number;
  children: number;
  dog: boolean;
}

/** Wie man nach Norwegen kommt bzw. wo die Reise beginnt */
export interface Gateway extends Place {
  id: string;
  /** z. B. "Fähre ab Kiel" */
  via: string;
  /** Gleicher Weg auf der Rückreise, z. B. "Fähre nach Kiel" */
  back?: string;
  kind: 'ferry' | 'road' | 'custom';
  /** Abfahrtshafen außerhalb Norwegens */
  port?: Place;
  /** ungefähre Dauer der Überfahrt in Stunden */
  crossingHours?: number;
  /** Nachtfähre (Kabine) */
  overnight?: boolean;
}

export interface Preferences {
  interests: Partial<Record<InterestId, Liking>>;
  food: FoodStyleId[];
  priceLevel: PriceLevel;
  pace: Pace;
  /** maximale Fahrzeit pro Tag in Stunden */
  maxDriveHours: number;
  sleep: SleepStyle;
  /** Ruhetag ohne Fahren alle n Tage (0 = keine) */
  restDayEvery: number;
}

export interface TripSettings {
  /** ISO-Datum YYYY-MM-DD: Abfahrt zu Hause (mit `home`) bzw. erster Tag in Norwegen */
  startDate: string;
  /** Anzahl Reisetage: mit `home` die ganze Reise inkl. An- und Rückreise, sonst nur Norwegen */
  days: number;
  /** Startort zu Hause; dann werden An- und Rückreise mitgeplant */
  home?: Place | null;
  /** höchstens so viele Stunden pro Tag auf der Anreise (Autobahn) */
  transitMaxHours?: number;
  start: Gateway;
  /** null = Rundreise, zurück zum Start */
  end: Gateway | null;
  /** Hin- und Rückweg (Fähre/Grenze) automatisch wählen; start/end sind dann nur Vorgabe */
  autoGateway?: boolean;
  camper: Camper;
  travelers: Travelers;
  prefs: Preferences;
}

/** Rückmeldung zu einem Vorschlag (Gefällt mir / Gefällt mir nicht) */
export interface Feedback {
  id: string;
  liked: boolean;
  /** Merkmale des bewerteten Vorschlags, damit ähnliche Vorschläge angepasst werden */
  tags: string[];
}

/** Annahmen für den Kostenüberblick (alles änderbar) */
export interface CostSettings {
  /** Liter pro 100 km */
  consumption: number;
  /** € pro Liter */
  fuelPrice: number;
  /** € pro Nacht in Norwegen */
  perNight: number;
  /** € pro Inlandsfähre in Norwegen */
  perFerry: number;
  /** € für die Fähre(n) nach Norwegen und zurück, laut Buchung */
  mainFerry: number | null;
  /** Kronen pro Euro */
  nokPerEur: number;
}

export interface Trip {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  settings: TripSettings;
  feedback: Feedback[];
  /** Orte, die auf jeden Fall in die Route sollen */
  pinned?: string[];
  costs?: Partial<CostSettings>;
  /** Gemeinsam planen: verschlüsselt über den Sync-Server abgeglichen */
  sync?: TripSync;
}

export interface TripSync {
  /** zufällige Kennung beim Server */
  id: string;
  /** AES-Schlüssel, verlässt das Gerät nur im Einladungslink */
  key: string;
  /** zuletzt bekannte Server-Version */
  version: number;
  /** updatedAt der Reise beim letzten Abgleich */
  syncedAt: number;
}
