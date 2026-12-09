import {
  clearEmployeeDisbursementAttempt,
  employeeDisbursementAttemptStorageKey,
  restoreEmployeeDisbursementAttempt,
  saveEmployeeDisbursementAttempt,
  type EmployeeDisbursementCreateAttempt,
} from './employee-disbursement-attempt-storage';

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

describe('employee disbursement attempt storage', () => {
  const attempt: EmployeeDisbursementCreateAttempt = {
    sourceType: 'PAYROLL_RUN',
    sourceId: 'run-synthetic-1',
    amount: '125000.00',
    paidAt: '2026-12-08',
    method: 'BANK_TRANSFER',
    reference: 'ref-synthetic-1',
    idempotencyKey: 'synthetic-create-key-001',
  };

  it('restores the same payload and key after a component reload in the same identity scope', () => {
    const storage = new MemoryStorage();
    const key = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    saveEmployeeDisbursementAttempt(storage, key, attempt);

    expect(restoreEmployeeDisbursementAttempt(storage, key)).toEqual({ status: 'found', attempt });
    expect(employeeDisbursementAttemptStorageKey('tenant-2', 'user-1')).not.toBe(key);
    expect(employeeDisbursementAttemptStorageKey('tenant-1', 'user-2')).not.toBe(key);
  });

  it('retains malformed attempts and marks them blocked instead of starting with a new key', () => {
    const storage = new MemoryStorage();
    const key = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    storage.setItem(key, '{"idempotencyKey":"bad"');

    expect(restoreEmployeeDisbursementAttempt(storage, key)).toEqual({ status: 'invalid' });
    expect(storage.getItem(key)).toBe('{"idempotencyKey":"bad"');
  });

  it('clears an attempt only after a confirmed outcome', () => {
    const storage = new MemoryStorage();
    const key = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    saveEmployeeDisbursementAttempt(storage, key, attempt);

    clearEmployeeDisbursementAttempt(storage, key);

    expect(restoreEmployeeDisbursementAttempt(storage, key)).toEqual({ status: 'empty' });
  });
});
