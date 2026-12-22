import { haversineKm } from '../lib/geo';
import type { FoodStyleId, GeoPoint, PriceLevel, SleepStyle } from '../types';
import { cached, createLimiter, DAY, fetchJson } from './http';
import { overpass, type OsmElement } from './overpass';

export interface Eatery extends GeoPoint {
  id: string;
  name: string;
  kind: 'restaurant' | 'cafe' | 'fast_food' | 'bakery';
  cuisine: string[];
  styles: FoodStyleId[];
  price: PriceLevel;
  distanceKm: number;
  website?: string;
  phone?: string;
  openingHours?: string;
  vegetarian?: boolean;
  outdoor?: boolean;
  osmUrl: string;
}

export interface Campsite extends GeoPoint {
  id: string;
  name: string;
  kind: 'campsite' | 'motorhome' | 'free';
  distanceKm: number;
  features: string[];
  website?: string;
  phone?: string;
  openingHours?: string;
  maxLengthM?: number;
  osmUrl: string;
}

export interface Sight extends GeoPoint {
  id: string;
  name: string;
  kind: string;
  distanceKm: number;
  website?: string;
  wikipedia?: string;
  osmUrl: string;
}

export interface NearbyPlaces {
  eat: Eatery[];
  sleep: Campsite[];
  sights: Sight[];
}

const pos = (e: OsmElement): GeoPoint | null => {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  return lat != null && lon != null ? { lat, lon } : null;
};

const osmUrl = (e: OsmElement) => `https://www.openstreetmap.org/${e.type}/${e.id}`;

function split(v?: string): string[] {
  return v ? v.split(/[;,]/).map((x) => x.trim().toLowerCase()).filter(Boolean) : [];
}

const SEAFOOD = /seafood|fish|sushi|fish_and_chips/;
const TRADITIONAL = /regional|norwegian|nordic|scandinavian|local|traditional/;
const FINE = /fine_dining|gourmet/;

/** Ordnet einen OSM-Eintrag den Essensvorlieben der App zu. */
export function classifyEatery(tags: Record<string, string>): Pick<Eatery, 'kind' | 'cuisine' | 'styles' | 'price' | 'vegetarian'> {
  const cuisine = split(tags.cuisine);
  const c = cuisine.join(' ');
  const kind: Eatery['kind'] =
    tags.shop === 'bakery' ? 'bakery' : tags.amenity === 'cafe' ? 'cafe' : tags.amenity === 'fast_food' ? 'fast_food' : 'restaurant';
  const styles = new Set<FoodStyleId>();
  if (SEAFOOD.test(c)) styles.add('seafood');
  if (TRADITIONAL.test(c)) styles.add('traditional');
  if (kind === 'cafe' || kind === 'bakery' || /coffee|cake|bakery|waffle/.test(c)) styles.add('cafes');
  if (kind === 'fast_food' || /burger|hot_dog|kebab|pizza/.test(c)) styles.add('streetFood');
  const vegetarian = /^(yes|only)$/.test(tags['diet:vegetarian'] ?? '') || /^(yes|only)$/.test(tags['diet:vegan'] ?? '') || /vegetarian|vegan/.test(c);
  if (vegetarian) styles.add('vegetarian');
  if (FINE.test(c) || tags.stars || tags['michelin'] ) styles.add('fineDining');
  const price: PriceLevel = styles.has('fineDining') ? 3 : kind === 'restaurant' ? 2 : 1;
  return { kind, cuisine, styles: [...styles], price, vegetarian };
}

const FEATURES: [string, (v: string) => boolean, string][] = [
  ['power_supply', (v) => v !== 'no', 'Strom'],
  ['shower', (v) => v !== 'no', 'Duschen'],
  ['toilets', (v) => v !== 'no', 'WC'],
  ['sanitary_dump_station', (v) => v !== 'no', 'Entsorgung'],
  ['drinking_water', (v) => v !== 'no', 'Wasser'],
  ['internet_access', (v) => v !== 'no', 'WLAN'],
  ['washing_machine', (v) => v === 'yes', 'Waschmaschine'],
  ['dog', (v) => v === 'yes', 'Hunde erlaubt'],
];

