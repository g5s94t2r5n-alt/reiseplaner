import { useMemo, useState } from 'react';
import { rankCampsites, rankEateries, type Campsite, type Eatery } from '../api/places';
import { FOOD_STYLES } from '../data/interests';
import { addDays, formatDay, tripMonths } from '../lib/dates';
import { planTrip, type Leg, type Plan, type PlannedStop } from '../planner/plan';
import { feedbackTags, type Scored } from '../planner/score';
import { activitiesFor } from '../planner/activities';
import { useTrips } from '../store';
import type { Place, Trip } from '../types';
import { useLegChecks, useLegs, useMatrixHours, useNearby } from './hooks';
import { DESTINATIONS } from '../data/destinations';
import { GATEWAYS } from '../data/gateways';
import { roadworksOnRoute } from '../data/roadworks';
import { directionsUrl } from '../lib/gmaps';
import type { LegCheck } from '../planner/roadcheck';
import { CostCard, OfflinePrep, OvernightHints, ShareCard, WeatherLine } from './Extras';
import type { RoutedLeg } from '../api/osrm';
import type { Transit } from '../planner/approach';
import { MapView } from './MapView';

const fmtH = (h: number) => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60 / 5) * 5;
  if (mm === 60) return `${hh + 1} Std.`;
  return hh === 0 ? `${mm} Min.` : mm ? `${hh} Std. ${mm} Min.` : `${hh} Std.`;
};
const fmtKm = (km: number) => `${Math.round(km / 5) * 5} km`;

/** Plant zuerst mit geschätzten Fahrzeiten und, sobald geladen, mit echten (OSRM-Matrix). */
export function usePlan(trip: Trip): { plan: Plan; real: boolean } {
  const s = trip.settings;
  const points = useMemo(
    () => (s.autoGateway ? [...GATEWAYS, ...DESTINATIONS] : [s.start, s.end ?? s.start, ...DESTINATIONS]),
    [s.start, s.end, s.autoGateway],
  );
  const { hours } = useMatrixHours(points);
  const plan = useMemo(
    () => planTrip(s, { feedback: trip.feedback, pinned: trip.pinned, hours: hours ?? undefined }),
    [s, trip.feedback, trip.pinned, hours],
  );
  return { plan, real: !!hours };
}

