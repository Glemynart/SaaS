import { isDefinitivePayrollRejection } from '../services/payroll-api';
import {
  clearEmployeeDisbursementAttempt,
  restoreEmployeeDisbursementAttempt,
  saveEmployeeDisbursementAttempt,
  type AttemptStorage,
  type EmployeeDisbursementCreateAttempt,
  type RestoredDisbursementAttempt,
} from './employee-disbursement-attempt-storage';

export type CreateAttemptOutcome<T> =
  | { status: 'busy' }
  | { status: 'blocked'; reason: 'storage-unavailable' | 'different-attempt' }
  | { status: 'uncertain'; error: unknown }
  | { status: 'rejected'; error: unknown }
  | { status: 'rejected-but-retained'; error: unknown }
  | { status: 'confirmed'; value: T }
  | { status: 'confirmed-but-retained'; value: T };

export async function executeEmployeeDisbursementCreate<T>(options: {
  storage: AttemptStorage;
  storageKey: string;
  payload: EmployeeDisbursementCreateAttempt;
  lock: { current: boolean };
  send: (payload: EmployeeDisbursementCreateAttempt) => Promise<T>;
  onPersisted?: () => void;
}): Promise<CreateAttemptOutcome<T>> {
  const { storage, storageKey, payload, lock, send, onPersisted } = options;
  if (lock.current) return { status: 'busy' };

  lock.current = true;
  try {
    let stored: RestoredDisbursementAttempt;
    try {
      stored = restoreEmployeeDisbursementAttempt(storage, storageKey);
    } catch {
      return { status: 'blocked', reason: 'storage-unavailable' };
    }

    if (stored.status === 'invalid') {
      return { status: 'blocked', reason: 'storage-unavailable' };
    }

    if (stored.status === 'found' && !sameAttempt(stored.attempt, payload)) {
      return { status: 'blocked', reason: 'different-attempt' };
    }

    if (stored.status === 'empty') {
      try {
        saveEmployeeDisbursementAttempt(storage, storageKey, payload);
      } catch {
        return { status: 'blocked', reason: 'storage-unavailable' };
      }
    }

    onPersisted?.();

    let value: T;
    try {
      value = await send(payload);
    } catch (error) {
      if (!isDefinitivePayrollRejection(error)) return { status: 'uncertain', error };

      try {
        clearEmployeeDisbursementAttempt(storage, storageKey);
        return { status: 'rejected', error };
      } catch {
        return { status: 'rejected-but-retained', error };
      }
    }

    try {
      clearEmployeeDisbursementAttempt(storage, storageKey);
      return { status: 'confirmed', value };
    } catch {
      return { status: 'confirmed-but-retained', value };
    }
  } finally {
    lock.current = false;
  }
}

function sameAttempt(
  left: EmployeeDisbursementCreateAttempt,
  right: EmployeeDisbursementCreateAttempt,
) {
  return (
    left.sourceType === right.sourceType &&
    left.sourceId === right.sourceId &&
    left.amount === right.amount &&
    left.paidAt === right.paidAt &&
    left.method === right.method &&
    left.reference === right.reference &&
    left.idempotencyKey === right.idempotencyKey
  );
}
