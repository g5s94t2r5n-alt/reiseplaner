import { describe, expect, it } from 'vitest';
import { campsiteFeatures, classifyEatery, rankCampsites, rankEateries, type Campsite, type Eatery } from './places';
import { extractFerries } from './osrm';

describe('OSM-Daten', () => {
  it('erkennt Essensstile', () => {
    expect(classifyEatery({ amenity: 'restaurant', cuisine: 'seafood;regional' }).styles).toEqual(expect.arrayContaining(['seafood', 'traditional']));
    expect(classifyEatery({ amenity: 'cafe' }).styles).toContain('cafes');
    expect(classifyEatery({ amenity: 'fast_food', cuisine: 'burger' }).price).toBe(1);
    expect(classifyEatery({ amenity: 'restaurant', 'diet:vegetarian': 'yes' }).vegetarian).toBe(true);
  });
  it('Ausstattung von Campingplätzen', () => {
    expect(campsiteFeatures({ power_supply: 'yes', shower: 'hot', fee: 'no', toilets: 'no' })).toEqual(['Kostenlos', 'Strom', 'Duschen']);
  });
  it('sortiert nach Vorlieben', () => {
    const base = { lat: 0, lon: 0, cuisine: [], price: 2 as const, osmUrl: '' };
    const list: Eatery[] = [
      { ...base, id: 'a', name: 'Pizza', kind: 'restaurant', styles: [], distanceKm: 0.2 },
      { ...base, id: 'b', name: 'Fisch', kind: 'restaurant', styles: ['seafood'], distanceKm: 2 },
    ];
    expect(rankEateries(list, ['seafood'], 2)[0].id).toBe('b');
  });
  it('filtert zu kurze Stellplätze und bevorzugt freie bei Freistehen', () => {
    const base = { lat: 0, lon: 0, osmUrl: '', features: [] };
    const list: Campsite[] = [
      { ...base, id: 'c', name: 'Camping', kind: 'campsite', distanceKm: 1 },
      { ...base, id: 'f', name: 'Frei', kind: 'free', distanceKm: 5 },
      { ...base, id: 'k', name: 'Kurz', kind: 'free', distanceKm: 1, maxLengthM: 6 },
    ];
    const r = rankCampsites(list, 'wild', 7.5);
    expect(r.map((x) => x.id)).toEqual(['f', 'c']);
  });
  it('fasst Fähren zusammen', () => {
    const step = (mode: string, name: string, d: number) => ({ mode, name, duration: d, distance: d * 5, maneuver: { location: [7, 62] as [number, number] } });
    const f = extractFerries([step('driving', 'E39', 600), step('ferry', 'Molde–Vestnes', 1500), step('ferry', '', 300), step('driving', 'E136', 100)]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ name: 'Molde–Vestnes', minutes: 30 });
  });
});