export function campsiteFeatures(tags: Record<string, string>): string[] {
  const out = FEATURES.filter(([k, ok]) => tags[k] && ok(tags[k])).map(([, , label]) => label);
  if (tags.fee === 'no') out.unshift('Kostenlos');
  return out;
}

function campsiteKind(tags: Record<string, string>): Campsite['kind'] {
  if (tags.fee === 'no') return 'free';
  if (tags.tourism === 'caravan_site') return 'motorhome';
  return 'campsite';
}

const SIGHT_KIND: Record<string, string> = {
  viewpoint: 'Aussichtspunkt',
  attraction: 'Sehenswürdigkeit',
  museum: 'Museum',
  waterfall: 'Wasserfall',
  glacier: 'Gletscher',
  peak: 'Gipfel',
  church: 'Kirche',
};

/**
 * Restaurants, Cafés, Camping- und Stellplätze sowie Sehenswürdigkeiten rund um einen Ort,
 * aus OpenStreetMap (kostenlos, ohne Schlüssel). Bewertungen gibt es dort nicht.
 */
export async function nearbyPlaces(
  center: GeoPoint,
  opts: { eatKm?: number; sleepKm?: number; force?: boolean } = {},
): Promise<NearbyPlaces & { fallback?: boolean; storedAt?: string }> {
  if (!opts.force) {
    const st = await storedPlaces(center).catch(() => null);
    if (st) return st;
  }
  try {
    return await overpassNearby(center, opts);
  } catch {
    const fb = await photonNearby(center);
    if (!fb.eat.length && !fb.sleep.length) throw new Error('OpenStreetMap-Server sind gerade ausgelastet');
    return { ...fb, fallback: true };
  }
}

async function overpassNearby(center: GeoPoint, opts: { eatKm?: number; sleepKm?: number; force?: boolean }): Promise<NearbyPlaces> {
  const eatM = Math.round((opts.eatKm ?? 6) * 1000);
  const sleepM = Math.round((opts.sleepKm ?? 15) * 1000);
  const at = `${center.lat.toFixed(4)},${center.lon.toFixed(4)}`;
  const ql = `[out:json][timeout:25];
(
  nwr(around:${eatM},${at})[amenity~"^(restaurant|cafe|fast_food)$"][name];
  nwr(around:${eatM},${at})[shop=bakery][name];
  nwr(around:${sleepM},${at})[tourism~"^(camp_site|caravan_site)$"][caravans!=no][motorhome!=no];
  nwr(around:${sleepM},${at})[tourism~"^(viewpoint|attraction|museum)$"][name][~"^(wikidata|wikipedia)$"~"."];
  nwr(around:${sleepM},${at})[waterway=waterfall][name];
);
out center tags qt;`;
  const data = await overpass<{ elements: OsmElement[] }>(ql, `near:${at}:${eatM}:${sleepM}`, { timeoutMs: 25000, force: opts.force });

  return parseElements(center, data.elements);
}


/** Wandelt Overpass-Elemente in Lokale, Plätze und Sehenswürdigkeiten um. */
export function parseElements(center: GeoPoint, elements: OsmElement[]): NearbyPlaces {
  const eat: Eatery[] = [];
  const sleep: Campsite[] = [];
  const sights: Sight[] = [];
  for (const e of elements) {
    const p = pos(e);
    const t = e.tags ?? {};
    if (!p) continue;
    const base = {
      id: `${e.type}${e.id}`,
      lat: p.lat,
      lon: p.lon,
      distanceKm: haversineKm(center, p),
      website: t.website ?? t['contact:website'],
      phone: t.phone ?? t['contact:phone'],
      osmUrl: osmUrl(e),
    };
    if (t.amenity === 'restaurant' || t.amenity === 'cafe' || t.amenity === 'fast_food' || t.shop === 'bakery') {
      eat.push({ ...base, name: t.name, openingHours: t.opening_hours, outdoor: t.outdoor_seating === 'yes', ...classifyEatery(t) });
    } else if (t.tourism === 'camp_site' || t.tourism === 'caravan_site') {
      const len = parseFloat(t.maxlength ?? '');
      sleep.push({
        ...base,
        name: t.name ?? (t.tourism === 'caravan_site' ? 'Wohnmobil-Stellplatz' : 'Campingplatz'),
        kind: campsiteKind(t),
        features: campsiteFeatures(t),
        openingHours: t.opening_hours,
        maxLengthM: Number.isFinite(len) ? len : undefined,
      });
    } else {
      const kind = t.waterway === 'waterfall' ? 'waterfall' : t.tourism;
      sights.push({ ...base, name: t.name, kind: SIGHT_KIND[kind] ?? 'Sehenswürdigkeit', wikipedia: t.wikipedia });
    }
  }
  return { eat, sleep, sights };
}

