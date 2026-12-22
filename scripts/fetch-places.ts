/**
 * Lädt Restaurants, Camping-/Stellplätze und Sehenswürdigkeiten für alle kuratierten Ziele
 * aus OpenStreetMap (Overpass) und schreibt sie nach public/data/places.json.
 * Läuft im GitHub-Workflow „Ortsdaten“ (monatlich oder per Hand): npm run places
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { DESTINATIONS } from '../src/data/destinations';
import { compactPlaces, parseElements, type PlacesFile } from '../src/api/places';
import type { OsmElement } from '../src/api/overpass';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function query(lat: number, lon: number): string {
  const at = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  return `[out:json][timeout:60];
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
  for (let attempt = 0; attempt < 8; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: new URLSearchParams({ data: ql }),
        headers: { 'User-Agent': 'norwegen-camper-reiseplaner (GitHub Actions)' },
        signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      const json = (await res.json()) as { elements: OsmElement[] };
      return json.elements;
    } catch (e) {
      last = e;
      console.warn(`  Versuch ${attempt + 1} fehlgeschlagen: ${(e as Error).message}`);
      await sleep(5000 * (attempt + 1));
    }
  }
  throw last;
}

const out: PlacesFile = { generated: new Date().toISOString().slice(0, 10), places: {} };
let failed = 0;
for (const d of DESTINATIONS) {
  console.log(`${d.id} …`);
  try {
    const els = await fetchElements(d.lat, d.lon);
    const c = compactPlaces(parseElements(d, els));
    out.places[d.id] = { lat: d.lat, lon: d.lon, ...c };
    console.log(`  ${c.eat.length} Lokale, ${c.sleep.length} Plätze, ${c.sights.length} Sehenswürdigkeiten`);
  } catch (e) {
    failed++;
    console.error(`  übersprungen: ${(e as Error).message}`);
  }
  await sleep(2000);
}
if (failed > DESTINATIONS.length / 4) {
  console.error(`${failed} Ziele fehlgeschlagen, Datei wird nicht geschrieben.`);
  process.exit(1);
}
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/places.json', JSON.stringify(out));
console.log(`Fertig: ${Object.keys(out.places).length} Ziele, ${failed} fehlgeschlagen.`);
