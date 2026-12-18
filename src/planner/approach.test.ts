import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../defaults';
import { gatewayById } from '../data/gateways';
import { gatewayOptions, planTransit } from './approach';
import { planTrip } from './plan';

const munich = { name: 'München', lat: 48.137, lon: 11.575 };
const hamburg = { name: 'Hamburg', lat: 53.551, lon: 9.994 };

describe('Anreise', () => {
  it('Hamburg nach Kiel: ein Tag, Nachtfähre', () => {
    const t = planTransit(hamburg, gatewayById('oslo')!, 8, 'out');
    expect(t.days).toHaveLength(1);
    expect(t.days[0].ferry?.overnight).toBe(true);
    expect(t.days[0].sleepAt).toBe('Auf der Fähre');
  });
  it('München nach Hirtshals: zwei Fahrtage bei 8 Std.', () => {
    const t = planTransit(munich, gatewayById('kristiansand')!, 8, 'out');
    expect(t.days.length).toBe(2);
    expect(t.driveHours).toBeGreaterThan(12);
  });
  it('Rückweg mit kurzer Fähre beginnt mit der Überfahrt', () => {
    const t = planTransit(hamburg, gatewayById('kristiansand')!, 8, 'back');
    expect(t.days[0].ferry?.from).toBe('Kristiansand');
  });
  it('schnellste Wege zuerst', () => {
    const opts = gatewayOptions(hamburg, 8);
    expect(opts[0].days).toBeLessThanOrEqual(opts[opts.length - 1].days);
  });
  it('Gesamtplan zählt An- und Rückreise mit', () => {
    const s = { ...defaultSettings(), startDate: '2027-07-01', days: 18, home: munich };
    const p = planTrip(s);
    expect(p.days).toHaveLength(18);
    expect(p.days[0].kind).toBe('travel');
    expect(p.days[p.days.length - 1].kind).toBe('travel');
    expect(p.norwayFrom).toBeGreaterThan(1);
    expect(p.days.map((d) => d.day)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(p.stops[0].arriveDay).toBeGreaterThanOrEqual(p.norwayFrom);
  });
});
