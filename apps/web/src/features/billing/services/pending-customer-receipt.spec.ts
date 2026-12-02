import {
  customerReceiptRequestHash,
  legacyCustomerReceiptRequestHash,
  parsePendingCustomerReceipt,
  pendingCustomerReceiptKey,
  reservePendingCustomerReceipt,
} from './pending-customer-receipt';

function createSerialWebLocks() {
  let previous = Promise.resolve();
  const request = jest.fn(async (_name, _options, callback) => {
    const turn = previous;
    let release!: () => void;
    previous = new Promise<void>((resolve) => {
      release = resolve;
    });
    await turn;
    try {
      return await callback();
    } finally {
      release();
    }
  });
  return { request };
}

function createStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
}

describe('pending customer receipt', () => {
  it('scopes a pending key to tenant and user', () => {
    expect(pendingCustomerReceiptKey('tenant-a', 'user-a')).not.toBe(
      pendingCustomerReceiptKey('tenant-b', 'user-a'),
    );
    expect(pendingCustomerReceiptKey('tenant-a', 'user-a')).not.toBe(
      pendingCustomerReceiptKey('tenant-a', 'user-b'),
    );
  });

  it('validates the stored hash and UUID key', () => {
    const value = {
      requestHash: 'a'.repeat(64),
      idempotencyKey: '4c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
    };
    expect(parsePendingCustomerReceipt(JSON.stringify(value))).toEqual(value);
    expect(() => parsePendingCustomerReceipt('not-json')).toThrow();
    expect(() =>
      parsePendingCustomerReceipt(JSON.stringify({ ...value, requestHash: 'nope' })),
    ).toThrow();
    expect(() =>
      parsePendingCustomerReceipt(JSON.stringify({ ...value, idempotencyKey: 'other' })),
    ).toThrow();
    expect(() => parsePendingCustomerReceipt(JSON.stringify({ ...value, extra: true }))).toThrow();
  });

  it('hashes identical request payloads consistently and distinguishes changed payloads', async () => {
    const payload = {
      customerId: 'customer-1',
      fechaRecibo: '2026-12-01',
      medio: 'TRANSFERENCIA',
      referencia: 'TRX-1',
      monto: 2500,
      aplicaciones: [
        { invoiceId: 'invoice-a', amount: 1500 },
        { invoiceId: 'invoice-b', amount: 1000 },
      ],
    };
    await expect(customerReceiptRequestHash(payload)).resolves.toBe(
      await customerReceiptRequestHash({ ...payload, aplicaciones: [...payload.aplicaciones] }),
    );
    await expect(customerReceiptRequestHash(payload)).resolves.not.toBe(
      await customerReceiptRequestHash({ ...payload, monto: 2501 }),
    );
    await expect(customerReceiptRequestHash(payload)).resolves.not.toBe(
      await customerReceiptRequestHash({
        ...payload,
        aplicaciones: [{ ...payload.aplicaciones[0], amount: 1500.01 }, payload.aplicaciones[1]],
      }),
    );
    await expect(
      customerReceiptRequestHash({
        ...payload,
        aplicaciones: [{ ...payload.aplicaciones[0], amount: 1500.001 }, payload.aplicaciones[1]],
      }),
    ).rejects.toThrow('Receipt amounts must be nonnegative values with at most two decimals.');
  });

  it('treats reordered applications and normalized optional references as the same request', async () => {
    const payload = {
      customerId: 'customer-1',
      fechaRecibo: '2026-12-01',
      medio: 'TRANSFERENCIA',
      referencia: '  TRX-1  ',
      monto: 2500,
      aplicaciones: [
        { invoiceId: 'invoice-a', amount: 1500 },
        { invoiceId: 'invoice-b', amount: 1000 },
      ],
    };

    await expect(
      customerReceiptRequestHash({
        ...payload,
        referencia: 'TRX-1',
        aplicaciones: [...payload.aplicaciones].reverse(),
      }),
    ).resolves.toBe(await customerReceiptRequestHash(payload));
    const emptyReferenceHash = await customerReceiptRequestHash({
      ...payload,
      referencia: '   ',
    });
    await expect(customerReceiptRequestHash({ ...payload, referencia: '' })).resolves.toBe(
      emptyReferenceHash,
    );
    await expect(customerReceiptRequestHash({ ...payload, referencia: null })).resolves.toBe(
      emptyReferenceHash,
    );
    await expect(customerReceiptRequestHash({ ...payload, referencia: undefined })).resolves.toBe(
      emptyReferenceHash,
    );
  });

  it('matches the API canonical fingerprint for reordered receipt applications', async () => {
    const payload = {
      customerId: 'customer-1',
      fechaRecibo: '2026-11-03',
      medio: 'TRANSFERENCIA',
      referencia: 'TRX-001',
      monto: 80_000,
      aplicaciones: [
        { invoiceId: 'invoice-2', amount: 40_000 },
        { invoiceId: 'invoice-1', amount: 40_000 },
      ],
    };

    await expect(customerReceiptRequestHash(payload)).resolves.toBe(
      'ff95bf29397366a164454e9ddf81c8934a2c57cc8570063350c74270183fd914',
    );
  });

  it('reuses a legacy pending key for the exact pre-normalization request', async () => {
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const storage = createStorage();
    const locks = { request: createSerialWebLocks().request } as unknown as LockManager;
    const payload = {
      customerId: 'customer-1',
      fechaRecibo: '2026-12-01',
      medio: 'TRANSFERENCIA',
      referencia: undefined,
      monto: 2500,
      aplicaciones: [{ invoiceId: 'invoice-1', amount: 2500 }],
    };
    const legacyPending = {
      requestHash: await legacyCustomerReceiptRequestHash(payload),
      idempotencyKey: 'cc7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
    };
    storage.setItem(scope, JSON.stringify(legacyPending));

    const result = await reservePendingCustomerReceipt(
      scope,
      await customerReceiptRequestHash(payload),
      storage,
      locks,
      undefined,
      legacyPending,
      [legacyPending.requestHash],
    );

    expect(result).toEqual({ status: 'ready', pending: legacyPending });
    expect(JSON.parse(storage.getItem(scope)!)).toEqual(legacyPending);

    const changedPayload = { ...payload, monto: 2501 };
    const changed = await reservePendingCustomerReceipt(
      scope,
      await customerReceiptRequestHash(changedPayload),
      storage,
      locks,
      undefined,
      legacyPending,
      [await legacyCustomerReceiptRequestHash(changedPayload)],
    );
    expect(changed).toEqual({ status: 'conflict', pending: legacyPending });
  });

  it('reuses one key for the same pending normalized request on retry', async () => {
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const storage = createStorage();
    const locks = { request: createSerialWebLocks().request } as unknown as LockManager;
    const hash = await customerReceiptRequestHash({
      customerId: 'customer-1',
      fechaRecibo: '2026-12-01',
      medio: 'EFECTIVO',
      monto: 2500,
      aplicaciones: [{ invoiceId: 'invoice-1', amount: 2500 }],
    });

    const first = await reservePendingCustomerReceipt(
      scope,
      hash,
      storage,
      locks,
      () => 'dc7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
    );
    const retry = await reservePendingCustomerReceipt(
      scope,
      hash,
      storage,
      locks,
      () => 'ec7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
    );

    expect(retry).toEqual(first);
    expect(JSON.parse(storage.getItem(scope)!)).toEqual(first.pending);
  });

  it('serializes cross-tab reservations so different requests cannot replace a pending key', async () => {
    const { request } = createSerialWebLocks();
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const storage = createStorage();

    const results = await Promise.all([
      reservePendingCustomerReceipt(
        scope,
        'a'.repeat(64),
        storage,
        { request } as unknown as LockManager,
        () => '4c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
      ),
      reservePendingCustomerReceipt(
        scope,
        'b'.repeat(64),
        storage,
        { request } as unknown as LockManager,
        () => '5c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
      ),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual(['conflict', 'ready']);
    expect(JSON.parse(storage.getItem(scope)!)).toEqual(
      results.find(({ status }) => status === 'ready')?.pending,
    );
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledWith(
      `dusema:customer-receipt:${scope}`,
      { mode: 'exclusive' },
      expect.any(Function),
    );
  });

  it('reuses one idempotency key for simultaneous identical requests', async () => {
    const { request } = createSerialWebLocks();
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const requestHash = 'c'.repeat(64);
    const storage = createStorage();

    const results = await Promise.all([
      reservePendingCustomerReceipt(
        scope,
        requestHash,
        storage,
        { request } as unknown as LockManager,
        () => '6c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
      ),
      reservePendingCustomerReceipt(
        scope,
        requestHash,
        storage,
        { request } as unknown as LockManager,
        () => '7c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
      ),
    ]);

    expect(results.map(({ status }) => status)).toEqual(['ready', 'ready']);
    expect(results[0].pending).toEqual(results[1].pending);
  });

  it('restores this tab’s pending key if another tab removed its storage copy after success', async () => {
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const storage = createStorage();
    const knownPending = {
      requestHash: 'e'.repeat(64),
      idempotencyKey: '8c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
    };

    const result = await reservePendingCustomerReceipt(
      scope,
      knownPending.requestHash,
      storage,
      { request: createSerialWebLocks().request } as unknown as LockManager,
      () => '9c7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
      knownPending,
    );

    expect(result).toEqual({ status: 'ready', pending: knownPending });
    expect(JSON.parse(storage.getItem(scope)!)).toEqual(knownPending);
  });

  it('does not replace a known in-flight key when the request payload changes', async () => {
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const storage = createStorage();
    const knownPending = {
      requestHash: 'f'.repeat(64),
      idempotencyKey: 'ac7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
    };

    const result = await reservePendingCustomerReceipt(
      scope,
      '0'.repeat(64),
      storage,
      { request: createSerialWebLocks().request } as unknown as LockManager,
      () => 'bc7dd73e-6fd0-4e61-a6f8-0f7527017ab1',
      knownPending,
    );

    expect(result).toEqual({ status: 'conflict', pending: knownPending });
    expect(storage.getItem(scope)).toBeNull();
  });

  it('fails closed when the browser has no cross-tab lock manager', async () => {
    const scope = pendingCustomerReceiptKey('tenant-a', 'user-a');
    const storage = createStorage();

    await expect(
      reservePendingCustomerReceipt(scope, 'd'.repeat(64), storage, undefined),
    ).rejects.toThrow();
    expect(storage.getItem(scope)).toBeNull();
  });
});
