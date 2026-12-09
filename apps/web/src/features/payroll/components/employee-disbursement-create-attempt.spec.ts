import { PayrollApiError } from '../services/payroll-api';
import {
  employeeDisbursementAttemptStorageKey,
  restoreEmployeeDisbursementAttempt,
  type AttemptStorage,
  type EmployeeDisbursementCreateAttempt,
} from './employee-disbursement-attempt-storage';
import { executeEmployeeDisbursementCreate } from './employee-disbursement-create-attempt';

class MemoryStorage implements AttemptStorage {
  readonly values = new Map<string, string>();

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

describe('executeEmployeeDisbursementCreate', () => {
  const payload: EmployeeDisbursementCreateAttempt = {
    sourceType: 'PAYROLL_RUN',
    sourceId: 'run-synthetic-1',
    amount: '125000.00',
    paidAt: '2026-12-08',
    method: 'BANK_TRANSFER',
    reference: 'ref-synthetic-1',
    idempotencyKey: 'synthetic-create-key-001',
  };

  it('persists before sending and clears only after a confirmed success', async () => {
    const storage = new MemoryStorage();
    const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    const events: string[] = [];

    const result = await executeEmployeeDisbursementCreate({
      storage,
      storageKey,
      payload,
      lock: { current: false },
      onPersisted: () => events.push('persisted'),
      send: async (sent) => {
        events.push('sent');
        expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({
          status: 'found',
          attempt: sent,
        });
        return { id: 'payment-synthetic-1' };
      },
    });

    expect(events).toEqual(['persisted', 'sent']);
    expect(result).toEqual({ status: 'confirmed', value: { id: 'payment-synthetic-1' } });
    expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({ status: 'empty' });
  });

  it('retains an ambiguous request and retries with the exact same payload and key', async () => {
    const storage = new MemoryStorage();
    const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    const lock = { current: false };
    const sent: EmployeeDisbursementCreateAttempt[] = [];

    const first = await executeEmployeeDisbursementCreate({
      storage,
      storageKey,
      payload,
      lock,
      send: async (attempt) => {
        sent.push(attempt);
        throw new TypeError('network unavailable');
      },
    });
    const retry = await executeEmployeeDisbursementCreate({
      storage,
      storageKey,
      payload,
      lock,
      send: async (attempt) => {
        sent.push(attempt);
        return 'created';
      },
    });

    expect(first.status).toBe('uncertain');
    expect(retry).toEqual({ status: 'confirmed', value: 'created' });
    expect(sent).toEqual([payload, payload]);
    expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({ status: 'empty' });
  });

  it.each([408, 409, 422, 429, 500, 503])(
    'retains status %s because the response does not prove that no write occurred',
    async (status) => {
      const storage = new MemoryStorage();
      const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');

      const result = await executeEmployeeDisbursementCreate({
        storage,
        storageKey,
        payload,
        lock: { current: false },
        send: async () => {
          throw new PayrollApiError(status, 'synthetic response');
        },
      });

      expect(result.status).toBe('uncertain');
      expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({
        status: 'found',
        attempt: payload,
      });
    },
  );

  it.each([400, 401, 403, 404])(
    'clears status %s only after the API returns a definitive pre-write rejection',
    async (status) => {
      const storage = new MemoryStorage();
      const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');

      const result = await executeEmployeeDisbursementCreate({
        storage,
        storageKey,
        payload,
        lock: { current: false },
        send: async () => {
          throw new PayrollApiError(status, 'synthetic rejection');
        },
      });

      expect(result.status).toBe('rejected');
      expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({ status: 'empty' });
    },
  );

  it('prevents a second concurrent request while the first request is unresolved', async () => {
    const storage = new MemoryStorage();
    const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    const lock = { current: false };
    let finishRequest: (() => void) | undefined;
    let requests = 0;

    const first = executeEmployeeDisbursementCreate({
      storage,
      storageKey,
      payload,
      lock,
      send: async () => {
        requests += 1;
        await new Promise<void>((resolve) => {
          finishRequest = resolve;
        });
        return 'created';
      },
    });
    const duplicate = await executeEmployeeDisbursementCreate({
      storage,
      storageKey,
      payload,
      lock,
      send: async () => {
        requests += 1;
        return 'duplicate';
      },
    });

    expect(duplicate).toEqual({ status: 'busy' });
    expect(requests).toBe(1);
    finishRequest?.();
    expect(await first).toEqual({ status: 'confirmed', value: 'created' });
  });

  it('fails closed instead of overwriting a different or malformed unresolved attempt', async () => {
    const storage = new MemoryStorage();
    const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    storage.setItem(
      storageKey,
      JSON.stringify({ ...payload, amount: '999.00', idempotencyKey: 'different-key-001' }),
    );
    const send = jest.fn();

    const result = await executeEmployeeDisbursementCreate({
      storage,
      storageKey,
      payload,
      lock: { current: false },
      send,
    });

    expect(result).toEqual({ status: 'blocked', reason: 'different-attempt' });
    expect(send).not.toHaveBeenCalled();
    expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({
      status: 'found',
      attempt: { ...payload, amount: '999.00', idempotencyKey: 'different-key-001' },
    });
  });

  it('does not send when the attempt cannot be persisted', async () => {
    const storage: AttemptStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('synthetic storage failure');
      },
      removeItem: () => undefined,
    };
    const send = jest.fn();

    const result = await executeEmployeeDisbursementCreate({
      storage,
      storageKey: employeeDisbursementAttemptStorageKey('tenant-1', 'user-1'),
      payload,
      lock: { current: false },
      send,
    });

    expect(result).toEqual({ status: 'blocked', reason: 'storage-unavailable' });
    expect(send).not.toHaveBeenCalled();
  });

  it('retains a confirmed attempt when local cleanup fails, so the same key can reconcile it', async () => {
    const storage = new MemoryStorage();
    const storageKey = employeeDisbursementAttemptStorageKey('tenant-1', 'user-1');
    const unreliableStorage: AttemptStorage = {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => storage.setItem(key, value),
      removeItem: () => {
        throw new Error('synthetic cleanup failure');
      },
    };

    const result = await executeEmployeeDisbursementCreate({
      storage: unreliableStorage,
      storageKey,
      payload,
      lock: { current: false },
      send: async () => 'created',
    });

    expect(result).toEqual({ status: 'confirmed-but-retained', value: 'created' });
    expect(restoreEmployeeDisbursementAttempt(storage, storageKey)).toEqual({
      status: 'found',
      attempt: payload,
    });
  });
});
