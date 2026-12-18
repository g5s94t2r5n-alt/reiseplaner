import { GATEWAYS } from '../data/gateways';
import { haversineKm } from '../lib/geo';
import type { Gateway, GeoPoint, Place } from '../types';

/** Anreise über Autobahnen: Luftlinie × 1,15, im Schnitt 85 km/h (ohne Pausen) */
export function estimateMotorwayHours(a: GeoPoint, b: GeoPoint): number {
  return (haversineKm(a, b) * 1.15) / 85;
}
export function estimateMotorwayKm(a: GeoPoint, b: GeoPoint): number {
  return haversineKm(a, b) * 1.15;
}

export interface TravelDay {
  title: string;
  driveHours: number;
  /** Fähre an diesem Tag (bei Nachtfähren: Abfahrt am Abend) */
  ferry?: { from: string; to: string; hours: number; overnight: boolean };
  sleepAt: string;
}

export interface Transit {
  direction: 'out' | 'back';
  gateway: Gateway;
  /** Wohin man fährt: Hafen bzw. Grenzübergang */
  via: Place;
  driveHours: number;
  km: number;
  days: TravelDay[];
}

/** Ziel der Autofahrt: Abfahrtshafen der Fähre, bei Landweg der Grenzübergang */
export function transitTarget(g: Gateway): Place {
  return g.port ?? { name: g.name, lat: g.lat, lon: g.lon };
}

/**
 * Plant die Fahrt von zu Hause zum Hafen bzw. zur Grenze (oder zurück).
 * Nachtfähren ersetzen eine Übernachtung; kurze Fähren liegen am Ankunftstag in Norwegen
 * (Hinweg) bzw. am ersten Rückreisetag (Rückweg).
 */
export function planTransit(
  home: Place,
  g: Gateway,
  maxH: number,
  direction: 'out' | 'back',
  hours: (a: GeoPoint, b: GeoPoint) => number = estimateMotorwayHours,
): Transit {
  const via = transitTarget(g);
  const driveHours = haversineKm(home, via) < 15 ? 0 : hours(home, via);
  const km = driveHours ? estimateMotorwayKm(home, via) : 0;
  const crossing = g.crossingHours ?? 0;
  const overnight = !!g.overnight;
  const days: TravelDay[] = [];

  if (direction === 'out') {
    const n = driveHours === 0 ? (overnight ? 1 : 0) : Math.max(1, Math.ceil(driveHours / maxH - 0.1));
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      days.push({
        title: last ? `${i === 0 ? home.name : 'Weiter'} → ${via.name}` : `${i === 0 ? home.name : 'Weiter'} → Richtung ${via.name}`,
        driveHours: driveHours / Math.max(1, n),
        ferry: last && overnight && g.port ? { from: g.port.name, to: g.name, hours: crossing, overnight } : undefined,
        sleepAt: last ? (overnight ? 'Auf der Fähre' : `bei ${via.name}`) : 'Unterwegs',
      });
    }
  } else {
    const firstExtra = overnight ? 0 : crossing;
    const total = driveHours + firstExtra;
    const n = total === 0 ? (overnight ? 1 : 0) : Math.max(1, Math.ceil(total / maxH - 0.1));
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      days.push({
        title: last ? `${i === 0 ? via.name : 'Weiter'} → ${home.name}` : `${i === 0 ? via.name : 'Weiter'} → Richtung ${home.name}`,
        driveHours: driveHours / Math.max(1, n),
        ferry: i === 0 && g.port && !overnight ? { from: g.name, to: g.port.name, hours: crossing, overnight } : undefined,
        sleepAt: last ? 'Zu Hause' : 'Unterwegs',
      });
    }
  }
  return { direction, gateway: g, via, driveHours, km, days };
}

export interface GatewayOption {
  gateway: Gateway;
  /** Tage bis zur Ankunft in Norwegen (Fahrt + ggf. Nachtfähre) */
  days: number;
  driveHours: number;
  crossingHours: number;
}

/** Alle Wege nach Norwegen von zu Hause aus, schnellster zuerst. */
export function gatewayOptions(home: Place, maxH: number): GatewayOption[] {
  return GATEWAYS.map((g) => {
    const t = planTransit(home, g, maxH, 'out');
    return { gateway: g, days: t.days.length, driveHours: t.driveHours, crossingHours: g.crossingHours ?? 0 };
  }).sort((a, b) => a.days - b.days || a.driveHours + a.crossingHours - (b.driveHours + b.crossingHours));
}
