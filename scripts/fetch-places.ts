/**
 * Lädt Restaurants, Camping-/Stellplätze und Sehenswürdigkeiten für alle kuratierten Ziele
 * aus OpenStreetMap (Overpass) und schreibt sie nach public/data/places.json.
 * Läuft im GitHub-Workflow „Ortsdaten“ (monatlich oder per Hand): npm run places
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DESTINATIONS } from '../src/data/destinations';
import { compactPlaces, parseElements, type PlacesFile } from '../src/api/places';
import type { OsmElement } from '../src/api/overpass';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function query(lat: number, lon: number): string {
  const at = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  return `[out:json][timeout:180];
(
  nwr(around:6000,${at})[amenity~"^(restaurant|cafe|fast_food)$"][name];
  nwr(around:6000,${at})[shop=bakery][name];
  nwr(around:15000,${at})[tourism~"^(camp_site|caravan_site)$"][caravans!=no][motorhome!=no];
  nwr(around:15000,${at})[tourism~"^(viewpoint|attraction|museum)$"][name][~"^(wikidata|wikipedia)$"~"."];
  nwr(around:15000,${at})[waterway=waterfall][name];
);
out center tags qt;`;
}

async function fetchElements(lat: number, lon: number): Promise<OsmElement[]> {
  const ql = query(lat, lon);
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: new URLSearchParams({ data: ql }),
        headers: { 'User-Agent': 'norwegen-camper-reiseplaner (GitHub Actions)' },
        signal: AbortSignal.timeout(200000),
      });
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      const json = (await res.json()) as { elements: OsmElement[]; remark?: string };
      // Bei Zeitüberschreitung liefert Overpass trotzdem 200, aber mit Hinweis und unvollständigen Daten
      if (json.remark && /error|timed out|timeout/i.test(json.remark)) throw new Error(`${url}: ${json.remark}`);
      return json.elements;
    } catch (e) {
      last = e;
      console.warn(`  Versuch ${attempt + 1} fehlgeschlagen: ${(e as Error).message}`);
      await sleep(5000 * (attempt + 1));
    }
  }
  throw last;
}

/**
 * Arbeitet in Etappen: Ziele ohne Daten zuerst, dann die ältesten. Nach höchstens BUDGET_MIN Minuten
 * wird gespeichert, was da ist; der nächste Lauf macht weiter. Fehlschläge behalten die alten Daten.
 */
const FILE = 'public/data/places.json';
const BUDGET_MIN = Number(process.env.BUDGET_MIN ?? 35);
const started = Date.now();
const prev: PlacesFile & { updated?: Record<string, string> } = existsSync(FILE)
  ? JSON.parse(readFileSync(FILE, 'utf8'))
  : { generated: '', places: {} };
const updated: Record<string, string> = prev.updated ?? {};
const out: PlacesFile & { updated: Record<string, string> } = { generated: prev.generated, places: { ...prev.places }, updated };
const today = new Date().toISOString().slice(0, 10);
const addDaysISO = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
const ids = new Set(DESTINATIONS.map((d) => d.id));
for (const id of Object.keys(out.places)) if (!ids.has(id)) delete out.places[id];
const queue = DESTINATIONS.slice().sort((a, b) => (updated[a.id] ?? '').localeCompare(updated[b.id] ?? ''));

const save = () => {
  const dates = DESTINATIONS.map((d) => updated[d.id]).filter(Boolean).sort();
  out.generated = dates[0] ?? today; // ältester Stand zählt
  mkdirSync('public/data', { recursive: true });
  writeFileSync(FILE, JSON.stringify(out));
};

let done = 0;
let failed = 0;
for (const d of queue) {
  if (updated[d.id] && updated[d.id] > addDaysISO(today, -7)) continue; // höchstens wöchentlich neu laden
  if (Date.now() - started > BUDGET_MIN * 60000) {
    console.log('Zeitbudget erreicht, der nächste Lauf macht weiter.');
    break;
  }
  console.log(`${d.id} …`);
  try {
    const els = await fetchElements(d.lat, d.lon);
    const c = compactPlaces(parseElements(d, els));
    out.places[d.id] = { lat: d.lat, lon: d.lon, ...c };
    updated[d.id] = today;
    done++;
    console.log(`  ${c.eat.length} Lokale, ${c.sleep.length} Plätze, ${c.sights.length} Sehenswürdigkeiten`);
    save();
  } catch (e) {
    failed++;
    console.error(`  übersprungen: ${(e as Error).message}`);
  }
  await sleep(3000);
}
save();
const missing = DESTINATIONS.filter((d) => !out.places[d.id]).length;
console.log(`Fertig: ${done} aktualisiert, ${failed} fehlgeschlagen, ${missing} Ziele noch ohne Daten.`);
