import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./syncConfig', () => ({ SYNC_URL: 'https://sync.test', SYNC_ANON_KEY: 'anon' }));

import { defaultSettings, newTrip } from '../defaults';
import { decryptTrip, encryptTrip, inviteUrl, newSync, parseInvite, syncTrip } from './sync';
import type { Trip } from '../types';

/** Nachgebauter Server mit denselben Regeln wie die SQL-Funktionen */
const db = new Map<string, { data: string; version: number }>();
beforeEach(() => {
  db.clear();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const args = JSON.parse(String(init.body));
    let body: unknown;
    if (url.endsWith('sync_get')) body = db.has(args.p_id) ? [db.get(args.p_id)] : [];
    else {
      const row = db.get(args.p_id);
      const cur = row?.version ?? 0;
      if (cur !== args.p_base) body = null;
      else {
        db.set(args.p_id, { data: args.p_data, version: cur + 1 });
        body = cur + 1;
      }
    }
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

describe('Gemeinsam planen', () => {
  it('verschlüsselt und entschlüsselt', async () => {
    const t = newTrip(defaultSettings(), 'Sommer');
    const s = newSync();
    const enc = await encryptTrip(t, s.key);
    expect(enc).not.toContain('Sommer');
    const { trip } = await decryptTrip(enc, s.key);
    expect(trip.name).toBe('Sommer');
    await expect(decryptTrip(enc, newSync().key)).rejects.toThrow();
  });
  it('Einladungslink hin und zurück', () => {
    const s = newSync();
    const code = inviteUrl(s, 'https://x/').split('#/gemeinsam/')[1];
    expect(parseInvite(code)).toEqual({ id: s.id, key: s.key });
  });
  it('zwei Geräte gleichen Änderungen ab', async () => {
    const sync = newSync();
    let a: Trip = { ...newTrip(defaultSettings(), 'Sommer'), updatedAt: 1000, sync };
    a = (await syncTrip(a))!;
    expect(a.sync!.version).toBe(1);
    // Gerät B tritt bei
    let b: Trip = { ...a, sync: { ...sync, version: 0, syncedAt: 0 }, updatedAt: 0 };
    b = (await syncTrip(b))!;
    expect(b.name).toBe('Sommer');
    expect(b.sync!.version).toBe(1);
    // B ändert, A holt es
    b = { ...b, name: 'Sommer 2027', updatedAt: 2000 };
    b = (await syncTrip(b))!;
    expect(b.sync!.version).toBe(2);
    a = (await syncTrip(a))!;
    expect(a.name).toBe('Sommer 2027');
    expect(await syncTrip(a)).toBeNull();
  });
  it('bei gleichzeitigen Änderungen gewinnt die jüngere', async () => {
    const sync = newSync();
    let a: Trip = { ...newTrip(defaultSettings(), 'X'), updatedAt: 1000, sync };
    a = (await syncTrip(a))!;
    let b: Trip = { ...a };
    a = { ...a, name: 'A', updatedAt: 2000 };
    b = { ...b, name: 'B', updatedAt: 3000 };
    a = (await syncTrip(a))!; // A schreibt zuerst
    b = (await syncTrip(b))!; // B ist jünger und überschreibt
    expect(b.name).toBe('B');
    a = (await syncTrip(a))!;
    expect(a.name).toBe('B');
  });
});
