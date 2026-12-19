import { useMemo, useState } from 'react';
import { FOOD_STYLES, INTEREST_GROUPS, LIKING_LABELS, unavailableInterests } from '../data/interests';
import { GATEWAYS } from '../data/gateways';
import { endDate, formatDay, tomorrowISO, tripMonths } from '../lib/dates';
import { durationNote, seasonNotes } from '../lib/season';
import { gatewayOptions, planTransit } from '../planner/approach';
import type { FoodStyleId, Gateway, Place, InterestId, Liking, Pace, PriceLevel, SleepStyle, TripSettings } from '../types';
import { PlaceSearch } from './PlaceSearch';
import { Field, NoteCard, Segmented, Stepper, Toggle } from './ui';

const STEPS = ['Route', 'Wann', 'Camper', 'Vorlieben'] as const;
const DAY_PRESETS = [7, 10, 14, 21, 28];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function suggestedName(s: TripSettings): string {
  const m = tripMonths(s.startDate, s.days)[0];
  return `Norwegen ${MONTHS[m - 1]} ${s.startDate.slice(0, 4)}`;
}

interface Props {
  initial: TripSettings;
  initialName?: string;
  submitLabel: string;
  onSubmit: (settings: TripSettings, name: string) => void;
  onCancel: () => void;
}

export function TripForm({ initial, initialName, submitLabel, onSubmit, onCancel }: Props) {
  const [s, setS] = useState<TripSettings>(initial);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName ?? '');

  const patch = (p: Partial<TripSettings>) => setS((prev) => ({ ...prev, ...p }));
  const patchPrefs = (p: Partial<TripSettings['prefs']>) => setS((prev) => ({ ...prev, prefs: { ...prev.prefs, ...p } }));

  const last = step === STEPS.length - 1;

  return (
    <div className="wizard">
      <nav className="wizard-steps" aria-label="Schritte">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            className={i === step ? 'on' : i < step ? 'done' : ''}
            onClick={() => setStep(i)}
            aria-current={i === step ? 'step' : undefined}
          >
            <span className="wizard-num">{i + 1}</span>
            {label}
          </button>
        ))}
      </nav>

      <div className="wizard-body">
        {step === 0 && <RouteStep s={s} patch={patch} />}
        {step === 1 && <WhenStep s={s} patch={patch} />}
        {step === 2 && <CamperStep s={s} patch={patch} patchPrefs={patchPrefs} />}
        {step === 3 && <PrefsStep s={s} patchPrefs={patchPrefs} name={name} setName={setName} />}
      </div>

      <div className="wizard-actions">
        {step === 0 ? (
          <button type="button" className="btn ghost" onClick={onCancel}>
            Abbrechen
          </button>
        ) : (
          <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}>
            Zurück
          </button>
        )}
        {last ? (
          <button type="button" className="btn primary" onClick={() => onSubmit(s, name.trim() || suggestedName(s))}>
            {submitLabel}
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={() => setStep(step + 1)}>
            Weiter
          </button>
        )}
      </div>
    </div>
  );
}

type StepProps = { s: TripSettings; patch: (p: Partial<TripSettings>) => void };

