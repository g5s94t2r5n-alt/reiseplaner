import { formatRange } from '../lib/dates';
import { useTrips } from '../store';
import { go } from '../nav';

export function TripList() {
  const trips = Object.values(useTrips((s) => s.trips)).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <div className="home">
      <section className="hero">
        <h1>Mit dem Camper durch Norwegen</h1>
        <p>
          Sag mir, wann ihr fahrt, wie lange ihr Zeit habt und was euch gefällt. Ich schlage Orte, Aktivitäten und
          Restaurants vor und plane die Route mit Fähren und Stellplätzen.
        </p>
        <button type="button" className="btn primary big" onClick={() => go('/neu')}>
          Neue Reise planen
        </button>
      </section>
      {trips.length > 0 && (
        <section>
          <h2>Eure Reisen</h2>
          <ul className="trip-list">
            {trips.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => go(`/reise/${t.id}`)}>
                  <strong>{t.name}</strong>
                  <span>
                    {formatRange(t.settings.startDate, t.settings.days)} · {t.settings.days} Tage {t.settings.autoGateway ? (t.settings.home ? ` · ab ${t.settings.home.name}` : '') : ` · ab ${t.settings.start.name}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
