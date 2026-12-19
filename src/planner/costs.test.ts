import { describe, expect, it } from 'vitest';
import { costLines, costTotal, defaultCosts } from './costs';

describe('Kosten', () => {
  it('rechnet Diesel, Nächte, Maut und Fähren', () => {
    const c = { ...defaultCosts('campsite'), mainFerry: 500 };
    const lines = costLines(c, { norwayKm: 1000, transitKm: 1000, nights: 10, ferries: 2, tollNok: 1150 });
    const by = Object.fromEntries(lines.map((l) => [l.id, l.eur]));
    expect(by.fuel).toBe(Math.round(2000 * 0.11 * 1.85));
    expect(by.nights).toBe(400);
    expect(by.toll).toBe(100);
    expect(by.ferries).toBe(70);
    expect(costTotal(lines)).toBe(by.fuel! + 400 + 100 + 70 + 500);
  });
  it('Maut unbekannt zählt nicht mit', () => {
    const lines = costLines(defaultCosts('wild'), { norwayKm: 0, transitKm: 0, nights: 1, ferries: 0, tollNok: null });
    expect(costTotal(lines)).toBe(10);
  });
});