function WhenStep({ s, patch }: StepProps) {
  const transit = useMemo(() => {
    if (!s.home) return null;
    const maxT = s.transitMaxHours ?? 8;
    const start = s.autoGateway ? (gatewayOptions(s.home, maxT)[0]?.gateway ?? s.start) : s.start;
    const end = s.autoGateway ? start : (s.end ?? s.start);
    return { out: planTransit(s.home, start, maxT, 'out').days.length, back: planTransit(s.home, end, maxT, 'back').days.length };
  }, [s.home, s.start, s.end, s.transitMaxHours, s.autoGateway]);
  const norwayDays = transit ? s.days - transit.out - transit.back : s.days;
  const notes = useMemo(() => {
    const d = durationNote(s.days);
    return [...(d ? [d] : []), ...seasonNotes(s.startDate, s.days, { heavy: s.camper.heavy })];
  }, [s.startDate, s.days, s.camper.heavy]);

  return (
    <section>
      <h2>Wann geht es los, und wie lange habt ihr Zeit?</h2>
      <Field label={s.home ? `Abfahrt in ${s.home.name}` : 'Erster Tag in Norwegen'}>
        <input
          type="date"
          value={s.startDate}
          min={tomorrowISO()}
          onChange={(e) => e.target.value && patch({ startDate: e.target.value })}
        />
      </Field>
      <Field
        label={transit ? 'Reisedauer insgesamt, mit An- und Rückreise' : 'Reisedauer in Norwegen'}
        hint={
          transit
            ? `${formatDay(s.startDate)} bis ${formatDay(endDate(s.startDate, s.days))} · Anreise ${transit.out} ${transit.out === 1 ? 'Tag' : 'Tage'}, Rückreise ${transit.back} ${transit.back === 1 ? 'Tag' : 'Tage'}, in Norwegen ${s.autoGateway ? 'etwa ' : ''}${Math.max(0, norwayDays)} Tage`
            : `${formatDay(s.startDate)} bis ${formatDay(endDate(s.startDate, s.days))}`
        }
      >
        <div className="chips">
          {DAY_PRESETS.map((d) => (
            <button key={d} type="button" className={`chip ${s.days === d ? 'on' : ''}`} onClick={() => patch({ days: d })}>
              {d % 7 === 0 ? `${d / 7} ${d === 7 ? 'Woche' : 'Wochen'}` : `${d} Tage`}
            </button>
          ))}
        </div>
        <Stepper value={s.days} min={3} max={60} unit="Tage" onChange={(days) => patch({ days })} />
      </Field>
      {notes.length > 0 && (
        <div className="notes">
          {notes.map((n) => (
            <NoteCard key={n.id} note={n} />
          ))}
        </div>
      )}
    </section>
  );
}

function GatewayPicker({
  value,
  onChange,
  allowRound,
  home,
  maxT,
}: {
  value: Gateway | null;
  onChange: (g: Gateway | null) => void;
  allowRound?: boolean;
  home?: Place | null;
  maxT: number;
}) {
  const isEnd = !!allowRound;
  const options = home ? gatewayOptions(home, maxT) : [];
  const fastest = options[0]?.gateway.id;
  const info = (g: Gateway) => options.find((o) => o.gateway.id === g.id);
  const custom = value && value.kind === 'custom' ? value : null;
  return (
    <div className="gateway-grid">
      {allowRound && (
        <button type="button" className={`gateway ${value === null ? 'on' : ''}`} onClick={() => onChange(null)}>
          <strong>Gleicher Weg</strong>
          <span>zurück wie hin</span>
        </button>
      )}
      {GATEWAYS.map((g) => (
        <button key={g.id} type="button" className={`gateway ${value?.id === g.id ? 'on' : ''}`} onClick={() => onChange(g)}>
          <strong>{g.name}</strong>
          <span>
            {g.kind === 'ferry' ? '⛴️ ' : '🚐 '}
            {isEnd ? (g.back ?? g.via) : g.via}
          </span>
          {info(g) && (
            <span className="gateway-time">
              {Math.round(info(g)!.driveHours)} Std. Fahrt
              {g.crossingHours ? ` + ${String(g.crossingHours).replace('.', ',')} Std. Fähre${g.overnight ? ' (Nacht)' : ''}` : ''}
            </span>
          )}
          {!isEnd && g.id === fastest && <span className="badge">Schnellste Anreise</span>}
        </button>
      ))}
      {custom && (
        <button type="button" className="gateway on">
          <strong>{custom.name}</strong>
          <span>📍 {custom.label || 'Eigener Ort'}</span>
        </button>
      )}
      <div className="gateway-search">
        <PlaceSearch onPick={onChange} placeholder="Anderer Ort …" />
      </div>
    </div>
  );
}

