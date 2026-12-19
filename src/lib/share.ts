import type { Trip, TripSettings } from '../types';
import { feedbackTags } from '../planner/score';
import { destinationById } from '../data/destinations';

/**
 * Reise per Link übertragen (z. B. Mac → Handy). Einstellungen, festgehaltene Orte und
 * Bewertungen werden komprimiert in den Teil nach "#" gepackt. Dieser Teil wird nie an einen
 * Server geschickt; Route und Daten baut das Zielgerät selbst neu auf.
 */
export const PUBLIC_URL = 'https://g5s94t2r5n-alt.github.io/reiseplaner/';

export interface SharedTrip {
  v: 1;
  i: string;
  n: string;
  s: TripSettings;
  p?: string[];
  /** Bewertungen: [id, 1 = gefällt, 0 = gefällt nicht] */
  f?: [string, 0 | 1][];
  c?: Trip['costs'];
}

export function toShared(t: Trip): SharedTrip {
  return { v: 1, i: t.id, n: t.name, s: t.settings, p: t.pinned, f: t.feedback.map((f) => [f.id, f.liked ? 1 : 0]), c: t.costs };
}

export function fromShared(sh: SharedTrip): Trip {
  const now = Date.now();
  return {
    id: sh.i,
    name: sh.n,
    createdAt: now,
    updatedAt: now,
    settings: sh.s,
    pinned: sh.p,
    costs: sh.c,
    feedback: (sh.f ?? []).map(([id, liked]) => {
      const d = destinationById(id);
      return { id, liked: liked === 1, tags: d ? feedbackTags(d) : [] };
    }),
  };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export async function encodeTrip(t: Trip): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(toShared(t)));
  return toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function decodeTrip(data: string): Promise<Trip> {
  let sh: SharedTrip;
  try {
    const bytes = await pipe(fromBase64Url(data), new DecompressionStream('deflate-raw'));
    sh = JSON.parse(new TextDecoder().decode(bytes)) as SharedTrip;
  } catch {
    throw new Error('Der Link ist unvollständig oder beschädigt. Bitte den ganzen Link kopieren oder den QR-Code erneut scannen.');
  }
  if (!sh || sh.v !== 1 || !sh.s?.startDate || !sh.s.start) throw new Error('Dieser Link enthält keine gültige Reise.');
  return fromShared(sh);
}

/** Lokal entstandene Links zeigen auf die Online-Version. */
export function shareBase(loc: Pick<Location, 'hostname' | 'origin' | 'pathname'> = location): string {
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname)) return PUBLIC_URL;
  return loc.origin + loc.pathname;
}

export async function shareUrl(t: Trip, base = shareBase()): Promise<string> {
  return `${base}#/teilen/${await encodeTrip(t)}`;
}
