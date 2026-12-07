import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/features/auth/hooks/use-auth';
import { electronicInvoicingApi } from '../services/electronic-invoicing-api';

const configurationKey = ['electronic-invoicing', 'configuration'] as const;
const transmissionsKey = ['electronic-invoicing', 'transmissions'] as const;

export interface ElectronicInvoiceIdentity {
  tenantId: string;
  userId: string;
}

export const issuerFiscalLocationQueryKey = (identity?: ElectronicInvoiceIdentity) =>
  [
    'electronic-invoicing',
    'issuer-location',
    identity?.tenantId ?? '__unverified__',
    identity?.userId ?? '__unverified__',
  ] as const;

function useElectronicInvoiceIdentity() {
  const me = useMe();
  const user = me.data?.user;
  const identity =
    !me.isError && !me.isLoading && !me.isFetching && user?.id && user.tenantId
      ? { tenantId: user.tenantId, userId: user.id }
      : undefined;
  return { me, identity, isAdmin: user?.rol === 'ADMIN' };
}

export function useIssuerFiscalLocation() {
  const { me, identity, isAdmin } = useElectronicInvoiceIdentity();
  const query = useQuery({
    queryKey: issuerFiscalLocationQueryKey(identity),
    queryFn: electronicInvoicingApi.getIssuerFiscalLocation,
    enabled: Boolean(identity && isAdmin),
    staleTime: 0,
  });

  return {
    ...query,
    data: identity ? query.data : undefined,
    identity,
    isAdmin,
    isLoading: me.isLoading || me.isFetching || (Boolean(identity) && query.isLoading),
    isError: me.isError || (!me.isLoading && !me.isFetching && !identity) || query.isError,
  };
}

export function useUpdateIssuerFiscalLocation(identity: ElectronicInvoiceIdentity) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: electronicInvoicingApi.updateIssuerFiscalLocation,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: issuerFiscalLocationQueryKey(identity) }),
  });
}

export function useElectronicInvoiceConfiguration() {
  return useQuery({
    queryKey: configurationKey,
    queryFn: electronicInvoicingApi.getConfiguration,
  });
}

export function useRecentElectronicInvoiceTransmissions() {
  return useQuery({
    queryKey: transmissionsKey,
    queryFn: electronicInvoicingApi.getRecentTransmissions,
    staleTime: 30_000,
  });
}

export function useUpsertElectronicInvoiceProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: electronicInvoicingApi.upsertProfile,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: configurationKey }),
  });
}

export function useCreateElectronicInvoiceRange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: electronicInvoicingApi.createRange,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: configurationKey }),
  });
}

export function useDeactivateElectronicInvoiceRange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) =>
      electronicInvoicingApi.deactivateRange(id, motivo),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: configurationKey }),
  });
}
