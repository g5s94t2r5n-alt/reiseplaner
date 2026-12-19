import { describe, expect, it } from 'vitest';
import { summarizeWeather } from './weatherSummary';

describe('Wetter', () => {
  it('mittelt Vorjahre um die Reisetage', () => {
    const series = {
      time: ['2024-07-01', '2024-07-02', '2024-07-20', '2025-07-01'],
      tmax: [20, 22, 30, 18],
      tmin: [10, 12, 15, 8],
      precip: [0, 5, 0, 2],
      snow: [0, 0, 0, 0],
    };
    const w = summarizeWeather(series, ['2027-07-01'])!;
    expect(w.n).toBe(3);
    expect(w.tmax).toBeCloseTo(20);
    expect(w.rainShare).toBeCloseTo(2 / 3);
  });
});
