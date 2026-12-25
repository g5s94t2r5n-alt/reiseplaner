import { describe, expect, it } from 'vitest';
import { DESTINATIONS } from '../data/destinations';
import { GATEWAYS } from '../data/gateways';
import { roadworksOnRoute } from '../data/roadworks';
import { defaultSettings } from '../defaults';
import type { Preferences, TripSettings } from '../types';
import { activitiesFor, spreadIdeas } from './activities';
import { planTrip } from './plan';
import { rankDestinations, selectionValue } from './score';

function settings(p: Partial<TripSettings> = {}, prefs: Partial<Preferences> = {}): TripSettings {
  const d = defaultSettings();
  return { ...d, startDate: '2027-07-01', ...p, prefs: { ...d.prefs, ...prefs } };
}
const byId = (id: string) => DESTINATIONS.find((d) => d.id === id)!;

describe('Zielliste', () => {
  it('IDs sind eindeutig und Koordinaten liegen in Norwegen', () => {
    expect(new Set(DESTINATIONS.map((d) => d.id)).size).toBe(DESTINATIONS.length);
    for (const d of DESTINATIONS) {
      expect(d.lat).toBeGreaterThan(57.9);
      expect(d.lat).toBeLessThan(71.3);
      expect(d.lon).toBeGreaterThan(4.5);
      expect(d.lon).toBeLessThan(31.5);
      expect(d.todo.length).toBeGreaterThan(0);
    }
  });
  it('passt mit allen Häfen in eine Fahrzeit-Anfrage (höchstens 100 Punkte)', () => {
    expect(DESTINATIONS.length + GATEWAYS.length).toBeLessThanOrEqual(100);
  });
});

describe('Qualität der Auswahl', () => {
  it('ohne Vorlieben entsteht trotzdem ein Plan mit Klassikern', () => {
    const p = planTrip(settings({}, { interests: {} }));
    expect(p.days).toHaveLength(14);
    expect(p.stops.some((s) => s.dest.fame === 3)).toBe(true);
  });
  it('vier Wochen mit Inseln und Mitternachtssonne führen auf die Lofoten, mit Halten auf dem Weg', () => {
    const p = planTrip(settings({ days: 28 }, { interests: { islands: 2, beaches: 2, midnightSun: 2 } }));
    expect(p.stops.some((s) => s.dest.region === 'Lofoten')).toBe(true);
    expect(p.legs.reduce((n, l) => n + l.transitNights, 0)).toBeLessThanOrEqual(5);
  });
  it('Wiederholung desselben Schwerpunkts zählt weniger', () => {
    const r = rankDestinations(settings({}, { interests: { fjords: 2 } }), [7]).slice(0, 4);
    expect(selectionValue(r)).toBeLessThan(r.reduce((n, x) => n + x.score, 0));
  });
  it('kein Ort wird in einem Monat angefahren, in dem er zu ist', () => {
    for (const startDate of ['2027-05-20', '2027-09-22']) {
      const p = planTrip(settings({ startDate, days: 21 }));
      const month = (iso: string) => Number(iso.slice(5, 7));
      for (const s of p.stops) {
        const date = p.days[s.arriveDay - 1].date;
        if (s.dest.months) expect(s.dest.months).toContain(month(date));
      }
      for (const d of p.days) for (const x of d.passBy ?? []) if (x.months) expect(x.months).toContain(month(d.date));
    }
  });
  it('zu viele feste Orte: Hinweis statt stillschweigend längerer Reise', () => {
    const p = planTrip(settings({ days: 7 }), { pinned: ['nordkapp', 'geiranger', 'lysebotn'] });
    expect(p.warnings.some((w) => w.includes('festgelegten Orte'))).toBe(true);
  });
});

describe('Tagesideen', () => {
  it('keine Ganztagestour für Familien ohne Bergtouren-Wunsch', () => {
    const s = settings({ travelers: { adults: 2, children: 2, dog: false } });
    expect(activitiesFor(byId('odda'), s, [7]).some((a) => a.hard)).toBe(false);
  });
  it('Saisonales nur in der Saison', () => {
    const has = (m: number) => activitiesFor(byId('tromso'), settings(), [m]).some((a) => a.text.startsWith('Walsafari'));
    expect(has(7)).toBe(false);
    expect(has(12)).toBe(true);
  });
  it('nichts doppelt, lange Touren nicht am Ankunftstag', () => {
    const s = settings({}, { interests: { peakHikes: 2 } });
    const days = spreadIdeas(byId('odda'), s, [7], 3, true);
    const all = days.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(days[1][0]).toContain('Trolltunga');
    expect(days[0].join()).not.toContain('Trolltunga');
  });
});

describe('Sperrungen', () => {
  const line = [byId('flam'), { lat: 60.9, lon: 7.24 }, { lat: 61.06, lon: 7.51 }, byId('borgund')];
  it('Lærdalstunnel nur auf der Strecke und im Zeitraum', () => {
    expect(roadworksOnRoute(line, '2027-07-01', '2027-07-14')).toHaveLength(1);
    expect(roadworksOnRoute(line, '2029-07-01', '2029-07-14')).toHaveLength(0);
    expect(roadworksOnRoute([byId('bergen'), byId('voss')], '2027-07-01', '2027-07-14')).toHaveLength(0);
  });
});
