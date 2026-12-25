import { distToLineKm } from '../lib/geo';
import type { GeoPoint } from '../types';

/** Längere Sperrungen auf Hauptstrecken, die man bei der Tagesplanung kennen muss */
export interface Roadwork {
  id: string;
  title: string;
  text: string;
  url: string;
  /** ISO-Datum, eingeschlossen */
  from: string;
  to: string;
  /** Punkt auf der Strecke und Abstand, ab dem eine Route als betroffen gilt */
  at: GeoPoint;
  radiusKm: number;
}

export const ROADWORKS: Roadwork[] = [
  {
    // Quelle: Statens vegvesen, Stand Dezember 2026. Enddatum laut Straßenseite „bis Sommer 2028“, kann sich verschieben.
    id: 'laerdal',
    title: 'Lærdalstunnel nachts gesperrt',
    text: 'Voraussichtlich bis Sommer 2028 ist der Tunnel zwischen Aurland und Lærdal von 18 bis 6 Uhr zu, außer in der Nacht auf Sonntag. Fahrt die Etappe tagsüber und plant bis zu 15 Minuten Wartezeit ein. Im Sommer ist die Schneestraße Aurlandsvegen eine schöne Alternative.',
    url: 'https://www.vegvesen.no/trafikk',
    from: '2026-11-16',
    to: '2028-08-31',
    at: { lat: 60.98, lon: 7.375 },
    radiusKm: 3,
  },
];

/** Sperrungen, die eine Route in ihrem Zeitraum betreffen */
export function roadworksOnRoute(line: GeoPoint[], fromISO: string, toISO: string): Roadwork[] {
  if (!line.length) return [];
  return ROADWORKS.filter((r) => fromISO <= r.to && toISO >= r.from && distToLineKm(r.at, line) <= r.radiusKm);
}
