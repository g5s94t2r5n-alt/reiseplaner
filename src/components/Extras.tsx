import { useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { nearbyPlaces, rankCampsites } from '../api/places';
import { reverseName } from '../lib/geocode';
import { addDays } from '../lib/dates';
import { lerp, pointAlong } from '../lib/geo';
import { directionsChunks } from '../lib/gmaps';
import { decodeTrip, shareUrl } from '../lib/share';
import { costLines, costTotal, defaultCosts, type CostInput } from '../planner/costs';
import type { Leg, Plan, PlannedStop } from '../planner/plan';
import type { RoutedLeg } from '../api/osrm';
import { go } from '../nav';
import { useTrips } from '../store';
import type { CostSettings, GeoPoint, Trip } from '../types';
import { useNearby, usePlaceName, useWeather } from './hooks';
import { SyncSection } from './Sync';

/* ---------- Übernachtung auf langen Etappen ---------- */

/** Wo ungefähr unterwegs übernachtet wird: gleichmäßig verteilt entlang der Strecke. */
export function overnightPoints(leg: Leg, routed: RoutedLeg | null | undefined): GeoPoint[] {
  const n = leg.transitNights;
  const line = routed?.geometry.map(([lat, lon]) => ({ lat, lon }));
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return line ? pointAlong(line, t) : lerp(leg.from, leg.to, t);
  });
}

export function OvernightHints({ leg, routed, trip, startDay }: { leg: Leg; routed: RoutedLeg | null | undefined; trip: Trip; startDay: number }) {
  return (
    <div className="overnights">
      {overnightPoints(leg, routed).map((p, i) => (
        <OvernightHint key={i} p={p} trip={trip} night={startDay + i} />
      ))}
    </div>
  );
}

function OvernightHint({ p, trip, night }: { p: GeoPoint; trip: Trip; night: number }) {
  const name = usePlaceName(p);
  const [open, setOpen] = useState(false);
  return (
    <div className="overnight">
      <div>
        🌙 Nacht {night}: unterwegs{name ? ` bei ${name}` : ''}{' '}
        <button type="button" className="link" onClick={() => setOpen(!open)}>
          {open ? 'ausblenden' : 'Plätze zeigen'}
        </button>
      </div>
      {open && <SleepNear p={p} trip={trip} />}
    </div>
  );
}

