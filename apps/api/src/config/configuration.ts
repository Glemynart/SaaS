import { resolveSecretEnvironment } from './secret-files';

export default () => ({
  appEnvironment: process.env.APP_ENVIRONMENT ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl: resolveSecretEnvironment('DATABASE_URL', { required: true }),
  auditLog: {
    signingKey: resolveSecretEnvironment('AUDIT_LOG_SIGNING_KEY', {
      required: true,
    }),
    signingKeyId: process.env.AUDIT_LOG_SIGNING_KEY_ID ?? 'v1',
  },
  jwt: {
    secret: resolveSecretEnvironment('JWT_SECRET', { required: true }),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  },
  platformS2s: {
    issuer: process.env.PLATFORM_S2S_ISSUER,
    audience: process.env.PLATFORM_S2S_AUDIENCE,
    publicKey: process.env.PLATFORM_S2S_PUBLIC_KEY,
    kid: process.env.PLATFORM_S2S_KID,
  },
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  backendUrl: process.env.BACKEND_URL ?? 'http://localhost:4000',
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim()),
  redisUrl: process.env.REDIS_URL,
  r2: {
    endpoint: process.env.R2_ENDPOINT,
    accessKeyId: resolveSecretEnvironment('R2_ACCESS_KEY_ID'),
    secretAccessKey: resolveSecretEnvironment('R2_SECRET_ACCESS_KEY'),
    bucket: process.env.R2_BUCKET,
  },
  matias: {
    apiUrl: process.env.MATIAS_API_URL,
    apiKey: resolveSecretEnvironment('MATIAS_API_KEY'),
  },
  email: {
    from: process.env.EMAIL_FROM,
    fromName: process.env.EMAIL_FROM_NAME ?? 'La Oficina Nítida',
    requireReal: process.env.REQUIRE_REAL_EMAIL === 'true',
    fakeStagingSmtp: process.env.EMAIL_FAKE_STAGING_SMTP === 'true',
    smtp: {
      host: process.env.EMAIL_SMTP_HOST,
      port: process.env.EMAIL_SMTP_PORT
        ? parseInt(process.env.EMAIL_SMTP_PORT, 10)
        : undefined,
      user: resolveSecretEnvironment('EMAIL_SMTP_USER'),
      password: resolveSecretEnvironment('EMAIL_SMTP_PASSWORD'),
      secure:
        process.env.EMAIL_SMTP_SECURE === undefined
          ? undefined
          : process.env.EMAIL_SMTP_SECURE === 'true',
      requireTls:
        process.env.EMAIL_SMTP_REQUIRE_TLS === undefined
          ? undefined
          : process.env.EMAIL_SMTP_REQUIRE_TLS === 'true',
    },
  },
});