/** Sortiert Lokale nach Vorlieben, Preisniveau, Datenqualität und Entfernung. */
export function rankEateries(list: Eatery[], styles: FoodStyleId[], price: PriceLevel): Eatery[] {
  const score = (e: Eatery) => {
    let s = 0;
    s += e.styles.filter((x) => styles.includes(x)).length * 3;
    s -= Math.max(0, e.price - price) * 2;
    if (e.website) s += 1;
    if (e.openingHours) s += 0.5;
    if (e.cuisine.length) s += 0.5;
    s -= e.distanceKm * 0.3;
    return s;
  };
  return list.slice().sort((a, b) => score(b) - score(a));
}

/** Sortiert Übernachtungsplätze passend zur Vorliebe und filtert zu kurze Plätze aus. */
export function rankCampsites(list: Campsite[], sleep: SleepStyle, lengthM: number): Campsite[] {
  const order: Record<SleepStyle, Campsite['kind'][]> = {
    campsite: ['campsite', 'motorhome', 'free'],
    mixed: ['campsite', 'motorhome', 'free'],
    wild: ['free', 'motorhome', 'campsite'],
  };
  const rank = order[sleep];
  return list
    .filter((c) => !c.maxLengthM || c.maxLengthM >= lengthM)
    .sort((a, b) => {
      const k = rank.indexOf(a.kind) - rank.indexOf(b.kind);
      if (sleep !== 'mixed' && k) return k;
      return b.features.length * 0.5 - b.distanceKm * 0.2 - (a.features.length * 0.5 - a.distanceKm * 0.2);
    });
}

/* ---------- Ersatz, wenn Overpass ausgelastet ist: Photon-Suche nach Kategorie ---------- */

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; osm_key?: string; osm_value?: string; osm_type: string; osm_id: number };
}

const photonLimit = createLimiter(300, 2);
const OSM_TYPE: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };

/** Photon findet nur Namen, die zum Suchwort passen; daher mehrere typische Wörter. */
const PHOTON_QUERIES: [string, string][] = [
  ['restaurant', 'amenity:restaurant'],
  ['spiseri', 'amenity:restaurant'],
  ['kafe', 'amenity:cafe'],
  ['cafe', 'amenity:cafe'],
  ['bakeri', 'shop:bakery'],
  ['grill', 'amenity:fast_food'],
  ['camping', 'tourism:camp_site'],
  ['camping', 'tourism:caravan_site'],
  ['bobil', 'tourism:caravan_site'],
];

