const BILLING_TIME_ZONE = 'America/Bogota';

/** Returns the Colombian business calendar date used by Billing in the API. */
export function currentBillingBusinessDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BILLING_TIME_ZONE,
    calendar: 'gregory',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value;
  const year = part('year');
  const month = part('month');
  const day = part('day');
  if (!year || !month || !day) {
    throw new Error('No se pudo determinar la fecha comercial de facturación.');
  }
  return `${year}-${month}-${day}`;
}
