import { useQuery } from '@tanstack/react-query';
import {
  getElectronicInvoicePreparationDraft,
  type PreparationEnvironment,
} from '../services/electronic-invoice-preparation-api';
import {
  electronicInvoicePreparationQueryKey,
  useElectronicInvoicePreparationDraft,
  type PreparationDraftIdentity,
} from './use-electronic-invoice-preparation';

jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }));
jest.mock('../services/electronic-invoice-preparation-api', () => ({
  getElectronicInvoicePreparationDraft: jest.fn(),
}));

const query = jest.mocked(useQuery);
const loadDraft = jest.mocked(getElectronicInvoicePreparationDraft);

describe('electronic invoice preparation query identity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    query.mockReturnValue({} as never);
    loadDraft.mockResolvedValue({} as never);
  });

  it('scopes the cache by tenant, user, role, invoice, and environment', () => {
    const identity: PreparationDraftIdentity = {
      tenantId: 'tenant-a',
      userId: 'user-a',
      role: 'ADMIN',
    };
    const base = electronicInvoicePreparationQueryKey('invoice-1', 'HABILITACION', identity);
    const changedScopeKeys = [
      electronicInvoicePreparationQueryKey('invoice-1', 'HABILITACION', {
        ...identity,
        tenantId: 'tenant-b',
      }),
      electronicInvoicePreparationQueryKey('invoice-1', 'HABILITACION', {
        ...identity,
        userId: 'user-b',
      }),
      electronicInvoicePreparationQueryKey('invoice-1', 'HABILITACION', {
        ...identity,
        role: 'OPERADOR',
      }),
      electronicInvoicePreparationQueryKey('invoice-2', 'HABILITACION', identity),
      electronicInvoicePreparationQueryKey('invoice-1', 'PRODUCCION', identity),
    ];

    expect(new Set([JSON.stringify(base), ...changedScopeKeys.map(JSON.stringify)]).size).toBe(6);
  });

  it.each([
    ['missing identity', undefined, 'HABILITACION', true],
    [
      'operator role',
      { tenantId: 'tenant-a', userId: 'user-a', role: 'OPERADOR' },
      'HABILITACION',
      true,
    ],
    ['missing environment', { tenantId: 'tenant-a', userId: 'user-a', role: 'ADMIN' }, '', true],
    ['unverified identity', { tenantId: '', userId: 'user-a', role: 'ADMIN' }, 'PRODUCCION', true],
  ])('keeps the query disabled for %s', (_case, identity, environment, requestedEnabled) => {
    useElectronicInvoicePreparationDraft({
      invoiceId: 'invoice-1',
      environment: environment as PreparationEnvironment | '',
      identity: identity as PreparationDraftIdentity | undefined,
      enabled: requestedEnabled,
    });

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
        staleTime: 0,
        gcTime: 0,
        retry: false,
      }),
    );
    expect(loadDraft).not.toHaveBeenCalled();
  });

  it('uses TanStack cancellation and verifies the response tenant against the active identity', async () => {
    useElectronicInvoicePreparationDraft({
      invoiceId: 'invoice-1',
      environment: 'HABILITACION',
      identity: { tenantId: 'tenant-a', userId: 'user-a', role: 'ADMIN' },
      enabled: true,
    });

    const options = query.mock.calls[0][0] as unknown as {
      queryFn: (context: { signal: AbortSignal }) => Promise<unknown>;
      enabled: boolean;
      queryKey: readonly unknown[];
    };
    const controller = new AbortController();
    await options.queryFn({ signal: controller.signal });

    expect(options.enabled).toBe(true);
    expect(options.queryKey).toContain('tenant-a');
    expect(loadDraft).toHaveBeenCalledWith(
      'invoice-1',
      'HABILITACION',
      controller.signal,
      'tenant-a',
    );
  });
});