function RouteStep({ s, patch }: StepProps) {
  const maxT = s.transitMaxHours ?? 8;
  return (
    <section>
      <h2>Wo startet ihr, und wie kommt ihr nach Norwegen?</h2>
      <Field label="Startort zu Hause" hint="Dann plane ich An- und Rückreise mit, inklusive Fähre.">
        {s.home ? (
          <div className="home-picked">
            <span>
              🏠 <strong>{s.home.name}</strong> {s.home.label && <span className="muted">{s.home.label}</span>}
            </span>
            <button type="button" className="link" onClick={() => patch({ home: null })}>
              Ändern
            </button>
          </div>
        ) : (
          <PlaceSearch scope="europe" placeholder="z. B. München oder Postleitzahl …" onPick={(g) => patch({ home: { name: g.name, label: g.label, lat: g.lat, lon: g.lon } })} />
        )}
      </Field>
      {s.home && (
        <Field label="Höchstens fahren pro Tag auf der Anreise" hint="Auf Autobahnen schafft man mehr als in Norwegen.">
          <Stepper value={maxT} min={3} max={12} step={0.5} unit="Std." format={(v) => v.toLocaleString('de-DE')} onChange={(transitMaxHours) => patch({ transitMaxHours })} />
        </Field>
      )}
      <Field
        label={s.home ? 'Weg nach Norwegen und zurück' : 'Ankunft in Norwegen'}
        hint={
          s.autoGateway
            ? s.home
              ? 'Ich suche Fähre oder Grenzübergang hin und zurück so aus, dass es zu euren Zielen passt.'
              : 'Ich suche Ankunft und Abreise so aus, dass es zu euren Zielen passt.'
            : undefined
        }
      >
        <Segmented
          value={s.autoGateway ? 'auto' : 'manual'}
          options={[
            { value: 'auto', label: 'Automatisch' },
            { value: 'manual', label: 'Selbst wählen' },
          ]}
          onChange={(v) => patch({ autoGateway: v === 'auto' })}
        />
      </Field>
      {!s.autoGateway && (
        <>
          <Field label={s.home ? 'Hinweg' : 'Ankunft'}>
            <GatewayPicker value={s.start} home={s.home} maxT={maxT} onChange={(g) => g && patch({ start: g })} />
          </Field>
          <Field label="Rückweg" hint="Zum Beispiel über Oslo hin und von Bergen zurück.">
            <GatewayPicker value={s.end} home={s.home} maxT={maxT} onChange={(end) => patch({ end: end && end.id === s.start.id ? null : end })} allowRound />
          </Field>
        </>
      )}
    </section>
  );
}

function CamperStep({ s, patch, patchPrefs }: StepProps & { patchPrefs: (p: Partial<TripSettings['prefs']>) => void }) {
  const c = s.camper;
  const t = s.travelers;
  const p = s.prefs;
  return (
    <section>
      <h2>Euer Camper und wie ihr reist</h2>
      <div className="grid2">
        <Field label="Länge" hint="Wichtig für enge Straßen und Fährpreise">
          <Stepper value={c.lengthM} min={4} max={12} step={0.5} unit="m" format={(v) => v.toLocaleString('de-DE')} onChange={(lengthM) => patch({ camper: { ...c, lengthM } })} />
        </Field>
        <Field label="Höhe">
          <Stepper value={c.heightM} min={2} max={4} step={0.1} unit="m" format={(v) => v.toLocaleString('de-DE', { minimumFractionDigits: 1 })} onChange={(heightM) => patch({ camper: { ...c, heightM } })} />
        </Field>
      </div>
      <Toggle checked={c.heavy} onChange={(heavy) => patch({ camper: { ...c, heavy } })} label="Schwerer als 3,5 t" />

      <div className="grid2">
        <Field label="Erwachsene">
          <Stepper value={t.adults} min={1} max={8} onChange={(adults) => patch({ travelers: { ...t, adults } })} />
        </Field>
        <Field label="Kinder">
          <Stepper value={t.children} min={0} max={8} onChange={(children) => patch({ travelers: { ...t, children } })} />
        </Field>
      </div>
      <Toggle checked={t.dog} onChange={(dog) => patch({ travelers: { ...t, dog } })} label="Hund dabei" />

      <Field label="Höchstens fahren pro Tag" hint="Fähren zählen mit. In Norwegen schafft man im Schnitt nur 50–60 km pro Stunde.">
        <Stepper value={p.maxDriveHours} min={1} max={8} step={0.5} unit="Std." format={(v) => v.toLocaleString('de-DE')} onChange={(maxDriveHours) => patchPrefs({ maxDriveHours })} />
      </Field>
      <Field label="Tempo">
        <Segmented<Pace>
          value={p.pace}
          onChange={(pace) => patchPrefs({ pace })}
          options={[
            { value: 'relaxed', label: 'Gemütlich', title: 'Länger an einem Ort bleiben' },
            { value: 'normal', label: 'Normal' },
            { value: 'fast', label: 'Viel sehen', title: 'Öfter weiterfahren' },
          ]}
        />
      </Field>
      <Field label="Ruhetag ohne Fahren">
        <Segmented<number>
          value={p.restDayEvery}
          onChange={(restDayEvery) => patchPrefs({ restDayEvery })}
          options={[
            { value: 0, label: 'Keiner' },
            { value: 5, label: 'Alle 5 Tage' },
            { value: 4, label: 'Alle 4' },
            { value: 3, label: 'Alle 3' },
          ]}
        />
      </Field>
      <Field label="Übernachten">
        <Segmented<SleepStyle>
          value={p.sleep}
          onChange={(sleep) => patchPrefs({ sleep })}
          options={[
            { value: 'campsite', label: 'Campingplätze' },
            { value: 'mixed', label: 'Gemischt' },
            { value: 'wild', label: 'Möglichst frei' },
          ]}
        />
      </Field>
    </section>
  );
}

