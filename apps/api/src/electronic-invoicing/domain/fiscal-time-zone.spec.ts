import {
  calendarDateAtTimeZone,
  isValidFiscalTimeZone,
  resolveFiscalTimeZoneStatus,
} from './fiscal-time-zone';

describe('fiscal time zone', () => {
  it('validates explicit IANA identifiers without consulting the host default', () => {
    expect(isValidFiscalTimeZone('America/Bogota')).toBe(true);
    expect(isValidFiscalTimeZone('UTC')).toBe(true);
    expect(isValidFiscalTimeZone('')).toBe(false);
    expect(isValidFiscalTimeZone('Bogota')).toBe(false);
    expect(isValidFiscalTimeZone('America/Unknown')).toBe(false);
    expect(resolveFiscalTimeZoneStatus(null)).toBe('MISSING');
    expect(resolveFiscalTimeZoneStatus('America/Unknown')).toBe('INVALID');
  });

  it('derives local calendar dates across UTC midnight, month end, and year end', () => {
    expect(
      calendarDateAtTimeZone(
        new Date('2024-05-01T02:30:00.000Z'),
        'America/Bogota',
      ),
    ).toBe('2024-04-30');
    expect(
      calendarDateAtTimeZone(
        new Date('2026-03-01T04:59:59.000Z'),
        'America/Bogota',
      ),
    ).toBe('2026-02-28');
    expect(
      calendarDateAtTimeZone(
        new Date('2026-01-01T04:30:00.000Z'),
        'America/Bogota',
      ),
    ).toBe('2025-12-31');
  });

  it('returns no calendar date for invalid instants or time zones', () => {
    expect(calendarDateAtTimeZone(new Date(Number.NaN), 'America/Bogota')).toBe(
      null,
    );
    expect(
      calendarDateAtTimeZone(new Date('2026-01-01T00:00:00Z'), 'Bad/Zone'),
    ).toBeNull();
  });
});
