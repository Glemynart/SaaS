export type PendingCustomerReceipt = {
  requestHash: string;
  idempotencyKey: string;
};

type CustomerReceiptRequest = {
  customerId: string;
  fechaRecibo: string;
  medio: string;
  referencia?: string | null;
  monto: number;
  aplicaciones: Array<{ invoiceId: string; amount: number }>;
};

function normalizeReceiptAmount(value: number): string {
  const serialized = String(value);
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(serialized)) {
    throw new Error('Receipt amounts must be nonnegative values with at most two decimals.');
  }
  const [whole, fraction = ''] = serialized.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function pendingCustomerReceiptKey(tenantId: string, userId: string): string {
  return `dusema:pending-customer-receipt:v1:${encodeURIComponent(tenantId)}:${encodeURIComponent(userId)}`;
}

export async function customerReceiptRequestHash(payload: CustomerReceiptRequest): Promise<string> {
  const normalized = {
    customerId: payload.customerId,
    fechaRecibo: payload.fechaRecibo,
    medio: payload.medio,
    referencia: payload.referencia?.trim() || null,
    monto: normalizeReceiptAmount(payload.monto),
    aplicaciones: payload.aplicaciones
      .map(({ invoiceId, amount }) => ({
        invoiceId,
        amount: normalizeReceiptAmount(amount),
      }))
      .sort((left, right) => left.invoiceId.localeCompare(right.invoiceId)),
  };
  return sha256(JSON.stringify(normalized));
}

/** Keeps pending keys written by the previous v1 JSON.stringify fingerprint usable. */
export async function legacyCustomerReceiptRequestHash(
  payload: CustomerReceiptRequest,
): Promise<string> {
  return sha256(JSON.stringify(payload));
}

export function parsePendingCustomerReceipt(value: string): PendingCustomerReceipt {
  const item: unknown = JSON.parse(value);
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid attempt');
  const data = item as Record<string, unknown>;
  if (
    Object.keys(data).length !== 2 ||
    typeof data.requestHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.requestHash) ||
    typeof data.idempotencyKey !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      data.idempotencyKey,
    )
  ) {
    throw new Error('Invalid attempt');
  }
  return { requestHash: data.requestHash, idempotencyKey: data.idempotencyKey };
}

export async function reservePendingCustomerReceipt(
  scope: string,
  requestHash: string,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  locks: LockManager | undefined,
  createIdempotencyKey: () => string = () => crypto.randomUUID(),
  knownPending?: PendingCustomerReceipt,
  compatibleRequestHashes: readonly string[] = [],
): Promise<{ status: 'ready' | 'conflict'; pending: PendingCustomerReceipt }> {
  if (!locks) throw new Error('Cross-tab coordination is unavailable.');

  return locks.request(`dusema:customer-receipt:${scope}`, { mode: 'exclusive' }, () => {
    const stored = storage.getItem(scope);
    const pending = stored
      ? parsePendingCustomerReceipt(stored)
      : (knownPending ?? { requestHash, idempotencyKey: createIdempotencyKey() });

    if (![requestHash, ...compatibleRequestHashes].includes(pending.requestHash)) {
      return { status: 'conflict', pending };
    }
    if (!stored) storage.setItem(scope, JSON.stringify(pending));
    return { status: 'ready', pending };
  });
}
