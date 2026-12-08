import { useQuery } from '@tanstack/react-query';
import type { AuthUser } from '@/types/auth';
import {
  getElectronicInvoicePreparationDraft,
  type PreparationEnvironment,
} from '../services/electronic-invoice-preparation-api';

export interface PreparationDraftIdentity {
  readonly tenantId: string;
  readonly userId: string;
  readonly role: AuthUser['rol'];
}

export function electronicInvoicePreparationIdentityKey(
  invoiceId: string,
  identity?: PreparationDraftIdentity,
): string {
  return JSON.stringify([
    invoiceId,
    identity?.tenantId ?? '__unverified__',
    identity?.userId ?? '__unverified__',
    identity?.role ?? '__unverified__',
  ]);
}

export function electronicInvoicePreparationQueryKey(
  invoiceId: string,
  environment: PreparationEnvironment | '',
  identity?: PreparationDraftIdentity,
) {
  return [
    'electronic-invoicing',
    'preparation-draft',
    identity?.tenantId ?? null,
    identity?.userId ?? null,
    identity?.role ?? null,
    invoiceId,
    environment || null,
  ] as const;
}

export function useElectronicInvoicePreparationDraft(input: {
  readonly invoiceId: string;
  readonly environment: PreparationEnvironment | '';
  readonly identity?: PreparationDraftIdentity;
  readonly enabled: boolean;
}) {
  const queryKey = electronicInvoicePreparationQueryKey(
    input.invoiceId,
    input.environment,
    input.identity,
  );
  return useQuery({
    queryKey,
    queryFn: ({ signal }) => {
      if (!input.environment) {
        throw new Error('Select an environment before requesting the draft.');
      }
      return getElectronicInvoicePreparationDraft(
        input.invoiceId,
        input.environment,
        signal,
        input.identity?.tenantId,
      );
    },
    enabled:
      input.enabled &&
      Boolean(input.identity?.tenantId && input.identity.userId) &&
      input.identity?.role === 'ADMIN' &&
      input.environment !== '',
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}
