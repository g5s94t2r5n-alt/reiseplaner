import { TripForm } from './components/TripForm';
import { TripList } from './components/TripList';
import { TripView } from './components/TripView';
import { ImportView } from './components/Extras';
import { defaultSettings, newTrip } from './defaults';
import { go, useRoute } from './nav';
import { useTrips } from './store';
import { useOnline } from './components/hooks';
import { JoinView, SyncRunner } from './components/Sync';

export default function App() {
  const route = useRoute();
  const { trips, saveTrip } = useTrips();
  const hydrated = useTrips.persist.hasHydrated();
  const online = useOnline();

  let content;
  if (route[0] === 'teilen' && route[1]) {
    content = <ImportView data={route[1]} />;
  } else if (route[0] === 'gemeinsam' && route[1]) {
    content = <JoinView code={route[1]} />;
  } else if (route[0] === 'neu') {
    content = (
      <TripForm
        initial={defaultSettings()}
        submitLabel="Reise anlegen"
        onCancel={() => go('/')}
        onSubmit={(settings, name) => {
          const t = newTrip(settings, name);
          saveTrip(t);
          go(`/reise/${t.id}`);
        }}
      />
    );
  } else if (route[0] === 'reise' && route[1]) {
    const trip = trips[route[1]];
    if (!trip) {
      content = hydrated ? <p className="empty">Diese Reise gibt es auf diesem Gerät nicht.</p> : null;
    } else if (route[2] === 'bearbeiten') {
      content = (
        <TripForm
          key={trip.id}
          initial={trip.settings}
          initialName={trip.name}
          submitLabel="Speichern"
          onCancel={() => go(`/reise/${trip.id}`)}
          onSubmit={(settings, name) => {
            saveTrip({ ...trip, settings, name });
            go(`/reise/${trip.id}`);
          }}
        />
      );
    } else {
      content = <TripView trip={trip} />;
    }
  } else {
    content = <TripList />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="brand" onClick={() => go('/')}>
          <span aria-hidden>🚐</span> Norwegen-Camper
        </button>
      </header>
      {!online && <div className="offline-bar">Offline: Du siehst gespeicherte Daten. Neues lädt, sobald wieder Netz da ist.</div>}
      <main>{content}</main>
      <SyncRunner />
    </div>
  );
}
