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

export const electronicInvoiceConfigurationQueryKey = (identity?: ElectronicInvoiceIdentity) =>
  [
    ...configurationKey,
    identity?.tenantId ?? '__unverified__',
    identity?.userId ?? '__unverified__',
  ] as const;

export const recentElectronicInvoiceTransmissionsQueryKey = (
  identity?: ElectronicInvoiceIdentity,
) =>
  [
    ...transmissionsKey,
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
  const { me, identity, isAdmin } = useElectronicInvoiceIdentity();
  const query = useQuery({
    queryKey: electronicInvoiceConfigurationQueryKey(identity),
    queryFn: electronicInvoicingApi.getConfiguration,
    enabled: Boolean(identity && isAdmin),
  });

  return {
    ...query,
    data: identity && isAdmin ? query.data : undefined,
    identity,
    isAdmin,
    isLoading: me.isLoading || me.isFetching || (Boolean(identity && isAdmin) && query.isLoading),
    isError:
      me.isError || (!me.isLoading && !me.isFetching && (!identity || !isAdmin)) || query.isError,
  };
}

export function useRecentElectronicInvoiceTransmissions() {
  const { me, identity, isAdmin } = useElectronicInvoiceIdentity();
  const query = useQuery({
    queryKey: recentElectronicInvoiceTransmissionsQueryKey(identity),
    queryFn: electronicInvoicingApi.getRecentTransmissions,
    enabled: Boolean(identity && isAdmin),
    staleTime: 30_000,
  });

  return {
    ...query,
    data: identity && isAdmin ? query.data : undefined,
    identity,
    isAdmin,
    isLoading: me.isLoading || me.isFetching || (Boolean(identity && isAdmin) && query.isLoading),
    isError:
      me.isError || (!me.isLoading && !me.isFetching && (!identity || !isAdmin)) || query.isError,
  };
}

export function useUpsertElectronicInvoiceProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: electronicInvoicingApi.upsertProfile,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: configurationKey }),
        queryClient.invalidateQueries({
          queryKey: ['electronic-invoicing', 'preparation-draft'],
        }),
      ]);
    },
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
