import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, endDate, formatRange, tripMonths } from './dates';

describe('Datum', () => {
  it('rechnet Tage über Monats- und Jahresgrenzen', () => {
    expect(addDays('2027-06-30', 1)).toBe('2027-07-01');
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(endDate('2027-07-01', 14)).toBe('2027-07-14');
    expect(daysBetween('2027-07-01', '2027-07-14')).toBe(14);
  });
  it('listet berührte Monate', () => {
    expect(tripMonths('2027-06-25', 14)).toEqual([6, 7]);
    expect(tripMonths('2027-12-28', 7)).toEqual([12, 1]);
  });
  it('formatiert Zeiträume', () => {
    expect(formatRange('2027-07-03', 22)).toBe('3. – 24. Juli 2027');
    expect(formatRange('2027-06-28', 15)).toBe('28. Juni – 12. Juli 2027');
  });
});
