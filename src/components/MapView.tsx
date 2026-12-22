import { useEffect } from 'react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { RoutedLeg } from '../api/osrm';
import type { Plan } from '../planner/plan';
import type { Transit } from '../planner/approach';
import type { Place } from '../types';

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join(';');
  useEffect(() => {
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/** Übersichtskarte: Route (echt, sobald geladen, sonst Luftlinie) und Ziele. */
export function MapView({
  plan,
  routed,
  home,
  onSelect,
}: {
  plan: Plan;
  routed: (RoutedLeg | null)[];
  home: Place | null;
  onSelect?: (id: string) => void;
}) {
  const pts: [number, number][] = [
    [plan.legs[0]?.from.lat ?? 60, plan.legs[0]?.from.lon ?? 10],
    ...plan.legs.map((l) => [l.to.lat, l.to.lon] as [number, number]),
  ];
  return (
    <div className="map">
      <MapContainer center={pts[0]} zoom={5} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" crossOrigin="" />
        {plan.legs.map((l, i) => {
          const r = routed[i];
          const line: [number, number][] = r ? r.geometry : [[l.from.lat, l.from.lon], [l.to.lat, l.to.lon]];
          return <Polyline key={i} positions={line} pathOptions={{ color: '#1d4e63', weight: 4, opacity: 0.85, dashArray: r ? undefined : '6 8' }} />;
        })}
        {routed.flatMap((r, i) =>
          (r?.ferries ?? []).map((f, j) => (
            <CircleMarker key={`f${i}-${j}`} center={f.at} radius={5} pathOptions={{ color: '#fff', fillColor: '#5b6b74', fillOpacity: 1, weight: 2 }}>
              <Tooltip>⛴️ {f.name}</Tooltip>
            </CircleMarker>
          )),
        )}
        {plan.stops.map((s, i) => (
          <CircleMarker
            key={s.dest.id}
            center={[s.dest.lat, s.dest.lon]}
            radius={9}
            pathOptions={{ color: '#fff', fillColor: '#d9733b', fillOpacity: 1, weight: 2 }}
            eventHandlers={{ click: () => onSelect?.(s.dest.id) }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              {i + 1}. {s.dest.name} · {s.nights} {s.nights === 1 ? 'Nacht' : 'Nächte'}
            </Tooltip>
          </CircleMarker>
        ))}
        <CircleMarker center={pts[0]} radius={7} pathOptions={{ color: '#fff', fillColor: '#2f6b55', fillOpacity: 1, weight: 2 }}>
          <Tooltip>Start: {plan.legs[0]?.from.name}</Tooltip>
        </CircleMarker>
        {home && plan.transit && (
          <>
            {[plan.transit.out, plan.transit.back].map((t, i) => (
              <TransitLines key={i} t={t} home={home} />
            ))}
            <CircleMarker center={[home.lat, home.lon]} radius={7} pathOptions={{ color: '#fff', fillColor: '#18252e', fillOpacity: 1, weight: 2 }}>
              <Tooltip>Zu Hause: {home.name}</Tooltip>
            </CircleMarker>
          </>
        )}
        <Fit points={pts} />
      </MapContainer>
    </div>
  );
}

function TransitLines({ t, home }: { t: Transit; home: Place }) {
  const g = t.gateway;
  return (
    <>
      <Polyline positions={[[home.lat, home.lon], [t.via.lat, t.via.lon]]} pathOptions={{ color: '#5b6b74', weight: 3, dashArray: '4 8' }} />
      {g.port && <Polyline positions={[[g.port.lat, g.port.lon], [g.lat, g.lon]]} pathOptions={{ color: '#5fa6c4', weight: 3, dashArray: '2 6' }} />}
    </>
  );
}
