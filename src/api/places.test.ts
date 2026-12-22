import { describe, expect, it } from 'vitest';
import { compactPlaces, parseElements } from './places';

const center = { lat: 62.1, lon: 7.2 };
const el = (id: number, tags: Record<string, string>, dLat = 0.001) => ({ type: 'node', id, lat: center.lat + dLat, lon: center.lon, tags });

describe('Ortsdaten', () => {
  it('ordnet OSM-Einträge zu und kürzt die Liste', () => {
    const els = [
      ...Array.from({ length: 60 }, (_, i) => el(i, { amenity: 'restaurant', name: `R${i}`, cuisine: i % 10 === 0 ? 'seafood' : 'pizza' }, i * 0.0005)),
      el(100, { tourism: 'camp_site', name: 'Camping', shower: 'yes' }),
      el(101, { tourism: 'viewpoint', name: 'Utsikt', wikidata: 'Q1' }),
      el(102, { waterway: 'waterfall', name: 'Foss' }),
    ];
    const np = parseElements(center, els as never);
    expect(np.eat).toHaveLength(60);
    expect(np.sleep[0].features).toContain('Duschen');
    expect(np.sights).toHaveLength(2);
    const c = compactPlaces(np);
    expect(c.eat.length).toBe(30);
    expect(c.eat.filter((e) => e.styles.includes('seafood')).length).toBeGreaterThanOrEqual(5);
    expect(c.sleep).toHaveLength(1);
  });
});