async function photonNearby(center: GeoPoint): Promise<NearbyPlaces> {
  const bbox = [center.lon - 0.25, center.lat - 0.12, center.lon + 0.25, center.lat + 0.12].map((x) => x.toFixed(3)).join(',');
  const results = await Promise.all(
    PHOTON_QUERIES.map(([q, tag]) => {
      const url = `https://photon.komoot.io/api/?q=${q}&osm_tag=${tag}&bbox=${bbox}&limit=15`;
      return cached(`photon-near:${url}`, 7 * DAY, () => photonLimit(() => fetchJson<{ features: PhotonFeature[] }>(url))).catch(() => ({
        features: [] as PhotonFeature[],
      }));
    }),
  );
  const seen = new Set<string>();
  const eat: Eatery[] = [];
  const sleep: Campsite[] = [];
  for (const f of results.flatMap((r) => r.features)) {
    const p = f.properties;
    const id = `${p.osm_type}${p.osm_id}`;
    if (!p.name || seen.has(id)) continue;
    seen.add(id);
    const pt = { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
    const distanceKm = haversineKm(center, pt);
    const osm = `https://www.openstreetmap.org/${OSM_TYPE[p.osm_type] ?? 'node'}/${p.osm_id}`;
    const tags: Record<string, string> = { [p.osm_key ?? '']: p.osm_value ?? '' };
    if (p.osm_key === 'tourism') {
      if (distanceKm <= 15) sleep.push({ id, name: p.name, ...pt, distanceKm, kind: campsiteKind(tags), features: [], osmUrl: osm });
    } else if (distanceKm <= 8) {
      eat.push({ id, name: p.name, ...pt, distanceKm, osmUrl: osm, ...classifyEatery(tags) });
    }
  }
  return { eat, sleep, sights: [] };
}

/* ---------- Vorab gespeicherte Daten für die kuratierten Ziele ---------- */

/**
 * Ein GitHub-Workflow lädt Restaurants, Stellplätze und Sehenswürdigkeiten für alle Ziele
 * regelmäßig aus OpenStreetMap und legt sie als data/places.json neben die App.
 * So klappt es auch, wenn Overpass ausgelastet ist, und ohne Netz (der Service Worker speichert die Datei).
 */
export interface PlacesFile {
  generated: string;
  places: Record<string, NearbyPlaces & GeoPoint>;
}

let storedFile: Promise<PlacesFile | null> | null = null;

export function loadPlacesFile(): Promise<PlacesFile | null> {
  if (!storedFile) {
    storedFile = fetch(`${import.meta.env.BASE_URL}data/places.json`)
      .then((r) => (r.ok ? (r.json() as Promise<PlacesFile>) : null))
      .catch(() => null)
      .then((f) => {
        if (!f) storedFile = null; // später nochmal versuchen
        return f;
      });
  }
  return storedFile;
}

/** Liegt ein gespeichertes Ziel höchstens 1 km entfernt, nehmen wir dessen Daten. */
export async function storedPlaces(center: GeoPoint): Promise<(NearbyPlaces & { storedAt: string }) | null> {
  const f = await loadPlacesFile();
  if (!f) return null;
  for (const p of Object.values(f.places)) {
    if (haversineKm(p, center) <= 1) {
      const fix = <T extends GeoPoint & { distanceKm: number }>(l: T[]) => l.map((x) => ({ ...x, distanceKm: haversineKm(center, x) }));
      return { eat: fix(p.eat), sleep: fix(p.sleep), sights: fix(p.sights), storedAt: f.generated };
    }
  }
  return null;
}

/**
 * Wählt für die gespeicherte Datei eine handliche Auswahl aus: die besten Lokale je Stil,
 * dazu die nächstgelegenen mit guten Angaben, alle passenden Stellplätze und die wichtigsten Sehenswürdigkeiten.
 */
export function compactPlaces(np: NearbyPlaces, limits = { eat: 30, sleep: 25, sights: 15 }): NearbyPlaces {
  const info = (e: Eatery) => (e.website ? 1 : 0) + (e.openingHours ? 0.5 : 0) + (e.cuisine.length ? 0.5 : 0) - e.distanceKm * 0.3;
  const eat = new Map<string, Eatery>();
  const styles: FoodStyleId[] = ['seafood', 'traditional', 'cafes', 'streetFood', 'vegetarian', 'fineDining'];
  for (const s of styles) {
    np.eat
      .filter((e) => e.styles.includes(s))
      .sort((a, b) => info(b) - info(a))
      .slice(0, 5)
      .forEach((e) => eat.set(e.id, e));
  }
  for (const e of np.eat.slice().sort((a, b) => info(b) - info(a))) {
    if (eat.size >= limits.eat) break;
    eat.set(e.id, e);
  }
  const round = <T extends GeoPoint & { distanceKm: number }>(x: T): T => ({
    ...x,
    lat: Math.round(x.lat * 1e5) / 1e5,
    lon: Math.round(x.lon * 1e5) / 1e5,
    distanceKm: Math.round(x.distanceKm * 100) / 100,
  });
  return {
    eat: [...eat.values()].map(round),
    sleep: np.sleep
      .slice()
      .sort((a, b) => b.features.length * 0.5 - b.distanceKm * 0.2 - (a.features.length * 0.5 - a.distanceKm * 0.2))
      .slice(0, limits.sleep)
      .map(round),
    sights: np.sights
      .slice()
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limits.sights)
      .map(round),
  };
}
