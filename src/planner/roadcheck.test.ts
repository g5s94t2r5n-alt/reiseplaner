import { describe, expect, it } from 'vitest';
import { parseWktPoints } from '../api/nvdb';
import { sumTolls } from './roadcheck';
import { distToLineKm, pointAlong } from '../lib/geo';

describe('NVDB und Geometrie', () => {
  it('liest WKT mit lat/lon-Reihenfolge', () => {
    expect(parseWktPoints('POINT Z (59.93145778 10.70870196 49.62650543)')).toEqual([{ lat: 59.93145778, lon: 10.70870196 }]);
    const l = parseWktPoints('LINESTRING Z (62.56 7.40 9.9, 62.57 7.35 20.4)');
    expect(l).toHaveLength(2);
    expect(l[1]).toEqual({ lat: 62.57, lon: 7.35 });
    expect(parseWktPoints('MULTILINESTRING Z ((62.1 7.1 5, 62.2 7.2 6), (62.3 7.3 7, 62.4 7.4 8))')).toHaveLength(4);
  });
  it('Abstand zur Linie', () => {
    const line = [
      { lat: 60, lon: 10 },
      { lat: 60, lon: 11 },
    ];
    expect(distToLineKm({ lat: 60, lon: 10.5 }, line)).toBeLessThan(0.01);
    expect(distToLineKm({ lat: 60.01, lon: 10.5 }, line)).toBeCloseTo(1.1, 1);
  });
  it('Punkt entlang der Linie', () => {
    const p = pointAlong([{ lat: 60, lon: 10 }, { lat: 60, lon: 12 }], 0.5);
    expect(p.lon).toBeCloseTo(11, 2);
  });
});

describe('Maut zusammenfassen', () => {
  it('Osloer Ring zählt einmal, Rampen gar nicht, beide Richtungen einmal', () => {
    const r = sumTolls([
      { name: 'Påkjøring operatunnelen', nok: 42, group: 1 },
      { name: 'E6 Lodalen', nok: 42, group: 1 },
      { name: 'E6 Lodalen', nok: 40, group: 1 },
      { name: 'E6 Alnabru', nok: 42, group: 1 },
      { name: 'E6 Vien', nok: 23, group: null },
      { name: 'E6 Vien', nok: 23, group: null },
      { name: 'Rv.13 Hardangerbrua', nok: 143 },
    ]);
    expect(r.map((x) => x.nok).sort((a, b) => a - b)).toEqual([23, 42, 143]);
  });
});