function SleepNear({ p, trip }: { p: GeoPoint; trip: Trip }) {
  const q = useNearby(p);
  if (q.loading) return <p className="muted small">Suche Plätze …</p>;
  if (q.error || !q.data) return <p className="muted small">Gerade nicht erreichbar.</p>;
  const list = rankCampsites(q.data.sleep, trip.settings.prefs.sleep, trip.settings.camper.lengthM).slice(0, 4);
  if (!list.length) return <p className="muted small">Keine Plätze in der Nähe eingetragen. Etwas früher oder später halten.</p>;
  return (
    <ul className="mini">
      {list.map((c) => (
        <li key={c.id}>
          <a href={c.osmUrl} target="_blank" rel="noreferrer">
            {c.name}
          </a>{' '}
          <span className="muted">
            {c.kind === 'free' ? 'kostenlos' : c.kind === 'motorhome' ? 'Stellplatz' : 'Campingplatz'} · {c.distanceKm.toFixed(0)} km
            {c.features.length ? ` · ${c.features.filter((f) => f !== 'Kostenlos').slice(0, 3).join(', ')}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Wetter ---------- */

export function WeatherLine({ stop, startDate }: { stop: PlannedStop; startDate: string }) {
  const dates = Array.from({ length: Math.max(1, stop.nights) }, (_, i) => addDays(startDate, stop.arriveDay - 1 + i));
  const q = useWeather(stop.dest, dates);
  if (!q.data) return null;
  const w = q.data;
  const rain = Math.round(w.rainShare * 10);
  return (
    <p className="weather">
      {w.rainShare > 0.5 ? '🌧️' : w.rainShare > 0.3 ? '⛅' : '☀️'} {w.forecast ? 'Vorhersage' : 'Typisch'}: {Math.round(w.tmin)}–{Math.round(w.tmax)} °C, an{' '}
      {rain} von 10 Tagen Regen
      {!w.forecast && <span className="muted"> (letzte 3 Jahre)</span>}
    </p>
  );
}

/* ---------- Kosten ---------- */

export function CostCard({ trip, input }: { trip: Trip; input: CostInput }) {
  const saveTrip = useTrips((s) => s.saveTrip);
  const c: CostSettings = { ...defaultCosts(trip.settings.prefs.sleep), ...trip.costs };
  const lines = costLines(c, input);
  const set = (p: Partial<CostSettings>) => saveTrip({ ...trip, costs: { ...trip.costs, ...p } });
  const numIn = (key: keyof CostSettings, label: string, step: number, unit: string) => (
    <label className="cost-in">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={0}
        value={c[key] ?? ''}
        placeholder="–"
        onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) })}
      />
      <span className="muted">{unit}</span>
    </label>
  );
  return (
    <section className="card costs">
      <h2>Kosten grob</h2>
      <p className="big-number">ca. {costTotal(lines).toLocaleString('de-DE')} €</p>
      <ul className="cost-lines">
        {lines.map((l) => (
          <li key={l.id}>
            <span>{l.label}</span>
            <span className="muted small">{l.detail}</span>
            <strong>{l.eur == null ? '–' : `${l.eur.toLocaleString('de-DE')} €`}</strong>
          </li>
        ))}
      </ul>
      <details>
        <summary>Annahmen ändern</summary>
        <div className="cost-grid">
          {numIn('fuelPrice', 'Diesel', 0.05, '€/l')}
          {numIn('consumption', 'Verbrauch', 0.5, 'l/100 km')}
          {numIn('perNight', 'Pro Nacht', 1, '€')}
          {numIn('perFerry', 'Pro Fähre in Norwegen', 1, '€')}
          {numIn('mainFerry', 'Fähre hin und zurück', 10, '€')}
          {numIn('nokPerEur', 'Kurs', 0.1, 'NOK pro €')}
        </div>
      </details>
      <p className="muted small">
        Maut aus der norwegischen Straßendatenbank (NVDB), Fähren und Diesel geschätzt. Preise der Fähren nach Norwegen findest du
        bei <a href="https://www.colorline.de" target="_blank" rel="noreferrer">Color Line</a> und{' '}
        <a href="https://www.fjordline.com/de" target="_blank" rel="noreferrer">Fjord Line</a>.
      </p>
    </section>
  );
}

/* ---------- Teilen und Export ---------- */

export function ShareCard({ trip, routePoints, onClose }: { trip: Trip; routePoints: GeoPoint[]; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify([trip.name, trip.settings, trip.pinned, trip.feedback, trip.costs]);
  useEffect(() => {
    let alive = true;
    shareUrl(trip).then(
      (u) => alive && setUrl(u),
      (e: unknown) => alive && setError((e as Error).message),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const qr = url ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderSVG(url, { ecc: 'L', border: 2, pixelSize: 6 }))}` : null;
  const maps = directionsChunks(routePoints);

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Kopieren nicht möglich. Bitte den Link unten markieren und kopieren.');
    }
  };
  const share = async () => {
    if (url && navigator.share) await navigator.share({ title: trip.name, url }).catch(() => undefined);
  };

  return (
    <section className="card share">
      <div className="share-head">
        <h2>Teilen und mitnehmen</h2>
        <button type="button" className="link" onClick={onClose}>
          Schließen
        </button>
      </div>
      <div className="share-body">
        {qr ? <img className="share-qr" src={qr} alt="QR-Code mit dem Link zu dieser Reise" /> : <div className="share-qr" />}
        <div>
          <p className="small">Mit der Handy-Kamera scannen oder den Link schicken. Die Reise wird auf dem anderen Gerät gespeichert.</p>
          <div className="share-actions">
            <button type="button" className="btn small" onClick={copy} disabled={!url}>
              {copied ? 'Kopiert ✓' : 'Link kopieren'}
            </button>
            {'share' in navigator && (
              <button type="button" className="btn small" onClick={share} disabled={!url}>
                Teilen …
              </button>
            )}
          </div>
          {error && <p className="small error">{error}</p>}
        </div>
      </div>
      {url && <input className="share-url" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link zur Reise" />}
      <SyncSection trip={trip} />
      <h3>Route in Google Maps</h3>
      <div className="share-actions">
        {maps.map((m, i) => (
          <a key={m} className="btn small" href={m} target="_blank" rel="noreferrer">
            {maps.length > 1 ? `Teil ${i + 1}` : 'Ganze Route öffnen'}
          </a>
        ))}
      </div>
      <p className="muted small">Google Maps nimmt höchstens 10 Ziele pro Route, daher in Teilen. Einzelne Fahrtage öffnest du über „Navi“ bei jeder Etappe.</p>
    </section>
  );
}

export function ImportView({ data }: { data: string }) {
  const { trips, saveTrip } = useTrips();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    decodeTrip(data).then(setTrip, (e: unknown) => setError((e as Error).message));
  }, [data]);
  if (error) return <p className="empty">{error}</p>;
  if (!trip) return <p className="empty">Lade Reise …</p>;
  const exists = !!trips[trip.id];
  const save = (copy: boolean) => {
    const t = copy ? { ...trip, id: crypto.randomUUID(), name: `${trip.name} (Kopie)` } : trip;
    saveTrip(t);
    go(`/reise/${t.id}`);
  };
  return (
    <section className="card">
      <h2>Geteilte Reise: {trip.name}</h2>
      <p>Speichern, um sie auf diesem Gerät zu öffnen. Route und Vorschläge werden hier neu berechnet.</p>
      <div className="share-actions">
        <button type="button" className="btn primary" onClick={() => save(false)}>
          {exists ? 'Vorhandene ersetzen' : 'Speichern'}
        </button>
        {exists && (
          <button type="button" className="btn" onClick={() => save(true)}>
            Als Kopie speichern
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- Für unterwegs speichern ---------- */

/**
 * Lädt alles, was der Plan unterwegs braucht, vorab in den Gerätespeicher:
 * Essen & Schlafen an jedem Ziel, Plätze für Nächte unterwegs und Ortsnamen.
 * Routen, Maut und Wetter liegen schon im Speicher, sobald der Plan einmal angezeigt wurde.
 */
export function OfflinePrep({ plan, routed }: { plan: Plan; routed: (RoutedLeg | null)[] }) {
  const [state, setState] = useState<{ done: number; total: number; failed: number } | null>(null);
  const run = async () => {
    const jobs: (() => Promise<unknown>)[] = [
      ...plan.stops.map((st) => () => nearbyPlaces(st.dest)),
      ...plan.legs.flatMap((l, i) => overnightPoints(l, routed[i]).flatMap((p) => [() => nearbyPlaces(p), () => reverseName(p)])),
    ];
    let done = 0;
    let failed = 0;
    setState({ done, total: jobs.length, failed });
    for (const job of jobs) {
      try {
        await job();
      } catch {
        failed++;
      }
      done++;
      setState({ done, total: jobs.length, failed });
    }
  };
  const busy = state && state.done < state.total;
  return (
    <div className="card offline-prep">
      <button type="button" className="btn small" onClick={run} disabled={!!busy}>
        📥 Für unterwegs speichern
      </button>
      <span className="muted small">
        {!state
          ? 'Lädt Restaurants und Stellplätze für alle Ziele, damit der Plan auch ohne Netz funktioniert.'
          : busy
            ? `Speichere … ${state.done} von ${state.total}`
            : state.failed
              ? `Gespeichert, ${state.failed} von ${state.total} gerade nicht erreichbar. Später nochmal tippen.`
              : 'Alles gespeichert. Die Karte zeigt offline die Bereiche, die du dir vorher einmal angesehen hast.'}
      </span>
    </div>
  );
}
