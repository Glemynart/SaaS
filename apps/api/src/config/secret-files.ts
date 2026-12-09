import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from 'node:fs';
import type { Stats } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { TextDecoder } from 'node:util';

const MAX_SECRET_BYTES = 16 * 1024;
const STRICT_SECRET_DIRECTORY = '/run/secrets/';
const fileSecretCache = new Map<string, string>();

export class SecretFileConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SecretFileConfigurationError';
  }
}

export interface ResolveSecretOptions {
  required?: boolean;
  /** Override the expected GID for a dedicated staging secret mount. */
  expectedGroupId?: number;
}

/**
 * Resolves a secret from NAME_FILE when configured, with legacy NAME support
 * for development and existing non-staging deployments. Staging must never
 * receive plaintext secrets in process.env.
 */
export function resolveSecretEnvironment(
  envName: string,
  options: ResolveSecretOptions = {},
): string | undefined {
  const fileEnvName = `${envName}_FILE`;
  const environment = process.env.APP_ENVIRONMENT;
  const strict = environment === 'staging';
  const directValue = process.env[envName];
  const configuredPath = process.env[fileEnvName];

  if (strict && directValue !== undefined) {
    throw new SecretFileConfigurationError(
      `${envName} must be supplied through ${fileEnvName} in staging.`,
    );
  }
  if (directValue !== undefined && configuredPath !== undefined) {
    throw new SecretFileConfigurationError(
      `${envName} and ${fileEnvName} cannot both be configured.`,
    );
  }

  if (configuredPath !== undefined) {
    if (!configuredPath.trim()) {
      throw new SecretFileConfigurationError(
        `${fileEnvName} must name a readable secret file.`,
      );
    }
    return readSecretFile(
      configuredPath,
      envName,
      strict,
      options.expectedGroupId,
    );
  }

  if (directValue !== undefined) {
    if (!directValue && options.required) {
      throw new SecretFileConfigurationError(`${envName} is required.`);
    }
    return directValue;
  }

  if (options.required) {
    const source = strict ? fileEnvName : envName;
    throw new SecretFileConfigurationError(`${source} is required.`);
  }
  return undefined;
}

function readSecretFile(
  filePath: string,
  envName: string,
  strict: boolean,
  expectedGroupId?: number,
): string {
  const cacheKey = strict ? `${envName}:${filePath}` : undefined;
  if (cacheKey) {
    const cached = fileSecretCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  if (strict && process.platform !== 'linux') {
    throw new SecretFileConfigurationError(
      `Strict POSIX secret-file checks for ${envName} require Linux.`,
    );
  }
  if (!isAbsolute(filePath)) {
    throw new SecretFileConfigurationError(
      `${envName} secret path must be absolute.`,
    );
  }
  if (strict) {
    const normalizedPath = resolve(filePath);
    if (!normalizedPath.startsWith(STRICT_SECRET_DIRECTORY)) {
      throw new SecretFileConfigurationError(
        `${envName} secret must be mounted below /run/secrets.`,
      );
    }
  }

  let descriptor: number | undefined;
  try {
    const existing = lstatSync(filePath);
    if (existing.isSymbolicLink()) {
      throw new SecretFileConfigurationError(
        `${envName} secret file must not be a symbolic link.`,
      );
    }

    const noFollow = fsConstants.O_NOFOLLOW;
    if (strict && noFollow === undefined) {
      throw new SecretFileConfigurationError(
        `This Linux runtime cannot enforce no-follow opens for ${envName}.`,
      );
    }
    const nonBlocking = fsConstants.O_NONBLOCK ?? 0;
    descriptor = openSync(
      filePath,
      fsConstants.O_RDONLY | (noFollow ?? 0) | nonBlocking,
    );
    const opened = fstatSync(descriptor);
    if (!opened.isFile()) {
      throw new SecretFileConfigurationError(
        `${envName} secret must be a regular file.`,
      );
    }
    if (opened.size < 1 || opened.size > MAX_SECRET_BYTES) {
      throw new SecretFileConfigurationError(
        `${envName} secret file has an invalid size.`,
      );
    }

    if (strict) validateStagingSecretMetadata(opened, envName, expectedGroupId);

    const buffer = Buffer.allocUnsafe(MAX_SECRET_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const bytesRead = readSync(
        descriptor,
        buffer,
        offset,
        buffer.length - offset,
        offset,
      );
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset !== opened.size || offset > MAX_SECRET_BYTES) {
      buffer.fill(0);
      throw new SecretFileConfigurationError(
        `${envName} secret file changed or exceeded the allowed size while reading.`,
      );
    }

    let value: string;
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(
        buffer.subarray(0, offset),
      );
    } catch {
      throw new SecretFileConfigurationError(
        `${envName} secret file is not valid UTF-8.`,
      );
    } finally {
      buffer.fill(0);
    }

    if (value.endsWith('\r\n')) value = value.slice(0, -2);
    else if (value.endsWith('\n')) value = value.slice(0, -1);
    const hasUnsupportedControls = Array.from(value).some((character) => {
      const code = character.charCodeAt(0);
      return (
        code === 0x0d ||
        code === 0x0a ||
        code === 0x7f ||
        (code >= 0x00 && code <= 0x08) ||
        code === 0x0b ||
        code === 0x0c ||
        (code >= 0x0e && code <= 0x1f)
      );
    });
    if (value.length === 0 || hasUnsupportedControls) {
      throw new SecretFileConfigurationError(
        `${envName} secret file is empty or contains unsupported control characters.`,
      );
    }

    if (cacheKey) fileSecretCache.set(cacheKey, value);
    return value;
  } catch (error) {
    if (error instanceof SecretFileConfigurationError) throw error;
    const candidateCode =
      error instanceof Error
        ? (error as NodeJS.ErrnoException).code
        : undefined;
    const code =
      typeof candidateCode === 'string' && /^[A-Z0-9_]+$/.test(candidateCode)
        ? candidateCode
        : 'READ_FAILED';
    throw new SecretFileConfigurationError(
      `${envName} secret file could not be read safely (${code}).`,
    );
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

function validateStagingSecretMetadata(
  stats: Stats,
  envName: string,
  expectedGroupId?: number,
): void {
  const expectedUid = parseExpectedId(
    process.env.STAGING_SECRET_FILE_OWNER_UID,
    'STAGING_SECRET_FILE_OWNER_UID',
    0,
  );
  const expectedGid =
    expectedGroupId ??
    parseExpectedId(
      process.env.STAGING_SECRET_FILE_GROUP_GID,
      'STAGING_SECRET_FILE_GROUP_GID',
    );
  if (!Number.isSafeInteger(expectedGid) || expectedGid < 0) {
    throw new SecretFileConfigurationError(
      'The configured expected secret group identifier is invalid.',
    );
  }
  if (
    stats.uid !== expectedUid ||
    stats.gid !== expectedGid ||
    (stats.mode & 0o7777) !== 0o440
  ) {
    throw new SecretFileConfigurationError(
      `${envName} secret file must have the configured owner/group and mode 0440.`,
    );
  }
}

function parseExpectedId(
  value: string | undefined,
  variable: string,
  defaultValue?: number,
): number {
  if (value === undefined && defaultValue !== undefined) return defaultValue;
  if (value === undefined || !/^(0|[1-9]\d{0,8})$/.test(value)) {
    throw new SecretFileConfigurationError(
      `${variable} must be a non-negative numeric identifier.`,
    );
  }
  return Number(value);
}
