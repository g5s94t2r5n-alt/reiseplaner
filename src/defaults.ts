import { GATEWAYS } from './data/gateways';
import { addDays, toISO } from './lib/dates';
import type { Trip, TripSettings } from './types';

/** Nächster 1. Juli, der mindestens einen Monat entfernt ist */
function nextSummer(now = new Date()): string {
  const y = now.getUTCMonth() >= 5 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  const iso = `${y}-07-01`;
  return iso > addDays(toISO(now), 30) ? iso : `${y + 1}-07-01`;
}

export function defaultSettings(): TripSettings {
  return {
    startDate: nextSummer(),
    days: 14,
    start: GATEWAYS[0],
    end: null,
    autoGateway: true,
    home: null,
    transitMaxHours: 8,
    camper: { lengthM: 7, heightM: 3, heavy: false },
    travelers: { adults: 2, children: 0, dog: false },
    prefs: {
      interests: { fjords: 2, waterfalls: 1, scenicRoads: 1, easyHikes: 1 },
      food: ['seafood', 'cafes'],
      priceLevel: 2,
      pace: 'normal',
      maxDriveHours: 4,
      sleep: 'mixed',
      restDayEvery: 4,
    },
  };
}

export function newTrip(settings: TripSettings, name: string): Trip {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    settings,
    feedback: [],
  };
}
