import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DeliveryPreflightError,
  R2PreflightCommand,
  SmtpPreflightTransport,
  SmtpPreflightTransportOptions,
  createR2PreflightSender,
  resolveR2PreflightCredentials,
  resolveSmtpPreflightCredentials,
  verifyR2WriteAccess,
  verifySmtpAccess,
} from './delivery-preflight';

describe('delivery preflight', () => {
  it('requires file-backed R2 credentials in staging', () => {
    const names = [
      'APP_ENVIRONMENT',
      'R2_ACCESS_KEY_ID',
      'R2_ACCESS_KEY_ID_FILE',
      'R2_SECRET_ACCESS_KEY',
      'R2_SECRET_ACCESS_KEY_FILE',
    ];
    const previous = new Map(names.map((name) => [name, process.env[name]]));

    process.env.APP_ENVIRONMENT = 'staging';
    process.env.R2_ACCESS_KEY_ID = 'synthetic-plaintext-canary';
    delete process.env.R2_ACCESS_KEY_ID_FILE;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_SECRET_ACCESS_KEY_FILE;

    try {
      let failure: unknown;
      try {
        createR2PreflightSender();
      } catch (error) {
        failure = error;
      }
      expect(failure).toBeInstanceOf(DeliveryPreflightError);
      expect(failure).toMatchObject({ code: 'R2_CONFIGURATION_INVALID' });
    } finally {
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  describe('verifyR2WriteAccess', () => {
    it('requires exact bucket confirmation before making any request', async () => {
      const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();

      await expect(
        verifyR2WriteAccess(r2Environment(), 'another-bucket', send),
      ).rejects.toMatchObject({ code: 'R2_CONFIGURATION_INVALID' });
      expect(send).not.toHaveBeenCalled();
    });

    it('rejects a non-R2 HTTPS endpoint before exposing credentials', async () => {
      const environment = r2Environment();
      environment.R2_ENDPOINT = 'https://attacker.example.invalid';
      const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();

      await expect(
        verifyR2WriteAccess(environment, 'preflight-test-bucket', send),
      ).rejects.toMatchObject({ code: 'R2_CONFIGURATION_INVALID' });
      expect(send).not.toHaveBeenCalled();
    });

    it.each(['eu', 'fedramp', 'us'])(
      'accepts the documented %s jurisdiction endpoint form',
      async (jurisdiction) => {
        const environment = r2Environment();
        environment.R2_ENDPOINT = `https://${'a'.repeat(32)}.${jurisdiction}.r2.cloudflarestorage.com`;
        const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();
        let payload = Buffer.alloc(0);
        send.mockImplementation((command) => {
          if (command instanceof PutObjectCommand) {
            payload = Buffer.from(command.input.Body as Uint8Array);
            return Promise.resolve({});
          }
          if (command instanceof GetObjectCommand) {
            return Promise.resolve({
              Body: {
                transformToByteArray: () =>
                  Promise.resolve(Uint8Array.from(payload)),
              },
            });
          }
          if (command instanceof HeadObjectCommand) {
            if (
              send.mock.calls.some(
                ([item]) => item instanceof DeleteObjectCommand,
              )
            ) {
              return Promise.reject(
                Object.assign(new Error('missing'), { name: 'NotFound' }),
              );
            }
            return Promise.resolve({ ContentLength: payload.length });
          }
          return Promise.resolve({});
        });

        const result = await verifyR2WriteAccess(
          environment,
          'preflight-test-bucket',
          send,
        );
        expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(
          send.mock.calls.map(([command]) => command.constructor.name),
        ).toEqual([
          'PutObjectCommand',
          'GetObjectCommand',
          'HeadObjectCommand',
          'DeleteObjectCommand',
          'HeadObjectCommand',
        ]);
      },
    );

    it.each([
      'https://account.r2.cloudflarestorage.com',
      `https://attacker.${'a'.repeat(32)}.r2.cloudflarestorage.com`,
      `https://${'a'.repeat(32)}.ap.r2.cloudflarestorage.com`,
      'https://account.r2.cloudflarestorage.com:8443',
      'https://account.r2.cloudflarestorage.com/?unexpected=1',
      'https://account.r2.cloudflarestorage.com/#unexpected',
    ])(
      'rejects R2 endpoints with unsupported URL parts before sending credentials: %s',
      async (endpoint) => {
        const environment = r2Environment();
        environment.R2_ENDPOINT = endpoint;
        const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();

        await expect(
          verifyR2WriteAccess(environment, 'preflight-test-bucket', send),
        ).rejects.toMatchObject({ code: 'R2_CONFIGURATION_INVALID' });
        expect(send).not.toHaveBeenCalled();
      },
    );

    it('writes, reads, hashes, deletes and confirms absence of a synthetic object', async () => {
      const environment = r2Environment();
      delete environment.R2_ACCESS_KEY_ID;
      delete environment.R2_SECRET_ACCESS_KEY;
      let expected = Buffer.alloc(0);
      const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();
      send.mockImplementation((command) => {
        if (command instanceof PutObjectCommand) {
          expected = Buffer.from(command.input.Body as Uint8Array);
          return Promise.resolve({});
        }
        if (command instanceof GetObjectCommand) {
          return Promise.resolve({
            Body: {
              transformToByteArray: () =>
                Promise.resolve(Uint8Array.from(expected)),
            },
          });
        }
        if (command instanceof HeadObjectCommand) {
          if (
            send.mock.calls.filter(
              ([item]) => item instanceof DeleteObjectCommand,
            ).length
          ) {
            return Promise.reject(
              Object.assign(new Error('missing'), { name: 'NotFound' }),
            );
          }
          return Promise.resolve({ ContentLength: expected.length });
        }
        return Promise.resolve({});
      });

      const result = await verifyR2WriteAccess(
        environment,
        'preflight-test-bucket',
        send,
        {
          accessKeyId: 'file-backed-test-access-key',
          secretAccessKey: 'file-backed-test-secret',
        },
      );

      expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(result.key).toMatch(/^__health__\/preflight\/[0-9a-f-]+\.bin$/);
      expect(
        send.mock.calls.map(([command]) => command.constructor.name),
      ).toEqual([
        'PutObjectCommand',
        'GetObjectCommand',
        'HeadObjectCommand',
        'DeleteObjectCommand',
        'HeadObjectCommand',
      ]);
      expect(send.mock.calls[0]?.[0]).toMatchObject({
        input: {
          Bucket: 'preflight-test-bucket',
          ContentType: 'application/octet-stream',
        },
      });
      expect(environment.R2_ACCESS_KEY_ID).toBeUndefined();
      expect(environment.R2_SECRET_ACCESS_KEY).toBeUndefined();
    });

    it('attempts cleanup after a failed round-trip', async () => {
      const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();
      send.mockImplementation((command) => {
        if (command instanceof GetObjectCommand) {
          return Promise.resolve({
            Body: {
              transformToByteArray: () => Promise.resolve(Uint8Array.from([9])),
            },
          });
        }
        if (
          command instanceof HeadObjectCommand &&
          send.mock.calls.some(([item]) => item instanceof DeleteObjectCommand)
        ) {
          return Promise.reject(
            Object.assign(new Error('missing'), { name: 'NoSuchKey' }),
          );
        }
        if (command instanceof HeadObjectCommand) {
          return Promise.resolve({ ContentLength: 32 });
        }
        return Promise.resolve({});
      });

      await expect(
        verifyR2WriteAccess(r2Environment(), 'preflight-test-bucket', send),
      ).rejects.toMatchObject({ code: 'R2_HASH_MISMATCH' });
      expect(
        send.mock.calls.some(([item]) => item instanceof DeleteObjectCommand),
      ).toBe(true);
    });

    it('classifies a missing read as a read failure and still removes the key', async () => {
      const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();
      send.mockImplementation((command) => {
        if (command instanceof GetObjectCommand) {
          return Promise.reject(
            Object.assign(new Error('missing'), {
              name: 'NoSuchKey',
              $metadata: { httpStatusCode: 404 },
            }),
          );
        }
        if (
          command instanceof HeadObjectCommand &&
          send.mock.calls.some(([item]) => item instanceof DeleteObjectCommand)
        ) {
          return Promise.reject(
            Object.assign(new Error('missing'), { name: 'NotFound' }),
          );
        }
        return Promise.resolve({ ContentLength: 32 });
      });

      await expect(
        verifyR2WriteAccess(r2Environment(), 'preflight-test-bucket', send),
      ).rejects.toMatchObject({ code: 'R2_READ_FAILED' });
      expect(
        send.mock.calls.some(([item]) => item instanceof DeleteObjectCommand),
      ).toBe(true);
    });

    it('reports the key if cleanup cannot be confirmed', async () => {
      const send = jest.fn<Promise<unknown>, [R2PreflightCommand]>();
      send.mockImplementation((command) => {
        if (command instanceof GetObjectCommand) {
          return Promise.resolve({
            Body: {
              transformToByteArray: () =>
                Promise.resolve(Uint8Array.from(Buffer.alloc(32))),
            },
          });
        }
        if (command instanceof HeadObjectCommand) {
          return Promise.resolve({ ContentLength: 32 });
        }
        if (command instanceof DeleteObjectCommand) {
          return Promise.reject(
            Object.assign(new Error('denied'), { name: 'AccessDenied' }),
          );
        }
        return Promise.resolve({});
      });

      let failure: DeliveryPreflightError | undefined;
      try {
        await verifyR2WriteAccess(
          r2Environment(),
          'preflight-test-bucket',
          send,
        );
      } catch (error) {
        if (error instanceof DeliveryPreflightError) failure = error;
        else throw error;
      }
      expect(failure?.code).toBe('R2_CLEANUP_FAILED');
      expect(failure?.cleanupKey).toMatch(/^__health__\/preflight\//);
    });
  });

  describe('verifySmtpAccess', () => {
    it('verifies TLS SMTP auth without sending and always closes the transport', async () => {
      const environment = smtpEnvironment();
      delete environment.EMAIL_SMTP_USER;
      delete environment.EMAIL_SMTP_PASSWORD;
      const verify = jest.fn<Promise<boolean>, []>().mockResolvedValue(true);
      const close = jest.fn<void, []>();
      const factory = jest.fn<
        SmtpPreflightTransport,
        [SmtpPreflightTransportOptions]
      >(() => ({ verify, close }));

      await verifySmtpAccess(environment, factory, {
        user: 'file-backed-smtp-user',
        password: 'file-backed-smtp-password',
      });

      expect(factory).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'smtp.email.sa-bogota-1.oci.oraclecloud.com',
          secure: false,
          requireTLS: true,
          tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
          auth: {
            user: 'file-backed-smtp-user',
            pass: 'file-backed-smtp-password',
          },
        }),
      );
      expect(verify).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
      expect(environment.EMAIL_SMTP_USER).toBeUndefined();
      expect(environment.EMAIL_SMTP_PASSWORD).toBeUndefined();
    });

    it('rejects plaintext configuration before connecting', async () => {
      const factory = jest.fn<
        SmtpPreflightTransport,
        [SmtpPreflightTransportOptions]
      >();
      const environment = smtpEnvironment();
      environment.EMAIL_SMTP_REQUIRE_TLS = 'false';

      await expect(
        verifySmtpAccess(environment, factory),
      ).rejects.toMatchObject({ code: 'SMTP_CONFIGURATION_INVALID' });
      expect(factory).not.toHaveBeenCalled();
    });

    it('does not send SMTP credentials to a non-OCI host', async () => {
      const factory = jest.fn<
        SmtpPreflightTransport,
        [SmtpPreflightTransportOptions]
      >();
      const environment = smtpEnvironment();
      environment.EMAIL_SMTP_HOST = 'smtp.attacker.example.invalid';

      await expect(
        verifySmtpAccess(environment, factory),
      ).rejects.toMatchObject({ code: 'SMTP_CONFIGURATION_INVALID' });
      expect(factory).not.toHaveBeenCalled();
    });

    it('classifies auth errors without surfacing server messages', async () => {
      const verify = jest.fn<Promise<boolean>, []>().mockRejectedValue(
        Object.assign(new Error('private server response'), {
          code: 'EAUTH',
        }),
      );
      const close = jest.fn<void, []>();
      const factory = jest.fn<
        SmtpPreflightTransport,
        [SmtpPreflightTransportOptions]
      >(() => ({ verify, close }));

      await expect(
        verifySmtpAccess(smtpEnvironment(), factory),
      ).rejects.toMatchObject({ code: 'SMTP_AUTH_REJECTED' });
      expect(close).toHaveBeenCalledTimes(1);
    });
  });

  describe('file-backed credentials', () => {
    it('resolves R2 and SMTP credentials from *_FILE without copying them to process.env', () => {
      const names = [
        'APP_ENVIRONMENT',
        'R2_ACCESS_KEY_ID',
        'R2_ACCESS_KEY_ID_FILE',
        'R2_SECRET_ACCESS_KEY',
        'R2_SECRET_ACCESS_KEY_FILE',
        'EMAIL_SMTP_USER',
        'EMAIL_SMTP_USER_FILE',
        'EMAIL_SMTP_PASSWORD',
        'EMAIL_SMTP_PASSWORD_FILE',
      ];
      const previous = new Map(names.map((name) => [name, process.env[name]]));
      const directory = mkdtempSync(join(tmpdir(), 'dusema-delivery-secrets-'));
      const canaries = {
        accessKeyId: 'synthetic-r2-access-canary',
        secretAccessKey: 'synthetic-r2-secret-canary',
        smtpUser: 'synthetic-smtp-user-canary',
        smtpPassword: 'synthetic-smtp-password-canary',
      };

      try {
        process.env.APP_ENVIRONMENT = 'development';
        delete process.env.R2_ACCESS_KEY_ID;
        delete process.env.R2_SECRET_ACCESS_KEY;
        delete process.env.EMAIL_SMTP_USER;
        delete process.env.EMAIL_SMTP_PASSWORD;
        process.env.R2_ACCESS_KEY_ID_FILE = writeSecret(
          directory,
          'r2-access',
          canaries.accessKeyId,
        );
        process.env.R2_SECRET_ACCESS_KEY_FILE = writeSecret(
          directory,
          'r2-secret',
          canaries.secretAccessKey,
        );
        process.env.EMAIL_SMTP_USER_FILE = writeSecret(
          directory,
          'smtp-user',
          canaries.smtpUser,
        );
        process.env.EMAIL_SMTP_PASSWORD_FILE = writeSecret(
          directory,
          'smtp-password',
          canaries.smtpPassword,
        );

        expect(resolveR2PreflightCredentials()).toEqual({
          accessKeyId: canaries.accessKeyId,
          secretAccessKey: canaries.secretAccessKey,
        });
        expect(resolveSmtpPreflightCredentials()).toEqual({
          user: canaries.smtpUser,
          password: canaries.smtpPassword,
        });
        for (const name of [
          'R2_ACCESS_KEY_ID',
          'R2_SECRET_ACCESS_KEY',
          'EMAIL_SMTP_USER',
          'EMAIL_SMTP_PASSWORD',
        ]) {
          expect(process.env[name]).toBeUndefined();
        }
      } finally {
        rmSync(directory, { recursive: true, force: true });
        for (const [name, value] of previous) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }
    });
  });
});

function r2Environment(): NodeJS.ProcessEnv {
  return {
    R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
    R2_ACCESS_KEY_ID: 'test-access-key',
    R2_SECRET_ACCESS_KEY: 'test-secret-key',
    R2_BUCKET: 'preflight-test-bucket',
  };
}

function smtpEnvironment(): NodeJS.ProcessEnv {
  return {
    EMAIL_SMTP_HOST: 'smtp.email.sa-bogota-1.oci.oraclecloud.com',
    EMAIL_SMTP_PORT: '587',
    EMAIL_SMTP_USER: 'smtp-user',
    EMAIL_SMTP_PASSWORD: 'smtp-password',
    EMAIL_SMTP_SECURE: 'false',
    EMAIL_SMTP_REQUIRE_TLS: 'true',
    EMAIL_FROM: 'noreply@example.invalid',
  };
}

function writeSecret(directory: string, name: string, value: string): string {
  const path = join(directory, name);
  writeFileSync(path, `${value}\n`, { mode: 0o600 });
  return path;
}
