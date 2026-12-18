import type { Gateway } from '../types';

/**
 * Übliche Wege nach Norwegen mit dem Camper. Koordinaten = Fährterminal bzw.
 * Grenzübergang. Überfahrtszeiten sind ungefähre Werte: Fahrpläne und Preise
 * ändern sich, vor der Buchung beim Fährbetreiber prüfen.
 */
const HIRTSHALS = { name: 'Hirtshals', lat: 57.5934, lon: 9.9643 };

export const GATEWAYS: Gateway[] = [
  { id: 'oslo', name: 'Oslo', via: 'Fähre ab Kiel', back: 'Fähre nach Kiel', kind: 'ferry', lat: 59.9037, lon: 10.7395,
    port: { name: 'Kiel', lat: 54.3165, lon: 10.1395 }, crossingHours: 20, overnight: true },
  { id: 'kristiansand', name: 'Kristiansand', via: 'Fähre ab Hirtshals', back: 'Fähre nach Hirtshals', kind: 'ferry', lat: 58.1433, lon: 7.9958,
    port: HIRTSHALS, crossingHours: 3.25 },
  { id: 'larvik', name: 'Larvik', via: 'Fähre ab Hirtshals', back: 'Fähre nach Hirtshals', kind: 'ferry', lat: 59.0498, lon: 10.0361,
    port: HIRTSHALS, crossingHours: 3.75 },
  { id: 'stavanger', name: 'Stavanger', via: 'Fähre ab Hirtshals', back: 'Fähre nach Hirtshals', kind: 'ferry', lat: 58.9746, lon: 5.7247,
    port: HIRTSHALS, crossingHours: 11, overnight: true },
  { id: 'bergen', name: 'Bergen', via: 'Fähre ab Hirtshals', back: 'Fähre nach Hirtshals', kind: 'ferry', lat: 60.3989, lon: 5.3175,
    port: HIRTSHALS, crossingHours: 16.5, overnight: true },
  { id: 'sandefjord', name: 'Sandefjord', via: 'Fähre ab Strömstad', back: 'Fähre nach Strömstad', kind: 'ferry', lat: 59.1276, lon: 10.2287,
    port: { name: 'Strömstad', lat: 58.9376, lon: 11.1707 }, crossingHours: 2.5 },
  { id: 'svinesund', name: 'Svinesund', via: 'Über Schweden (E6)', back: 'Über Schweden (E6)', kind: 'road', lat: 59.0928, lon: 11.2615 },
];

export function gatewayById(id: string): Gateway | undefined {
  return GATEWAYS.find((g) => g.id === id);
}
