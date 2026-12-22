import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import type { Trip } from './types';

interface TripState {
  trips: Record<string, Trip>;
  saveTrip: (trip: Trip) => void;
  /** speichert ohne updatedAt zu ändern (für den Abgleich) */
  putTrip: (trip: Trip) => void;
  deleteTrip: (id: string) => void;
}

/** Trips liegen lokal im Browser (IndexedDB). Nur bei „Gemeinsam planen“ geht eine verschlüsselte Kopie an den Sync-Server. */
export const useTrips = create<TripState>()(
  persist(
    (setState) => ({
      trips: {},
      saveTrip: (trip) => setState((s) => ({ trips: { ...s.trips, [trip.id]: { ...trip, updatedAt: Date.now() } } })),
      putTrip: (trip) => setState((s) => ({ trips: { ...s.trips, [trip.id]: trip } })),
      deleteTrip: (id) =>
        setState((s) => {
          const trips = { ...s.trips };
          delete trips[id];
          return { trips };
        }),
    }),
    {
      name: 'norwegen-camper-trips',
      version: 1,
      storage: createJSONStorage(() => ({
        getItem: async (k) => ((await get(k)) as string | undefined) ?? null,
        setItem: (k, v) => set(k, v),
        removeItem: (k) => del(k),
      })),
    },
  ),
);
