import { addDays, parseISO } from './dates';

export type NoteLevel = 'info' | 'tip' | 'warn';

export interface SeasonNote {
  id: string;
  level: NoteLevel;
  icon: string;
  title: string;
  text: string;
}

/** Monat und Tag als Zahl, z. B. 15. Juni = 615 */
function md(iso: string): number {
  const d = parseISO(iso);
  return (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

/** Liegt mindestens ein Reisetag im Fenster [from, to] (MMDD, auch über den Jahreswechsel)? */
function touches(startISO: string, days: number, from: number, to: number): boolean {
  return countIn(startISO, days, from, to) > 0;
}

function countIn(startISO: string, days: number, from: number, to: number): number {
  let n = 0;
  for (let i = 0; i < days; i++) {
    const v = md(addDays(startISO, i));
    const inside = from <= to ? v >= from && v <= to : v >= from || v <= to;
    if (inside) n++;
  }
  return n;
}

/**
 * Allgemeine Hinweise zur Reisezeit in Norwegen mit dem Camper.
 * Die Fenster sind typische Werte; Öffnungsdaten von Pässen schwanken mit dem Schnee.
 */
export function seasonNotes(startISO: string, days: number, opts: { heavy?: boolean } = {}): SeasonNote[] {
  const notes: SeasonNote[] = [];
  const d = Math.max(1, days);

  if (touches(startISO, d, 1101, 515)) {
    notes.push({
      id: 'passes',
      level: 'warn',
      icon: '🚧',
      title: 'Viele Passstraßen gesperrt',
      text:
        'Trollstigen, Sognefjellet, Aurlandsvegen und andere Bergstraßen sind meist von etwa Oktober/November bis Mai/Juni zu. Die Route plant dann über Tunnel und Täler.',
    });
  }
  if (touches(startISO, d, 1001, 430)) {
    notes.push({
      id: 'campsites',
      level: 'warn',
      icon: '⛺',
      title: 'Viele Campingplätze haben zu',
      text: 'Ein Großteil öffnet etwa Mai bis September. Ich bevorzuge dann ganzjährige Plätze und Stellplätze mit Strom.',
    });
  }
  if (touches(startISO, d, 1101, 331)) {
    notes.push({
      id: 'winter',
      level: 'warn',
      icon: '❄️',
      title: 'Winterausrüstung',
      text: opts.heavy
        ? 'Winterreifen und Schneeketten einplanen. Für Fahrzeuge über 3,5 t sind Ketten im Winter Pflicht. Kürzere Fahrtage wegen Dunkelheit und Glätte.'
        : 'Winterreifen und Schneeketten einplanen, Diesel mit Winterqualität tanken. Kürzere Fahrtage wegen Dunkelheit und Glätte.',
    });
  }
  if (countIn(startISO, d, 620, 815) >= 3) {
    notes.push({
      id: 'peak',
      level: 'tip',
      icon: '👥',
      title: 'Hauptsaison',
      text: 'Ende Juni bis Mitte August ist viel los. Fähre früh buchen und an beliebten Orten (Geiranger, Lofoten, Preikestolen) früh am Tag da sein.',
    });
  }
  if (touches(startISO, d, 525, 717)) {
    notes.push({
      id: 'midnightSun',
      level: 'info',
      icon: '🌞',
      title: 'Mitternachtssonne möglich',
      text: 'Nördlich des Polarkreises geht die Sonne um diese Zeit nicht unter, am längsten am Nordkap.',
    });
  }
  if (touches(startISO, d, 901, 410)) {
    notes.push({
      id: 'aurora',
      level: 'info',
      icon: '🌌',
      title: 'Nordlicht-Saison',
      text: 'In klaren, dunklen Nächten vor allem nördlich des Polarkreises sichtbar (Lofoten, Tromsø, Finnmark).',
    });
  }
  if (touches(startISO, d, 1127, 115)) {
    notes.push({
      id: 'polarNight',
      level: 'info',
      icon: '🌑',
      title: 'Polarnacht im Norden',
      text: 'Um Tromsø und weiter nördlich bleibt die Sonne unter dem Horizont. Es gibt nur einige Stunden Dämmerlicht.',
    });
  }
  return notes;
}

/** Hinweise zur Reisedauer */
export function durationNote(days: number): SeasonNote | null {
  if (days < 7) {
    return {
      id: 'short',
      level: 'tip',
      icon: '⏱️',
      title: 'Kurze Reise',
      text: 'Mit weniger als einer Woche plane ich eine kompakte Runde nahe am Start, zum Beispiel Südnorwegen oder ein bis zwei Fjorde.',
    };
  }
  if (days >= 21) {
    return {
      id: 'long',
      level: 'info',
      icon: '🧭',
      title: 'Genug Zeit für den Norden',
      text: 'Ab etwa drei Wochen sind Lofoten oder Nordkap mit dem Camper machbar, ohne jeden Tag lange zu fahren.',
    };
  }
  return null;
}
