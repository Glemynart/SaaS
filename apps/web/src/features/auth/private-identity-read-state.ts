export type PrivateIdentityReadState = 'loading' | 'unavailable' | 'ready';

export function getPrivateIdentityReadState(input: {
  isLoading: boolean;
  isError: boolean;
  userId?: string;
  tenantId?: string;
}): PrivateIdentityReadState {
  if (input.isLoading) return 'loading';
  if (input.isError || !input.userId || !input.tenantId) return 'unavailable';
  return 'ready';
}
