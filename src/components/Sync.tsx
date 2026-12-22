import { useEffect, useRef, useState } from 'react';
import { renderSVG } from 'uqr';
import { create } from 'zustand';
import { decryptTrip, inviteUrl, newSync, parseInvite, remoteGet, syncEnabled, syncTrip } from '../lib/sync';
import { go } from '../nav';
import { useTrips } from '../store';
import type { Trip } from '../types';

type SyncState = { state: 'ok' | 'busy' | 'error'; at: number; error?: string };
const useSyncStatus = create<{ s: Record<string, SyncState>; set: (id: string, v: SyncState) => void }>()((set) => ({
  s: {},
  set: (id, v) => set((st) => ({ s: { ...st.s, [id]: v } })),
}));

const INTERVAL = 20000;

/** Gleicht im Hintergrund alle gemeinsamen Reisen ab: alle 20 Sekunden, nach Änderungen und wenn die App wieder aktiv wird. */
export function SyncRunner() {
  const trips = useTrips((s) => s.trips);
  const putTrip = useTrips((s) => s.putTrip);
  const setStatus = useSyncStatus((s) => s.set);
  const running = useRef(false);
  const latest = useRef(trips);
  latest.current = trips;

  const runAll = async () => {
    if (running.current || !navigator.onLine || document.visibilityState === 'hidden') return;
    running.current = true;
    try {
      for (const t of Object.values(latest.current)) {
        if (!t.sync) continue;
        try {
          const next = await syncTrip(t);
          // nur übernehmen, wenn sich die Reise inzwischen nicht lokal geändert hat
          const now = useTrips.getState().trips[t.id];
          if (next && now && now.updatedAt === t.updatedAt && now.sync) putTrip(next);
          setStatus(t.id, { state: 'ok', at: Date.now() });
        } catch (e) {
          setStatus(t.id, { state: 'error', at: Date.now(), error: (e as Error).message });
        }
      }
    } finally {
      running.current = false;
    }
  };

  // nach lokalen Änderungen kurz warten, dann abgleichen
  const dirtyKey = Object.values(trips)
    .filter((t) => t.sync && t.updatedAt > t.sync.syncedAt)
    .map((t) => `${t.id}:${t.updatedAt}`)
    .join(',');
  useEffect(() => {
    if (!syncEnabled || !dirtyKey) return;
    const h = setTimeout(runAll, 1500);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirtyKey]);

  useEffect(() => {
    if (!syncEnabled) return;
    runAll();
    const h = setInterval(runAll, INTERVAL);
    const wake = () => runAll();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(h);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Kleine Anzeige im Kopf einer gemeinsamen Reise */
export function SyncBadge({ trip }: { trip: Trip }) {
  const st = useSyncStatus((s) => s.s[trip.id]);
  if (!trip.sync || !syncEnabled) return null;
  const pending = trip.updatedAt > trip.sync.syncedAt;
  const text =
    st?.state === 'error'
      ? '👥 Gemeinsam · gerade nicht abgeglichen'
      : pending
        ? '👥 Gemeinsam · wird abgeglichen …'
        : '👥 Gemeinsam · auf allen Geräten aktuell';
  return (
    <p className="muted small sync-badge" title={st?.error}>
      {text}
    </p>
  );
}

/** Abschnitt in „Teilen“: gemeinsame Planung starten, einladen, beenden */
export function SyncSection({ trip }: { trip: Trip }) {
  const saveTrip = useTrips((s) => s.saveTrip);
  const putTrip = useTrips((s) => s.putTrip);
  if (!syncEnabled) return null;
  if (!trip.sync) {
    return (
      <>
        <h3>Gemeinsam planen</h3>
        <p className="small">
          Alle Geräte, die ihr einladet, haben immer denselben Stand: Wer etwas ändert, sieht es kurz danach auch auf den anderen. Die Reise wird
          dafür verschlüsselt gespeichert, lesen kann sie nur, wer den Einladungslink hat.
        </p>
        <div className="share-actions">
          <button type="button" className="btn small" onClick={() => saveTrip({ ...trip, sync: newSync() })}>
            👥 Gemeinsam planen starten
          </button>
        </div>
      </>
    );
  }
  const url = inviteUrl(trip.sync);
  const qr = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderSVG(url, { ecc: 'L', border: 2, pixelSize: 6 }))}`;
  return (
    <>
      <h3>Gemeinsam planen</h3>
      <div className="share-body">
        <img className="share-qr" src={qr} alt="QR-Code zum Mitplanen" />
        <div>
          <p className="small">
            Zum Mitplanen diesen QR-Code scannen oder den Link schicken. Wer ihn hat, kann die Reise lesen und ändern, also nur an Mitreisende
            geben.
          </p>
          <div className="share-actions">
            <button type="button" className="btn small" onClick={() => navigator.clipboard?.writeText(url).catch(() => undefined)}>
              Einladungslink kopieren
            </button>
            <button type="button" className="link" onClick={() => putTrip({ ...trip, sync: undefined })}>
              Auf diesem Gerät beenden
            </button>
          </div>
        </div>
      </div>
      <input className="share-url" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Einladungslink" />
    </>
  );
}

/** #/gemeinsam/<id>.<schlüssel>: einer gemeinsamen Reise beitreten */
export function JoinView({ code }: { code: string }) {
  const { trips, putTrip } = useTrips();
  const [state, setState] = useState<{ trip?: Trip; error?: string }>({});
  useEffect(() => {
    const inv = parseInvite(code);
    if (!inv) return setState({ error: 'Der Einladungslink ist unvollständig.' });
    if (!syncEnabled) return setState({ error: 'Gemeinsam planen ist in dieser Version nicht eingerichtet.' });
    remoteGet(inv.id)
      .then(async (r) => {
        if (!r) throw new Error('Diese gemeinsame Reise gibt es nicht mehr.');
        const { trip, updatedAt } = await decryptTrip(r.data, inv.key);
        setState({ trip: { ...trip, sync: { id: inv.id, key: inv.key, version: r.version, syncedAt: updatedAt } } });
      })
      .catch((e: unknown) => setState({ error: (e as Error).message }));
  }, [code]);
  if (state.error) return <p className="empty">{state.error}</p>;
  if (!state.trip) return <p className="empty">Lade gemeinsame Reise …</p>;
  const t = state.trip;
  const existing = trips[t.id];
  const join = () => {
    putTrip({ ...t, createdAt: existing?.createdAt ?? t.createdAt });
    go(`/reise/${t.id}`);
  };
  return (
    <section className="card">
      <h2>Mitplanen: {t.name}</h2>
      <p>
        Die Reise wird auf diesem Gerät gespeichert und bleibt mit den anderen Geräten abgeglichen.
        {existing && !existing.sync ? ' Deine bisherige Version dieser Reise wird dabei ersetzt.' : ''}
      </p>
      <div className="share-actions">
        <button type="button" className="btn primary" onClick={join}>
          Mitplanen
        </button>
      </div>
    </section>
  );
}
