import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../defaults';
import { GATEWAYS } from '../data/gateways';
import type { TripSettings } from '../types';
import { planTrip, transitNightsFor } from './plan';
import { rankDestinations, scoreDestination } from './score';
import { destinationById } from '../data/destinations';

function settings(p: Partial<TripSettings> = {}): TripSettings {
  return { ...defaultSettings(), startDate: '2027-07-01', ...p };
}

describe('Bewertung', () => {
  it('Fjord-Liebhaber bekommen Fjorde nach oben', () => {
    const s = settings();
    s.prefs.interests = { fjords: 2 };
    const top = rankDestinations(s, [7]).slice(0, 5).map((r) => r.dest.id);
    expect(top).toContain('geiranger');
  });
  it('Nordlicht zählt im Sommer nicht', () => {
    const s = settings();
    s.prefs.interests = { northernLights: 2 };
    const tromso = destinationById('tromso')!;
    const summer = scoreDestination(tromso, s, [7])!;
    const winter = scoreDestination(tromso, s, [12])!;
    expect(winter.score).toBeGreaterThan(summer.score);
  });
  it('Sommer-Passstraßen fallen im Winter raus', () => {
    const s = settings();
    expect(scoreDestination(destinationById('trollstigen')!, s, [1])).toBeNull();
    expect(scoreDestination(destinationById('trollstigen')!, s, [7])).not.toBeNull();
  });
  it('Gefällt mir nicht schließt aus und dämpft Ähnliches', () => {
    const s = settings();
    s.prefs.interests = { fjords: 2, peakHikes: 1 };
    const before = scoreDestination(destinationById('hjorundfjord')!, s, [7])!.score;
    const fb = [{ id: 'preikestolen', liked: false, tags: ['peakHikes', 'fjords'] }];
    expect(scoreDestination(destinationById('preikestolen')!, s, [7], fb)).toBeNull();
    expect(scoreDestination(destinationById('hjorundfjord')!, s, [7], fb)!.score).toBeLessThan(before);
  });
});

describe('Planung', () => {
  it('Tage gehen genau auf', () => {
    for (const days of [5, 10, 14, 21]) {
      const p = planTrip(settings({ days }));
      expect(p.days.length).toBe(days);
      expect(p.days[0].kind).toBe('arrive');
      expect(p.days[p.days.length - 1].kind).toBe('depart');
      expect(p.days.map((d) => d.day)).toEqual(Array.from({ length: days }, (_, i) => i + 1));
    }
  });
  it('kurze Reise bleibt in der Nähe', () => {
    const p = planTrip(settings({ days: 5, autoGateway: false, start: GATEWAYS.find((g) => g.id === 'kristiansand')! }));
    for (const st of p.stops) expect(st.dest.lat).toBeLessThan(62);
  });
  it('drei Wochen ab Oslo, Ende Bergen: Fjorde dabei, Fahrtage nicht zu lang', () => {
    const s = settings({ days: 21, autoGateway: false, end: GATEWAYS.find((g) => g.id === 'bergen')! });
    s.prefs.maxDriveHours = 4;
    const p = planTrip(s);
    const ids = p.stops.map((x) => x.dest.id);
    expect(ids).toContain('geiranger');
    for (const d of p.days.filter((d) => d.driveHours)) expect(d.driveHours!).toBeLessThan(5.5);
    expect(p.stops.length).toBeGreaterThanOrEqual(5);
  });
  it('Festgelegte Orte bleiben drin', () => {
    const p = planTrip(settings({ days: 14 }), { pinned: ['roros'] });
    expect(p.stops.map((x) => x.dest.id)).toContain('roros');
  });
  it('Übernachtungen unterwegs', () => {
    expect(transitNightsFor(3, 4)).toBe(0);
    expect(transitNightsFor(4.3, 4)).toBe(0);
    expect(transitNightsFor(7, 4)).toBe(1);
    expect(transitNightsFor(13, 4)).toBe(3);
  });
});

describe('Automatische Wahl des Wegs nach Norwegen', () => {
  const munich = { name: 'München', lat: 48.14, lon: 11.58 };
  const hamburg = { name: 'Hamburg', lat: 53.55, lon: 9.99 };
  it('wählt einen bekannten Weg und begründet ihn', () => {
    const p = planTrip(settings({ days: 14 }));
    expect(GATEWAYS.map((g) => g.id)).toContain(p.start.id);
    expect(p.autoReason).toBeTruthy();
    expect(p.days).toHaveLength(14);
  });
  it('Nordnorwegen-Fans in drei Wochen: Tage gehen auf', () => {
    const s = settings({ days: 21, home: hamburg });
    s.prefs.interests = { midnightSun: 2, islands: 2 };
    const p = planTrip(s);
    expect(p.days).toHaveLength(21);
    expect(p.days.map((d) => d.day)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
  });
  it('Fjord-Fans ab München: Weg passt zu den Fjorden im Westen', () => {
    const s = settings({ days: 16, home: munich });
    s.prefs.interests = { fjords: 2, waterfalls: 2 };
    const p = planTrip(s);
    expect(p.days).toHaveLength(16);
    expect(p.start.id).not.toBe('svinesund');
  });
  it('ausgeschaltet bleibt der gewählte Weg', () => {
    const g = GATEWAYS.find((x) => x.id === 'bergen')!;
    const p = planTrip(settings({ days: 10, autoGateway: false, start: g }));
    expect(p.start.id).toBe('bergen');
    expect(p.autoReason).toBeUndefined();
  });
});
