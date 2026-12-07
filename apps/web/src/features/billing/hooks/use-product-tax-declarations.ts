import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/features/auth/hooks/use-auth';
import {
  productTaxDeclarationsApi,
  type CreateProductTaxDeclarationInput,
  type RecordProductTaxDecisionInput,
  type TransitionProductTaxDecisionInput,
} from '../services/product-tax-declarations-api';

export interface ProductTaxDeclarationIdentity {
  tenantId: string;
  userId: string;
}

export const productTaxDeclarationQueryKey = (
  productServiceId: string,
  identity?: ProductTaxDeclarationIdentity,
) =>
  [
    'billing',
    'product-tax-declarations',
    identity?.tenantId ?? '__unverified__',
    identity?.userId ?? '__unverified__',
    productServiceId,
  ] as const;

export function useProductTaxDeclarations(productServiceId: string, enabled: boolean) {
  const me = useMe();
  const user = me.data?.user;
  const identity =
    !me.isError && !me.isLoading && !me.isFetching && user?.id && user.tenantId
      ? { tenantId: user.tenantId, userId: user.id }
      : undefined;
  const query = useQuery({
    queryKey: productTaxDeclarationQueryKey(productServiceId, identity),
    queryFn: () => productTaxDeclarationsApi.list(productServiceId),
    enabled: Boolean(identity && productServiceId && enabled),
  });

  return {
    ...query,
    data: identity ? query.data : undefined,
    identity,
    isLoading: me.isLoading || me.isFetching || (Boolean(identity) && query.isLoading),
    isError: me.isError || (!me.isLoading && !me.isFetching && !identity) || query.isError,
  };
}

function useTaxAuthorityIdentity() {
  const me = useMe();
  const user = me.data?.user;
  const identity =
    !me.isError && !me.isLoading && !me.isFetching && user?.id && user.tenantId
      ? { tenantId: user.tenantId, userId: user.id }
      : undefined;
  return { me, identity };
}

export function useProductTaxDeclarationAccess(productServiceId: string, enabled: boolean) {
  const { me, identity } = useTaxAuthorityIdentity();
  const query = useQuery({
    queryKey: [
      'billing',
      'product-tax-authority-access',
      identity?.tenantId ?? '__unverified__',
      identity?.userId ?? '__unverified__',
      productServiceId,
    ],
    queryFn: () => productTaxDeclarationsApi.access(productServiceId),
    enabled: Boolean(identity && productServiceId && enabled),
  });
  return {
    ...query,
    identity,
    isLoading: me.isLoading || me.isFetching || (Boolean(identity) && query.isLoading),
    isError: me.isError || (!me.isLoading && !me.isFetching && !identity) || query.isError,
  };
}

export function useProductTaxApplicabilityEvidence(
  identity: ProductTaxDeclarationIdentity | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [
      'billing',
      'product-tax-applicability-evidence',
      identity?.tenantId ?? '__unverified__',
      identity?.userId ?? '__unverified__',
    ],
    queryFn: () => productTaxDeclarationsApi.applicabilityEvidence(),
    enabled: Boolean(identity && enabled),
  });
}

export function useCreateProductTaxDeclaration(identity: ProductTaxDeclarationIdentity) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productServiceId,
      input,
    }: {
      productServiceId: string;
      input: CreateProductTaxDeclarationInput;
    }) => productTaxDeclarationsApi.create(productServiceId, input),
    onSettled: (_data, _error, variables) =>
      queryClient.invalidateQueries({
        queryKey: productTaxDeclarationQueryKey(variables.productServiceId, identity),
        exact: true,
      }),
  });
}

export function useRecordProductTaxDecision(identity: ProductTaxDeclarationIdentity) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productServiceId,
      declarationId,
      input,
    }: {
      productServiceId: string;
      declarationId: string;
      input: RecordProductTaxDecisionInput;
    }) => productTaxDeclarationsApi.decide(productServiceId, declarationId, input),
    onSettled: (_data, _error, variables) =>
      queryClient.invalidateQueries({
        queryKey: productTaxDeclarationQueryKey(variables.productServiceId, identity),
        exact: true,
      }),
  });
}

export function useTransitionProductTaxDecision(identity: ProductTaxDeclarationIdentity) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productServiceId,
      declarationId,
      decisionId,
      action,
      input,
    }: {
      productServiceId: string;
      declarationId: string;
      decisionId: string;
      action: 'revoke' | 'supersede';
      input: TransitionProductTaxDecisionInput;
    }) =>
      productTaxDeclarationsApi.transition(
        productServiceId,
        declarationId,
        decisionId,
        action,
        input,
      ),
    onSettled: (_data, _error, variables) =>
      queryClient.invalidateQueries({
        queryKey: productTaxDeclarationQueryKey(variables.productServiceId, identity),
        exact: true,
      }),
  });
}
