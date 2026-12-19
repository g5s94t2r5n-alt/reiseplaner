import type { CostSettings, SleepStyle } from '../types';

const PER_NIGHT: Record<SleepStyle, number> = { campsite: 40, mixed: 28, wild: 10 };

export function defaultCosts(sleep: SleepStyle): CostSettings {
  return { consumption: 11, fuelPrice: 1.85, perNight: PER_NIGHT[sleep], perFerry: 35, mainFerry: null, nokPerEur: 11.5 };
}

export interface CostInput {
  /** gefahrene km in Norwegen */
  norwayKm: number;
  /** km An- und Rückreise */
  transitKm: number;
  /** Nächte in Norwegen (ohne Nachtfähre) */
  nights: number;
  /** Anzahl Inlandsfähren */
  ferries: number;
  /** Maut in NOK, null = unbekannt */
  tollNok: number | null;
  /** Mautdaten nicht erreichbar */
  tollFailed?: boolean;
}

export interface CostLine {
  id: string;
  label: string;
  eur: number | null;
  detail: string;
}

const eur = (v: number) => Math.round(v);

export function costLines(c: CostSettings, x: CostInput): CostLine[] {
  const km = x.norwayKm + x.transitKm;
  const liters = (km * c.consumption) / 100;
  return [
    { id: 'fuel', label: 'Diesel', eur: eur(liters * c.fuelPrice), detail: `${Math.round(km)} km × ${c.consumption} l/100 km × ${c.fuelPrice.toFixed(2).replace('.', ',')} €` },
    { id: 'nights', label: 'Übernachten', eur: eur(x.nights * c.perNight), detail: `${x.nights} Nächte × ${c.perNight} €` },
    {
      id: 'toll',
      label: 'Maut in Norwegen',
      eur: x.tollNok == null ? null : eur(x.tollNok / c.nokPerEur),
      detail: x.tollFailed
        ? 'Straßendatenbank gerade nicht erreichbar'
        : x.tollNok == null
          ? 'wird berechnet …'
          : `ca. ${Math.round(x.tollNok)} NOK ohne AutoPASS-Rabatt`,
    },
    { id: 'ferries', label: 'Fähren in Norwegen', eur: eur(x.ferries * c.perFerry), detail: `${x.ferries} × ${c.perFerry} €` },
    { id: 'mainFerry', label: 'Fähre hin und zurück', eur: c.mainFerry, detail: c.mainFerry == null ? 'Preis laut Buchung eintragen' : 'laut Eingabe' },
  ];
}

export function costTotal(lines: CostLine[]): number {
  return lines.reduce((s, l) => s + (l.eur ?? 0), 0);
}