export function PlanView({ trip }: { trip: Trip }) {
  const { plan, real } = usePlan(trip);
  const [sharing, setSharing] = useState(false);
  const saveTrip = useTrips((s) => s.saveTrip);
  const [tab, setTab] = useState<'route' | 'days'>('route');

  const setFeedback = (sc: Scored, liked: boolean | null) => {
    const rest = trip.feedback.filter((f) => f.id !== sc.dest.id);
    const feedback = liked === null ? rest : [...rest, { id: sc.dest.id, liked, tags: feedbackTags(sc.dest) }];
    const pinned = liked === false ? (trip.pinned ?? []).filter((p) => p !== sc.dest.id) : trip.pinned;
    saveTrip({ ...trip, feedback, pinned });
  };
  const togglePin = (id: string) => {
    const pinned = trip.pinned ?? [];
    saveTrip({ ...trip, pinned: pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id] });
  };
  const disliked = trip.feedback.filter((f) => !f.liked);
  const pairs = useMemo(() => plan.legs.map((l) => [l.from, l.to] as [Place, Place]), [plan]);
  const routed = useLegs(pairs);
  const realH = plan.legs.reduce((h, l, i) => h + (routed[i]?.hours ?? l.hours), 0);
  const realKm = plan.legs.reduce((k, l, i) => k + (routed[i]?.km ?? l.km), 0);
  const ferries = routed.reduce((n, r) => n + (r?.ferries.length ?? 0), 0);
  const checks = useLegChecks(routed, { heavy: trip.settings.camper.heavy, heightM: trip.settings.camper.heightM });
  const allChecked = plan.legs.every((l, i) => checks[i] || l.hours < 0.05);
  const tollFailed = checks.some((c) => c?.failed);
  const tollNok = allChecked && !tollFailed ? checks.reduce((n, c) => n + (c?.tollNok ?? 0), 0) : null;
  const tooLow = checks.flatMap((c) => c?.tooLow ?? []);
  const roadworks = useMemo(() => {
    const line = routed.flatMap((x) => x?.geometry.map(([lat, lon]) => ({ lat, lon })) ?? []);
    return roadworksOnRoute(line, plan.days[plan.norwayFrom - 1]?.date ?? '', plan.days[plan.norwayTo - 1]?.date ?? '');
  }, [routed, plan]);
  const norwayNights = plan.norwayTo - plan.norwayFrom;
  const transitKm = plan.transit ? plan.transit.out.km + plan.transit.back.km : 0;
  const routePoints = [
    ...(trip.settings.home ? [trip.settings.home] : []),
    plan.start,
    ...plan.stops.map((st) => st.dest),
    plan.end ?? plan.start,
    ...(trip.settings.home ? [trip.settings.home] : []),
  ];
  const select = (id: string) => {
    setTab('route');
    setTimeout(() => document.getElementById(`stop-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  return (
    <div className="plan">
      <div className="stats">
        <div>
          <strong>{plan.stops.length}</strong>
          <span>Ziele</span>
        </div>
        <div>
          <strong>{fmtKm(realKm)}</strong>
          <span>Strecke</span>
        </div>
        <div>
          <strong>{Math.round(realH)} Std.</strong>
          <span>Fahrzeit{ferries ? ` · ${ferries} Fähren` : ''}</span>
        </div>
      </div>
      <MapView plan={plan} routed={routed} home={trip.settings.home ?? null} onSelect={select} />
      <div className="plan-tools">
        <span className="muted small">{real ? '✓ Mit echten Fahrzeiten geplant' : 'Plane mit geschätzten Fahrzeiten, echte werden geladen …'}</span>
        <button type="button" className="btn small" onClick={() => setSharing(!sharing)}>
          📱 Teilen & Google Maps
        </button>
      </div>
      {plan.autoReason && (
        <div className="note">
          <span className="note-icon" aria-hidden>
            {plan.start.kind === 'ferry' || plan.end?.kind === 'ferry' ? '⛴️' : '🚐'}
          </span>
          <p>
            {plan.autoReason}{' '}
            <button
              type="button"
              className="link"
              onClick={() => saveTrip({ ...trip, settings: { ...trip.settings, autoGateway: false, start: plan.start, end: plan.end } })}
            >
              So festhalten
            </button>
          </p>
        </div>
      )}
      {sharing && <ShareCard trip={trip} routePoints={routePoints} onClose={() => setSharing(false)} />}
      <OfflinePrep plan={plan} routed={routed} />
      {tooLow.length > 0 && (
        <div className="note note-warn">
          <span className="note-icon" aria-hidden>
            🚧
          </span>
          <p>
            Zu niedrig für euren Camper ({trip.settings.camper.heightM.toLocaleString('de-DE')} m):{' '}
            {tooLow.map((t) => `${t.name} (${t.heightM.toLocaleString('de-DE')} m${t.kind ? `, ${t.kind}` : ''})`).join('; ')}. Bitte Umfahrung prüfen.
          </p>
        </div>
      )}
      {roadworks.map((w) => (
        <div key={w.id} className="note note-warn">
          <span className="note-icon" aria-hidden>
            🚧
          </span>
          <p>
            <strong>{w.title}.</strong> {w.text}{' '}
            <a href={w.url} target="_blank" rel="noreferrer">
              Aktuelle Lage
            </a>
          </p>
        </div>
      ))}
      {plan.warnings.map((w) => (
        <div key={w} className="note note-warn">
          <span className="note-icon" aria-hidden>
            ⚠️
          </span>
          <p>{w}</p>
        </div>
      ))}

      <div className="segmented tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'route'} className={tab === 'route' ? 'on' : ''} onClick={() => setTab('route')}>
          Route & Ziele
        </button>
        <button type="button" role="tab" aria-selected={tab === 'days'} className={tab === 'days' ? 'on' : ''} onClick={() => setTab('days')}>
          Tag für Tag
        </button>
      </div>

      {tab === 'route' ? (
        <ol className="route">
          {plan.transit && <TransitBox t={plan.transit.out} />}
          {plan.legs.map((leg, i) => (
            <li key={`${leg.from.name}-${leg.to.name}-${i}`}>
              <LegRow leg={leg} routed={routed[i]} check={checks[i]} maxH={trip.settings.prefs.maxDriveHours} />
              {leg.transitNights > 0 && (
                <OvernightHints leg={leg} routed={routed[i]} trip={trip} startDay={plan.days.find((d) => d.legIndex === i)?.day ?? 1} />
              )}
              {plan.stops[i] && (
                <StopCard
                  stop={plan.stops[i]}
                  trip={trip}
                  liked={trip.feedback.find((f) => f.id === plan.stops[i].dest.id)?.liked}
                  onFeedback={(v) => setFeedback(plan.stops[i].scored, v)}
                  onPin={() => togglePin(plan.stops[i].dest.id)}
                />
              )}
            </li>
          ))}
          <li className="route-end">
            <span className="route-dot" aria-hidden />
            <strong>{(plan.end ?? plan.start).name}</strong> · {plan.transit ? 'Abschied von Norwegen' : 'Ende der Reise'}
          </li>
          {plan.transit && <TransitBox t={plan.transit.back} />}
        </ol>
      ) : (
        <DayList plan={plan} />
      )}

      <CostCard
        trip={trip}
        input={{ norwayKm: realKm, transitKm, nights: Math.max(0, norwayNights), ferries, tollNok, tollFailed }}
      />

      {plan.alternatives.length > 0 && (
        <section className="alternatives">
          <h2>Passt auch zu euch</h2>
          <p className="lead">Hat nicht mehr in die Zeit gepasst. Mit „Rein damit“ plane ich den Ort fest ein und schiebe dafür andere raus.</p>
          <ul>
            {plan.alternatives.map((a) => (
              <li key={a.dest.id}>
                <div>
                  <strong>{a.dest.name}</strong>
                  <span>
                    {a.dest.region} · {a.matches.slice(0, 3).map((m) => m.icon).join(' ')} {a.dest.summary}
                  </span>
                </div>
                <button type="button" className="btn small" onClick={() => togglePin(a.dest.id)}>
                  Rein damit
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {disliked.length > 0 && (
        <p className="muted small">
          Ausgeblendet: {disliked.map((f) => f.id).length} Orte.{' '}
          <button type="button" className="link" onClick={() => saveTrip({ ...trip, feedback: trip.feedback.filter((f) => f.liked) })}>
            Wieder zeigen
          </button>
        </p>
      )}
    </div>
  );
}

function TransitBox({ t }: { t: Transit }) {
  const g = t.gateway;
  const ferry = g.port ? `${t.direction === 'out' ? g.port.name : g.name} → ${t.direction === 'out' ? g.name : g.port.name}` : null;
  return (
    <li className="transit">
      <strong>{t.direction === 'out' ? '🏠 Anreise' : '🏠 Rückreise'}</strong>
      {t.driveHours > 0 && (
        <div>
          🚐 ca. {fmtH(t.driveHours)} · {fmtKm(t.km)} {t.direction === 'out' ? `bis ${t.via.name}` : `ab ${t.via.name}`} · {t.days.length}{' '}
          {t.days.length === 1 ? 'Tag' : 'Tage'}
        </div>
      )}
      {ferry && (
        <div>
          ⛴️ Fähre {ferry} · ca. {String(g.crossingHours).replace('.', ',')} Std.{g.overnight ? ' über Nacht' : ''}
        </div>
      )}
      <div className="muted small">Fahrpläne und Preise beim Fährbetreiber prüfen und früh buchen.</div>
    </li>
  );
}

function LegRow({ leg, routed: r, check, maxH }: { leg: Leg; routed: RoutedLeg | null | undefined; check: LegCheck | null | undefined; maxH: number }) {
  const hours = r?.hours ?? leg.hours;
  const km = r?.km ?? leg.km;
  if (hours < 0.05) return null;
  const long = hours > maxH * (leg.transitNights + 1) + 0.5;
  return (
    <div className="leg">
      <span className="leg-line" aria-hidden />
      <div>
        <div className="leg-main">
          🚐 {fmtH(hours)} · {fmtKm(km)}
          {!r && <span className="muted"> (geschätzt)</span>}
          {leg.transitNights > 0 && (
            <span className="badge">
              {leg.transitNights} {leg.transitNights === 1 ? 'Nacht' : 'Nächte'} unterwegs
            </span>
          )}
          {long && <span className="badge warn">länger als gewünscht</span>}
        </div>
        {r?.ferries.map((f, i) => (
          <div key={i} className="ferry">
            ⛴️ Fähre {f.name !== 'Fähre' ? f.name : ''} · ca. {f.minutes} Min.
          </div>
        ))}
        {check && check.tolls.length > 0 && (
          <div className="ferry">
            💳 Maut ca. {Math.round(check.tollNok)} NOK ({check.tolls.length} {check.tolls.length === 1 ? 'Station' : 'Stationen'})
          </div>
        )}
        <a className="navi" href={directionsUrl([leg.from, ...leg.passBy, leg.to])} target="_blank" rel="noreferrer">
          Navi
        </a>
        {leg.passBy.length > 0 && (
          <div className="passby">
            Unterwegs: {leg.passBy.map((p) => p.name).join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}

function StopCard({
  stop,
  trip,
  liked,
  onFeedback,
  onPin,
}: {
  stop: PlannedStop;
  trip: Trip;
  liked?: boolean;
  onFeedback: (v: boolean | null) => void;
  onPin: () => void;
}) {
  const [open, setOpen] = useState(false);
  const d = stop.dest;
  const pinned = trip.pinned?.includes(d.id);
  const todo = activitiesFor(d, trip.settings, tripMonths(addDays(trip.settings.startDate, stop.arriveDay - 1), stop.nights));
  return (
    <article className="stop" id={`stop-${d.id}`}>
      <header>
        <span className="route-dot" aria-hidden />
        <div className="stop-title">
          <h3>{d.name}</h3>
          <span className="muted">
            {d.region} · Tag {stop.arriveDay}
            {stop.nights > 1 ? `–${stop.arriveDay + stop.nights - 1}` : ''} · {stop.nights} {stop.nights === 1 ? 'Nacht' : 'Nächte'}
          </span>
        </div>
      </header>
      <p>{d.summary}</p>
      {(stop.scored.matches.length > 0 || stop.scored.badge) && (
        <div className="tags">
          {stop.scored.badge && <span className="tag">{stop.scored.badge === 'Klassiker' ? '⭐' : '💎'} {stop.scored.badge}</span>}
          {stop.scored.matches.slice(0, 4).map((m) => (
            <span key={m.id} className="tag">
              {m.icon} {m.label}
            </span>
          ))}
        </div>
      )}
      <ul className="todo">
        {todo.map((t) => (
          <li key={t.text}>{t.text}</li>
        ))}
      </ul>
      <WeatherLine stop={stop} startDate={trip.settings.startDate} />
      {d.camperNote && <p className="camper-note">🚐 {d.camperNote}</p>}
      <div className="stop-actions">
        <button type="button" className={`btn small ${liked ? 'on' : ''}`} aria-pressed={!!liked} onClick={() => onFeedback(liked ? null : true)} title="Gefällt mir: ähnliche Orte bevorzugen">
          👍
        </button>
        <button type="button" className="btn small" onClick={() => onFeedback(false)} title="Gefällt mir nicht: Ort entfernen, Ähnliches seltener">
          👎
        </button>
        <button type="button" className={`btn small ${pinned ? 'on' : ''}`} aria-pressed={!!pinned} onClick={onPin} title="Fest einplanen">
          📌 {pinned ? 'Fest' : 'Festhalten'}
        </button>
        <button type="button" className="btn small grow" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Weniger' : 'Essen & Schlafen'}
        </button>
      </div>
      {open && <Nearby trip={trip} stop={stop} />}
    </article>
  );
}

function Nearby({ trip, stop }: { trip: Trip; stop: PlannedStop }) {
  const [attempt, setAttempt] = useState(0);
  const q = useNearby(stop.dest, attempt);
  const p = trip.settings.prefs;
  if (q.loading) return <p className="muted small">Lade Restaurants und Stellplätze aus OpenStreetMap …</p>;
  if (q.error)
    return (
      <p className="muted small">
        Gerade nicht erreichbar ({q.error}).{' '}
        <button type="button" className="link" onClick={() => setAttempt(attempt + 1)}>
          Nochmal versuchen
        </button>
      </p>
    );
  if (!q.data) return null;
  const eat = rankEateries(q.data.eat, p.food, p.priceLevel).slice(0, 6);
  const sleep = rankCampsites(q.data.sleep, p.sleep, trip.settings.camper.lengthM).slice(0, 5);
  const sights = q.data.sights.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6);
  return (
    <div className="nearby">
      <h4>Essen</h4>
      {eat.length ? <ul>{eat.map((e) => <EatRow key={e.id} e={e} near={stop.dest.name} />)}</ul> : <p className="muted small">Keine Lokale in der Nähe eingetragen.</p>}
      <h4>Übernachten</h4>
      {sleep.length ? <ul>{sleep.map((c) => <SleepRow key={c.id} c={c} />)}</ul> : <p className="muted small">Keine Plätze in der Nähe eingetragen.</p>}
      {sights.length > 0 && (
        <>
          <h4>In der Nähe</h4>
          <ul>
            {sights.map((s) => (
              <li key={s.id}>
                <a href={s.osmUrl} target="_blank" rel="noreferrer">
                  {s.name}
                </a>{' '}
                <span className="muted">
                  {s.kind} · {s.distanceKm.toFixed(1).replace('.', ',')} km
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {q.data.fallback && (
        <p className="muted small">
          Die ausführlichen OpenStreetMap-Daten sind gerade überlastet, das ist eine kürzere Liste.{' '}
          <button type="button" className="link" onClick={() => setAttempt(attempt + 1)}>
            Ausführlich laden
          </button>
        </p>
      )}
      <p className="muted small">
        Daten: © OpenStreetMap-Mitwirkende{q.data.storedAt ? `, Stand ${formatDay(q.data.storedAt)}` : ''}. Ohne Bewertungen, Öffnungszeiten bitte prüfen.
        {q.data.storedAt && (
          <>
            {' '}
            <button type="button" className="link" onClick={() => setAttempt(attempt + 1)}>
              Aktuell laden
            </button>
          </>
        )}
      </p>
    </div>
  );
}

const KIND_LABEL: Record<Eatery['kind'], string> = { restaurant: 'Restaurant', cafe: 'Café', fast_food: 'Imbiss', bakery: 'Bäckerei' };

function EatRow({ e, near }: { e: Eatery; near: string }) {
  const styles = FOOD_STYLES.filter((f) => e.styles.includes(f.id));
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.name} ${near.split(' (')[0].split(' &')[0]} Norwegen`)}`;
  return (
    <li>
      <strong>{e.name}</strong>{' '}
      <span className="muted">
        {KIND_LABEL[e.kind]}
        {styles.length ? ` · ${styles.map((s) => s.icon).join(' ')}` : ''}
        {e.cuisine.length && !styles.length ? ` · ${e.cuisine.slice(0, 2).join(', ')}` : ''} · {'€'.repeat(e.price)} ·{' '}
        {e.distanceKm.toFixed(1).replace('.', ',')} km
      </span>
      <div className="links">
        {e.website && (
          <a href={e.website} target="_blank" rel="noreferrer">
            Website
          </a>
        )}
        <a href={maps} target="_blank" rel="noreferrer">
          Bewertungen
        </a>
      </div>
    </li>
  );
}

const SLEEP_LABEL: Record<Campsite['kind'], string> = { campsite: 'Campingplatz', motorhome: 'Stellplatz', free: 'Kostenlos' };

function SleepRow({ c }: { c: Campsite }) {
  return (
    <li>
      <strong>{c.name}</strong>{' '}
      <span className="muted">
        {SLEEP_LABEL[c.kind]} · {c.distanceKm.toFixed(1).replace('.', ',')} km
        {c.features.length ? ` · ${c.features.filter((f) => f !== 'Kostenlos').slice(0, 4).join(', ')}` : ''}
      </span>
      <div className="links">
        {c.website && (
          <a href={c.website} target="_blank" rel="noreferrer">
            Website
          </a>
        )}
        <a href={c.osmUrl} target="_blank" rel="noreferrer">
          Karte
        </a>
      </div>
    </li>
  );
}

function DayList({ plan }: { plan: Plan }) {
  return (
    <ol className="days">
      {plan.days.map((d) => {
        return (
          <li key={d.day} className={`day day-${d.kind}`}>
            <div className="day-date">
              <strong>Tag {d.day}</strong>
              <span>{formatDay(d.date)}</span>
            </div>
            <div>
              <div className="day-title">
                {d.kind === 'stay' ? '🏕️ ' : d.kind === 'travel' ? '🏠 ' : '🚐 '}
                {d.title}
                {d.driveHours ? <span className="muted"> · ca. {fmtH(d.driveHours)}</span> : null}
              </div>
              {d.kind === 'stay' && !d.ideas?.length && <div className="muted small">Ruhetag: ausschlafen und genießen</div>}
              {d.passBy && d.passBy.length > 0 && <div className="muted small">Halt: {d.passBy.map((p) => p.name).join(', ')}</div>}
              {d.ideas && d.ideas.length > 0 && (
                <div className="muted small">
                  {d.kind === 'stay' ? 'Ideen' : 'Nach der Ankunft'}: {d.ideas.join(' · ')}
                </div>
              )}
              {d.ferry && (
                <div className="muted small">
                  ⛴️ Fähre {d.ferry.from} → {d.ferry.to}, ca. {String(d.ferry.hours).replace('.', ',')} Std.{d.ferry.overnight ? ', Nacht an Bord' : ''}
                </div>
              )}
              {d.sleepAt === 'Unterwegs' && <div className="muted small">Übernachtung unterwegs</div>}
              {d.sleepAt?.startsWith('bei ') && <div className="muted small">Übernachtung {d.sleepAt} (Fähre am nächsten Morgen)</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
