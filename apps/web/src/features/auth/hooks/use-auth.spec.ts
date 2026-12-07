import { QueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { authClient } from '@/lib/auth-client';
import { useLogin } from './use-auth';

jest.mock('@tanstack/react-query', () => {
  const actual = jest.requireActual('@tanstack/react-query');
  return {
    ...actual,
    useMutation: jest.fn((options) => options),
    useQuery: jest.fn(),
    useQueryClient: jest.fn(),
  };
});

jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));

jest.mock('@/lib/auth-client', () => ({
  authClient: { login: jest.fn() },
}));

describe('useLogin', () => {
  it('does not retain server data from the previous identity after login', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity, retry: false } },
    });
    const previousTenantDataKey = ['electronic-invoicing', 'configuration', 'tenant-a', 'user-a'];
    const nextSession = {
      user: { id: 'user-b', tenantId: 'tenant-b' },
    };
    const router = { replace: jest.fn(), refresh: jest.fn() };

    queryClient.setQueryData(previousTenantDataKey, {
      issuer: 'tenant-a-private-data',
    });
    queryClient.setQueryData(['auth', 'me'], {
      user: { id: 'user-a', tenantId: 'tenant-a' },
    });
    jest.mocked(useRouter).mockReturnValue(router as never);
    const useQueryClient = jest.requireMock('@tanstack/react-query').useQueryClient as jest.Mock;
    useQueryClient.mockReturnValue(queryClient);
    jest.mocked(authClient.login).mockResolvedValue(nextSession as never);

    const mutation = useLogin() as unknown as {
      mutationFn: (input: never) => Promise<unknown>;
      onSuccess: (data: typeof nextSession) => void;
    };
    await mutation.mutationFn({} as never);
    mutation.onSuccess(nextSession);

    expect(queryClient.getQueryData(previousTenantDataKey)).toBeUndefined();
    expect(queryClient.getQueryData(['auth', 'me'])).toEqual(nextSession);
    expect(router.replace).toHaveBeenCalledWith('/dashboard');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    queryClient.clear();
  });
});
