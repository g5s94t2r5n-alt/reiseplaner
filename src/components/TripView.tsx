import { SyncBadge } from './Sync';
import { FOOD_STYLES, INTERESTS, unavailableInterests } from '../data/interests';
import { formatRange, tripMonths } from '../lib/dates';
import { durationNote, seasonNotes } from '../lib/season';
import { go } from '../nav';
import { useTrips } from '../store';
import type { Trip } from '../types';
import { NoteCard } from './ui';
import { PlanView } from './PlanView';

const PACE = { relaxed: 'gemütlich', normal: 'normales Tempo', fast: 'viel sehen' };
const SLEEP = { campsite: 'Campingplätze', mixed: 'Camping und Stellplätze gemischt', wild: 'möglichst frei stehen' };
const PRICE = { 1: 'günstig', 2: 'mittel', 3: 'gehoben' };

export function TripView({ trip }: { trip: Trip }) {
  const deleteTrip = useTrips((s) => s.deleteTrip);
  const s = trip.settings;
  const p = s.prefs;
  const off = new Set(unavailableInterests(tripMonths(s.startDate, s.days)).map((i) => i.id));
  const loved = INTERESTS.filter((i) => p.interests[i.id] === 2 && !off.has(i.id));
  const liked = INTERESTS.filter((i) => p.interests[i.id] === 1 && !off.has(i.id));
  const avoided = INTERESTS.filter((i) => p.interests[i.id] === -1);
  const dn = durationNote(s.days);
  const notes = [...(dn ? [dn] : []), ...seasonNotes(s.startDate, s.days, { heavy: s.camper.heavy })];

  return (
    <div className="trip">
      <header className="trip-head">
        <button type="button" className="back" onClick={() => go('/')}>
          ← Reisen
        </button>
        <h1>{trip.name}</h1>
        <p className="trip-sub">
          {formatRange(s.startDate, s.days)} · {s.days} Tage
        </p>
        {s.autoGateway ? (
          s.home && (
            <p className="trip-route">
              <span>{s.home.name}</span>
              <span aria-hidden>→</span>
              <span>Norwegen</span>
              <span aria-hidden>→</span>
              <span>{s.home.name}</span>
            </p>
          )
        ) : (
          <p className="trip-route">
            {s.home && (
              <>
                <span>{s.home.name}</span>
                <span aria-hidden>→</span>
              </>
            )}
            <span>{s.start.name}</span>
            <span aria-hidden>→</span>
            <span>{s.home ? `${(s.end ?? s.start).name} → ${s.home.name}` : s.end ? s.end.name : `zurück nach ${s.start.name}`}</span>
          </p>
        )}
        <SyncBadge trip={trip} />
        <div className="trip-head-actions">
          <button type="button" className="btn" onClick={() => go(`/reise/${trip.id}/bearbeiten`)}>
            Angaben ändern
          </button>
        </div>
      </header>

      <PlanView trip={trip} />

      {notes.length > 0 && (
        <section>
          <h2>Gut zu wissen für eure Reisezeit</h2>
          <div className="notes">
            {notes.map((n) => (
              <NoteCard key={n.id} note={n} />
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h2>Eure Angaben</h2>
        <dl className="summary">
          <dt>Camper</dt>
          <dd>
            {s.camper.lengthM.toLocaleString('de-DE')} m lang, {s.camper.heightM.toLocaleString('de-DE')} m hoch
            {s.camper.heavy ? ', über 3,5 t' : ''}
          </dd>
          <dt>Mitreisende</dt>
          <dd>
            {s.travelers.adults} Erwachsene
            {s.travelers.children > 0 ? `, ${s.travelers.children} Kinder` : ''}
            {s.travelers.dog ? ', Hund' : ''}
          </dd>
          <dt>Unterwegs</dt>
          <dd>
            bis {p.maxDriveHours.toLocaleString('de-DE')} Std. Fahrt am Tag, {PACE[p.pace]}
            {p.restDayEvery ? `, Ruhetag alle ${p.restDayEvery} Tage` : ''}, {SLEEP[p.sleep]}
          </dd>
          {loved.length > 0 && (
            <>
              <dt>Sehr gern</dt>
              <dd>{loved.map((i) => `${i.icon} ${i.label}`).join(' · ')}</dd>
            </>
          )}
          {liked.length > 0 && (
            <>
              <dt>Gern</dt>
              <dd>{liked.map((i) => `${i.icon} ${i.label}`).join(' · ')}</dd>
            </>
          )}
          {avoided.length > 0 && (
            <>
              <dt>Lieber nicht</dt>
              <dd>{avoided.map((i) => i.label).join(' · ')}</dd>
            </>
          )}
          <dt>Essen</dt>
          <dd>
            {FOOD_STYLES.filter((f) => p.food.includes(f.id))
              .map((f) => f.label)
              .join(', ') || 'keine Vorlieben'}
            , {PRICE[p.priceLevel]}
          </dd>
        </dl>
      </section>

      <button
        type="button"
        className="btn danger ghost"
        onClick={() => {
          if (window.confirm(`„${trip.name}“ löschen?`)) {
            deleteTrip(trip.id);
            go('/');
          }
        }}
      >
        Reise löschen
      </button>
    </div>
  );
}
