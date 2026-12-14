import { formatEmployeeDisbursementMoney } from './employee-disbursement-formatters';

describe('formatEmployeeDisbursementMoney', () => {
  it('preserves cents accepted by the disbursement API instead of rounding them', () => {
    expect(formatEmployeeDisbursementMoney('100.49')).toContain('100,49');
    expect(formatEmployeeDisbursementMoney('100.50')).toContain('100,5');
    expect(formatEmployeeDisbursementMoney('100.99')).toContain('100,99');
  });

  it('keeps whole-peso amounts readable without forced decimal zeros', () => {
    const formatted = formatEmployeeDisbursementMoney('100000.00');

    expect(formatted).toContain('100.000');
    expect(formatted).not.toContain(',00');
  });
});
