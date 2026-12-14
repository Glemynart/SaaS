import { currentBillingBusinessDate } from './business-date';

describe('currentBillingBusinessDate', () => {
  it('uses the Colombia date when another browser timezone is already on the next day', () => {
    const instant = new Date('2026-12-14T15:30:00.000Z');
    const tokyoDate = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      calendar: 'gregory',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(instant)
      .reduce<Record<string, string>>((date, part) => {
        date[part.type] = part.value;
        return date;
      }, {});

    expect(`${tokyoDate.year}-${tokyoDate.month}-${tokyoDate.day}`).toBe('2026-12-15');
    expect(currentBillingBusinessDate(instant)).toBe('2026-12-14');
  });

  it('changes the business date at midnight in Bogota, not at UTC midnight', () => {
    expect(currentBillingBusinessDate(new Date('2026-12-15T04:59:59.999Z'))).toBe('2026-12-14');
    expect(currentBillingBusinessDate(new Date('2026-12-15T05:00:00.000Z'))).toBe('2026-12-15');
  });
});
