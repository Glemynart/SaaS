import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/features/auth/hooks/use-auth';
import {
  productTaxDeclarationsApi,
  type CreateProductTaxDeclarationInput,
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
