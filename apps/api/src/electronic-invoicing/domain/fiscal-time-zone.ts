export type FiscalTimeZoneStatus = 'VALID' | 'MISSING' | 'INVALID';

export function isValidFiscalTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value !== value.trim()) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function resolveFiscalTimeZoneStatus(
  value: unknown,
): FiscalTimeZoneStatus {
  if (value === null || value === undefined || value === '') return 'MISSING';
  return isValidFiscalTimeZone(value) ? 'VALID' : 'INVALID';
}

export function calendarDateAtTimeZone(
  instant: Date,
  timeZone: string,
): string | null {
  if (!Number.isFinite(instant.getTime()) || !isValidFiscalTimeZone(timeZone)) {
    return null;
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const valueOf = (partType: string) =>
    parts.find(({ type }) => type === partType)?.value;
  const year = valueOf('year');
  const month = valueOf('month');
  const day = valueOf('day');
  if (!year || !month || !day) return null;
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}
