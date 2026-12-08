import { clampDisbursementPage } from './use-employee-disbursements';

describe('clampDisbursementPage', () => {
  it('returns to the last available page after items leave a paginated queue', () => {
    expect(clampDisbursementPage(2, 1)).toBe(1);
  });

  it('keeps a valid page and normalizes empty queues to their first page', () => {
    expect(clampDisbursementPage(2, 3)).toBe(2);
    expect(clampDisbursementPage(4, 0)).toBe(1);
  });
});
