import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import UsersPage from './page';
import { useMe } from '@/features/auth/hooks/use-auth';
import {
  useCreateUser,
  useCreateUserInvitation,
  useResendUserInvitation,
  useRevokeUserInvitation,
  useUpdateUser,
  useUserInvitations,
  useUsers,
} from '@/features/users/hooks/use-users';

jest.mock('@/features/auth/hooks/use-auth', () => ({ useMe: jest.fn() }));
jest.mock('@/features/users/hooks/use-users', () => ({
  useCreateUser: jest.fn(),
  useCreateUserInvitation: jest.fn(),
  useResendUserInvitation: jest.fn(),
  useRevokeUserInvitation: jest.fn(),
  useUpdateUser: jest.fn(),
  useUserInvitations: jest.fn(),
  useUsers: jest.fn(),
}));
jest.mock('@/components/ui/side-sheet', () => ({ SideSheet: () => null }));
jest.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));
jest.mock('@/components/ui/toast', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

const mockUseMe = jest.mocked(useMe);
const mockUseUsers = jest.mocked(useUsers);
const mockUseUserInvitations = jest.mocked(useUserInvitations);
const mockMutation = {
  error: null,
  isPending: false,
  mutate: jest.fn(),
  mutateAsync: jest.fn(),
};

describe('UsersPage access control', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMe.mockReturnValue({
      data: { user: { id: 'operator-1', rol: 'OPERADOR' } },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as never);
    mockUseUsers.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('Forbidden'),
      refetch: jest.fn(),
    } as never);
    mockUseUserInvitations.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: jest.fn(),
    } as never);
    jest.mocked(useCreateUser).mockReturnValue(mockMutation as never);
    jest.mocked(useUpdateUser).mockReturnValue(mockMutation as never);
    jest.mocked(useCreateUserInvitation).mockReturnValue(mockMutation as never);
    jest.mocked(useResendUserInvitation).mockReturnValue(mockMutation as never);
    jest.mocked(useRevokeUserInvitation).mockReturnValue(mockMutation as never);
  });

  it('does not show admin actions or request admin-only data to an OPERADOR opening the route directly', () => {
    const html = renderToStaticMarkup(createElement(UsersPage));

    expect(html).toContain('No tienes permiso para administrar usuarios.');
    expect(html).not.toContain('Invitar usuario');
    expect(html).not.toContain('Nuevo usuario');
    expect(html).not.toContain('Forbidden');
    expect(mockUseUsers).toHaveBeenCalledWith(false);
    expect(mockUseUserInvitations).toHaveBeenCalledWith(false);
  });

  it('keeps management actions and data queries enabled for an ADMIN', () => {
    mockUseMe.mockReturnValue({
      data: { user: { id: 'admin-1', rol: 'ADMIN' } },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as never);
    mockUseUsers.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as never);
    mockUseUserInvitations.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as never);

    const html = renderToStaticMarkup(createElement(UsersPage));

    expect(html).toContain('Invitar usuario');
    expect(html).toContain('Nuevo usuario');
    expect(mockUseUsers).toHaveBeenCalledWith(true);
    expect(mockUseUserInvitations).toHaveBeenCalledWith(true);
  });

  it('does not trust a cached ADMIN identity when the identity request is in error', () => {
    mockUseMe.mockReturnValue({
      data: { user: { id: 'admin-1', rol: 'ADMIN' } },
      isLoading: false,
      isError: true,
      refetch: jest.fn(),
    } as never);
    mockUseUsers.mockReturnValue({
      data: [
        {
          id: 'cached-user',
          nombre: 'Cached',
          apellido: 'User',
          email: 'cached@example.test',
          rol: 'OPERADOR',
          activo: true,
          lastLoginAt: null,
        },
      ],
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as never);
    mockUseUserInvitations.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as never);

    const html = renderToStaticMarkup(createElement(UsersPage));

    expect(html).toContain('No pudimos verificar tu acceso.');
    expect(html).not.toContain('Invitar usuario');
    expect(html).not.toContain('Nuevo usuario');
    expect(html).not.toContain('cached@example.test');
    expect(mockUseUsers).toHaveBeenCalledWith(false);
    expect(mockUseUserInvitations).toHaveBeenCalledWith(false);
  });
});
