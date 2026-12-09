import type {
  EmployeeDisbursementMethod,
  EmployeeDisbursementSourceType,
} from '../services/payroll-api';

export interface EmployeeDisbursementCreateAttempt {
  sourceType: EmployeeDisbursementSourceType;
  sourceId: string;
  amount: string;
  paidAt: string;
  method: EmployeeDisbursementMethod;
  reference?: string;
  idempotencyKey: string;
}

export interface AttemptStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type RestoredDisbursementAttempt =
  | { status: 'empty' }
  | { status: 'found'; attempt: EmployeeDisbursementCreateAttempt }
  | { status: 'invalid' };

export function employeeDisbursementAttemptStorageKey(tenantId: string, userId: string) {
  return `dusema:payroll:disbursement-attempt:v1:${encodeURIComponent(tenantId)}:${encodeURIComponent(userId)}`;
}

export function saveEmployeeDisbursementAttempt(
  storage: AttemptStorage,
  key: string,
  attempt: EmployeeDisbursementCreateAttempt,
) {
  storage.setItem(key, JSON.stringify(attempt));
}

export function restoreEmployeeDisbursementAttempt(
  storage: AttemptStorage,
  key: string,
): RestoredDisbursementAttempt {
  const raw = storage.getItem(key);
  if (raw === null) return { status: 'empty' };

  try {
    const value: unknown = JSON.parse(raw);
    if (isCreateAttempt(value)) return { status: 'found', attempt: value };
  } catch {
    // Keep malformed entries in place and block new requests; they may represent
    // an unresolved request that cannot safely be recreated with a new key.
  }

  return { status: 'invalid' };
}

export function clearEmployeeDisbursementAttempt(storage: AttemptStorage, key: string) {
  storage.removeItem(key);
}

function isCreateAttempt(value: unknown): value is EmployeeDisbursementCreateAttempt {
  if (!value || typeof value !== 'object') return false;
  const attempt = value as Partial<EmployeeDisbursementCreateAttempt>;
  return (
    (attempt.sourceType === 'PAYROLL_RUN' || attempt.sourceType === 'LIQUIDATION') &&
    typeof attempt.sourceId === 'string' &&
    attempt.sourceId.length > 0 &&
    attempt.sourceId.length <= 64 &&
    typeof attempt.amount === 'string' &&
    /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(attempt.amount) &&
    typeof attempt.paidAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(attempt.paidAt) &&
    (attempt.method === 'BANK_TRANSFER' ||
      attempt.method === 'CASH' ||
      attempt.method === 'CHECK' ||
      attempt.method === 'OTHER') &&
    (attempt.reference === undefined ||
      (typeof attempt.reference === 'string' && attempt.reference.length <= 128)) &&
    typeof attempt.idempotencyKey === 'string' &&
    /^[A-Za-z0-9._:-]{8,128}$/.test(attempt.idempotencyKey)
  );
}
