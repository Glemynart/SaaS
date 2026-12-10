import type {
  AcceptInvitationResponse,
  AuthUser,
  ForgotPasswordPayload,
  LoginPayload,
  MessageResponse,
  RegisterPayload,
  RegisterResponse,
  ResetPasswordPayload,
  ValidateResetTokenPayload,
  ValidateResetTokenResponse,
} from '@/types/auth';

type ApiEnvelope<T> = T & {
  message?: string;
};

export class AuthRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AuthRequestError';
  }
}

export function isRateLimitedAuthError(error: unknown): error is AuthRequestError {
  return error instanceof AuthRequestError && error.status === 429;
}

function parseRetryAfterSeconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);

  const retryAt = Date.parse(value);
  if (Number.isNaN(retryAt)) return undefined;
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;

  if (!response.ok) {
    throw new AuthRequestError(
      body.message ?? 'No se pudo completar la solicitud.',
      response.status,
      parseRetryAfterSeconds(response.headers.get('Retry-After')),
    );
  }

  return body as T;
}

export const authClient = {
  login: (payload: LoginPayload) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: RegisterPayload) =>
    request<RegisterResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    request<{ message: string }>('/api/auth/logout', {
      method: 'POST',
    }),
  me: () => request<{ user: AuthUser }>('/api/auth/me'),
  forgotPassword: (payload: ForgotPasswordPayload) =>
    request<MessageResponse>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetPassword: (payload: ResetPasswordPayload) =>
    request<MessageResponse>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  validateResetToken: (payload: ValidateResetTokenPayload) =>
    request<ValidateResetTokenResponse>('/api/auth/validate-reset-token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  acceptInvitation: (payload: ResetPasswordPayload) =>
    request<AcceptInvitationResponse>('/api/auth/accept-invitation', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
