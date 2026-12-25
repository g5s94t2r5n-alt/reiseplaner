# Norwegen-Camper

Private Web-App zur Planung von Camper-Reisen durch Norwegen.

Du gibst ein, wann ihr fahrt, wie lange ihr Zeit habt, wo ihr ankommt (Fähre ab Kiel, Hirtshals, Strömstad oder über Schweden) und wo die Reise endet, dazu Maße des Campers, Mitreisende, Fahrzeit pro Tag, Tempo und was euch gefällt. Die App

- **wählt Ziele** aus 88 handverlesenen Orten (Fjorde, Gletscher, Panoramastraßen, Lofoten, Städte …), gewichtet nach euren Vorlieben (👎 / – / 👍 / ❤️) und der Reisezeit (gesperrte Pässe, Mitternachtssonne, Nordlicht, Papageientaucher),
- **achtet auf die Mischung**: Klassiker zählen mehr, Wiederholungen weniger, und auf langen Strecken liegt die Nacht möglichst an einem lohnenden Ort,
- **schlägt für jeden Tag Unternehmungen vor**, passend zu Vorlieben, Mitreisenden und Monat,
- **warnt vor langen Sperrungen** auf der Route (`src/data/roadworks.ts`, von Hand gepflegt),
- **plant Route und Nächte** mit Ruhetagen und Übernachtungen unterwegs, wenn eine Etappe länger als die gewünschte Tagesfahrzeit ist,
- **zeigt Karte und Tagesplan** mit echten Fahrzeiten und Fähren (OSRM),
- **schlägt pro Ziel** Aktivitäten, Camper-Hinweise sowie Restaurants, Cafés, Campingplätze und Stellplätze aus OpenStreetMap vor, sortiert nach Essensvorlieben, Preisniveau und Fahrzeuglänge,
- **lernt aus 👍 und 👎**: Ähnliche Orte werden bevorzugt oder seltener vorgeschlagen, 📌 plant einen Ort fest ein,
- **gibt Hinweise zur Reisezeit**: Hauptsaison, Winterausrüstung, geschlossene Campingplätze, Polarnacht,
- **plant die Anreise** ab dem Startort zu Hause mit passender Fähre (schnellster Weg markiert),
- **plant mit echten Fahrzeiten** (OSRM-Matrix), sobald diese geladen sind,
- **schlägt Plätze für Übernachtungen unterwegs** auf langen Etappen vor,
- **zeigt Maut und zu niedrige Durchfahrten** entlang der Route (NVDB),
- **schätzt die Kosten** (Diesel, Übernachtung, Maut, Fähren; Annahmen änderbar),
- **zeigt typisches Wetter** pro Ziel (bzw. die Vorhersage kurz vor der Reise),
- **teilt Reisen** per Link oder QR-Code und öffnet die Route in Google Maps.

Alles ist kostenlos, ohne API-Schlüssel und ohne Konto. Reisen werden lokal im Browser gespeichert (IndexedDB).

## Online-Version

**https://g5s94t2r5n-alt.github.io/reiseplaner/**

Jeder Push auf `main` wird getestet, gebaut und veröffentlicht (`.github/workflows/deploy.yml`).

## Starten

```bash
export PATH="$HOME/.local/node/bin:$PATH"
npm install
npm run dev        # http://localhost:5173
npm test
npm run build
```

## Datenquellen

| Zweck | Dienst |
|---|---|
| Ziele, Aktivitäten, Camper-Hinweise | eigene Liste `src/data/destinations.ts` |
| Restaurants, Stellplätze, Sehenswürdigkeiten | Overpass (OpenStreetMap) |
| Fahrzeiten, Route, Fähren | OSRM-Demo-Server (Fahrzeit für Camper × 1,15, Fähre + 25 Min. Wartezeit) |
| Ortssuche | Photon (komoot) |
| Karte | OpenStreetMap-Kacheln |
| Maut, Höhenbegrenzungen | NVDB (Statens vegvesen), Objekttypen 45 und 591 |
| Wetter | Open-Meteo (Archiv der letzten 3 Jahre, 16-Tage-Vorhersage) |

Ideen für später: Fährabfahrten über Entur.

## Aufbau

```
src/
  data/       Ziele, Interessen, Ankunftshäfen
  planner/    Bewertung (score) und Routenplanung (plan), rein und getestet
  api/        Overpass, OSRM, Cache
  lib/        Datum, Reisezeit-Hinweise, Geo, Ortssuche
  components/ Formular, Plan, Karte
```