function PrefsStep({
  s,
  patchPrefs,
  name,
  setName,
}: {
  s: TripSettings;
  patchPrefs: (p: Partial<TripSettings['prefs']>) => void;
  name: string;
  setName: (n: string) => void;
}) {
  const p = s.prefs;
  const offSeason = new Set(unavailableInterests(tripMonths(s.startDate, s.days)).map((i) => i.id));
  const setLiking = (id: InterestId, v: Liking) => patchPrefs({ interests: { ...p.interests, [id]: v } });
  const toggleFood = (id: FoodStyleId) =>
    patchPrefs({ food: p.food.includes(id) ? p.food.filter((f) => f !== id) : [...p.food, id] });

  return (
    <section>
      <h2>Was gefällt euch?</h2>
      <p className="lead">Je genauer, desto besser passen die Vorschläge. Später könnt ihr einzelne Vorschläge mit 👍 oder 👎 bewerten.</p>
      {INTEREST_GROUPS.map((g) => (
        <div key={g.title} className="interest-group">
          <h3>{g.title}</h3>
          {g.items.map((i) => {
            const v = (p.interests[i.id] ?? 0) as Liking;
            const off = offSeason.has(i.id);
            return (
              <div key={i.id} className={`interest ${off ? 'off' : ''} ${v > 0 ? 'liked' : v < 0 ? 'disliked' : ''}`}>
                <div className="interest-text">
                  <span className="interest-icon" aria-hidden>
                    {i.icon}
                  </span>
                  <div>
                    <strong>{i.label}</strong>
                    <span>{off ? 'Nicht in eurem Reisezeitraum' : i.hint}</span>
                  </div>
                </div>
                <Segmented<Liking>
                  className="liking"
                  label={i.label}
                  value={v}
                  onChange={(nv) => setLiking(i.id, nv)}
                  options={([-1, 0, 1, 2] as Liking[]).map((l) => ({
                    value: l,
                    title: LIKING_LABELS[l],
                    label: l === -1 ? '👎' : l === 0 ? '–' : l === 1 ? '👍' : '❤️',
                  }))}
                />
              </div>
            );
          })}
        </div>
      ))}

      <div className="interest-group">
        <h3>Essen gehen</h3>
        <div className="chips">
          {FOOD_STYLES.map((f) => (
            <button key={f.id} type="button" className={`chip ${p.food.includes(f.id) ? 'on' : ''}`} onClick={() => toggleFood(f.id)}>
              {f.icon} {f.label}
            </button>
          ))}
        </div>
        <Field label="Preisniveau" hint="Essen gehen ist in Norwegen teuer: ein Hauptgericht kostet oft 25–40 €.">
          <Segmented<PriceLevel>
            value={p.priceLevel}
            onChange={(priceLevel) => patchPrefs({ priceLevel })}
            options={[
              { value: 1, label: 'Günstig' },
              { value: 2, label: 'Mittel' },
              { value: 3, label: 'Gehoben' },
            ]}
          />
        </Field>
      </div>

      <Field label="Name der Reise">
        <input type="text" value={name} placeholder={suggestedName(s)} onChange={(e) => setName(e.target.value)} />
      </Field>
    </section>
  );
}
