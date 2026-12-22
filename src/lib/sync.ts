import type { Trip, TripSync } from '../types';
import { fromBase64Url, fromShared, shareBase, toBase64Url, toShared, type SharedTrip } from './share';
import { SYNC_ANON_KEY, SYNC_URL } from './syncConfig';

/**
 * Gemeinsam planen: Die Reise wird auf dem Gerät mit AES-GCM verschlüsselt und nur so beim
 * Sync-Server abgelegt. Den Schlüssel kennt nur, wer den Einladungslink hat (er steht nach dem #,
 * wird also nie an einen Server geschickt). Der Server sieht nur Kennung, Version und Datensalat.
 */
export const syncEnabled = !!(SYNC_URL && SYNC_ANON_KEY);

interface Payload {
  t: SharedTrip;
  /** updatedAt der Reise */
  u: number;
}

const rand = (n: number) => toBase64Url(crypto.getRandomValues(new Uint8Array(n)));

export function newSync(): TripSync {
  return { id: rand(16), key: rand(32), version: 0, syncedAt: 0 };
}

async function aesKey(key: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', fromBase64Url(key) as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptTrip(t: Trip, key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body: Payload = { t: toShared(t), u: t.updatedAt };
  const data = new TextEncoder().encode(JSON.stringify(body));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(key), data));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return toBase64Url(out);
}

export async function decryptTrip(data: string, key: string): Promise<{ trip: Trip; updatedAt: number }> {
  const bytes = fromBase64Url(data);
  let body: Payload;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) as BufferSource }, await aesKey(key), bytes.slice(12) as BufferSource);
    body = JSON.parse(new TextDecoder().decode(plain)) as Payload;
  } catch {
    throw new Error('Die Reise ließ sich nicht entschlüsseln. Ist der Einladungslink vollständig?');
  }
  return { trip: { ...fromShared(body.t), updatedAt: body.u }, updatedAt: body.u };
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SYNC_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SYNC_ANON_KEY, Authorization: `Bearer ${SYNC_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Sync-Server antwortet nicht (${res.status})`);
  return (await res.json()) as T;
}

export async function remoteGet(id: string): Promise<{ data: string; version: number } | null> {
  const rows = await rpc<{ data: string; version: number }[]>('sync_get', { p_id: id });
  return rows[0] ?? null;
}

/** Schreibt, wenn der Server noch auf base steht. Gibt die neue Version zurück, sonst null (jemand war schneller). */
export async function remotePut(id: string, data: string, base: number): Promise<number | null> {
  return rpc<number | null>('sync_put', { p_id: id, p_data: data, p_base: base });
}

export function inviteUrl(s: TripSync, base = shareBase()): string {
  return `${base}#/gemeinsam/${s.id}.${s.key}`;
}

export function parseInvite(code: string): { id: string; key: string } | null {
  const m = /^([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{40,64})$/.exec(code);
  return m ? { id: m[1], key: m[2] } : null;
}

/**
 * Gleicht eine Reise ab. Gibt die Reise zurück, wie sie lokal gespeichert werden soll
 * (oder null, wenn sich nichts geändert hat). Bei gleichzeitigen Änderungen gewinnt die jüngere.
 */
export async function syncTrip(local: Trip): Promise<Trip | null> {
  const s = local.sync!;
  const dirty = local.updatedAt > s.syncedAt;
  const remote = await remoteGet(s.id);
  const push = async (base: number): Promise<Trip | null> => {
    const v = await remotePut(s.id, await encryptTrip(local, s.key), base);
    if (v == null) return null; // Konflikt: beim nächsten Durchlauf neu abgleichen
    return { ...local, sync: { ...s, version: v, syncedAt: local.updatedAt } };
  };
  if (!remote) return push(0);
  if (remote.version > s.version) {
    const { trip, updatedAt } = await decryptTrip(remote.data, s.key);
    if (dirty && local.updatedAt > updatedAt) return push(remote.version);
    return { ...trip, id: local.id, createdAt: local.createdAt, sync: { ...s, version: remote.version, syncedAt: updatedAt } };
  }
  if (dirty) return push(s.version);
  return null;
}
