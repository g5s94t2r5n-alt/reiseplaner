import { describe, expect, it } from 'vitest';
import { durationNote, seasonNotes } from './season';

const ids = (start: string, days: number) => seasonNotes(start, days).map((n) => n.id);

describe('Reisezeit-Hinweise', () => {
  it('Sommer: Hauptsaison und Mitternachtssonne, keine Sperren', () => {
    const n = ids('2027-07-01', 14);
    expect(n).toContain('peak');
    expect(n).toContain('midnightSun');
    expect(n).not.toContain('passes');
    expect(n).not.toContain('campsites');
  });
  it('Winter: Pässe, Campingplätze, Winter, Nordlicht, Polarnacht', () => {
    const n = ids('2027-12-20', 10);
    expect(n).toEqual(expect.arrayContaining(['passes', 'campsites', 'winter', 'aurora', 'polarNight']));
  });
  it('Fenster über den Jahreswechsel', () => {
    expect(ids('2027-01-05', 3)).toContain('polarNight');
    expect(ids('2027-01-20', 3)).not.toContain('polarNight');
  });
  it('Hauptsaison erst ab drei Tagen im Fenster', () => {
    expect(ids('2027-06-10', 12)).not.toContain('peak');
    expect(ids('2027-06-10', 13)).toContain('peak');
  });
  it('Dauer', () => {
    expect(durationNote(5)?.id).toBe('short');
    expect(durationNote(14)).toBeNull();
    expect(durationNote(24)?.id).toBe('long');
  });
});
