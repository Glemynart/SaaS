import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  resolveSecretEnvironment,
  SecretFileConfigurationError,
} from './secret-files';

describe('file-backed secret configuration', () => {
  const variable = 'GOAL02_TEST_SYNTHETIC_SECRET';
  const fileVariable = `${variable}_FILE`;
  const environmentVariable = 'APP_ENVIRONMENT';
  const originalValues = new Map<string, string | undefined>();
  let directory: string;

  beforeEach(() => {
    for (const name of [variable, fileVariable, environmentVariable]) {
      originalValues.set(name, process.env[name]);
      delete process.env[name];
    }
    process.env[environmentVariable] = 'development';
    directory = mkdtempSync(join(tmpdir(), 'dusema-secret-files-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
    for (const [name, value] of originalValues) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    originalValues.clear();
  });

  it('reads a file-backed secret without copying it into process.env', () => {
    const secretPath = writeSecret('synthetic-secret-value\n');
    process.env[fileVariable] = secretPath;

    expect(resolveSecretEnvironment(variable, { required: true })).toBe(
      'synthetic-secret-value',
    );
    expect(process.env[variable]).toBeUndefined();
  });

  it('rejects a missing secret file without disclosing its path', () => {
    process.env[fileVariable] = join(directory, 'missing-secret');

    expect(() =>
      resolveSecretEnvironment(variable, { required: true }),
    ).toThrow(SecretFileConfigurationError);
    expect(() =>
      resolveSecretEnvironment(variable, { required: true }),
    ).not.toThrow(/missing-secret/u);
  });

  it('rejects empty files and files larger than the bounded read limit', () => {
    process.env[fileVariable] = writeSecret('');
    expect(() => resolveSecretEnvironment(variable)).toThrow(/invalid size/u);

    process.env[fileVariable] = writeSecret('x'.repeat(16 * 1024 + 1));
    expect(() => resolveSecretEnvironment(variable)).toThrow(/invalid size/u);
  });

  it('rejects directories and symlinks as secret files', () => {
    const childDirectory = join(directory, 'directory-secret');
    mkdirSync(childDirectory);
    process.env[fileVariable] = childDirectory;
    expect(() => resolveSecretEnvironment(variable)).toThrow(
      SecretFileConfigurationError,
    );

    const target = writeSecret('another-synthetic-secret');
    const link = join(directory, 'secret-link');
    try {
      symlinkSync(target, link);
    } catch {
      return;
    }
    process.env[fileVariable] = link;
    expect(() => resolveSecretEnvironment(variable)).toThrow(/symbolic link/u);
  });

  it('rejects invalid UTF-8 and does not echo bytes or file contents', () => {
    const marker = 'do-not-disclose-synthetic-marker';
    const file = writeSecret(Buffer.from([0xff, 0xfe]));
    process.env[fileVariable] = file;

    let message = '';
    try {
      resolveSecretEnvironment(variable);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/UTF-8/u);
    expect(message).not.toContain(marker);
  });

  it('rejects raw or ambiguous values in staging without printing the value', () => {
    const marker = 'synthetic-staging-canary';
    process.env[environmentVariable] = 'staging';
    process.env[variable] = marker;

    let message = '';
    try {
      resolveSecretEnvironment(variable);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/_FILE/u);
    expect(message).not.toContain(marker);

    process.env[variable] = marker;
    process.env[fileVariable] = writeSecret('other-synthetic-value');
    expect(() => resolveSecretEnvironment(variable)).toThrow(/_FILE/u);
  });

  it('requires an absolute file path when file-backed configuration is selected', () => {
    process.env[fileVariable] = 'relative-secret-file';
    expect(() => resolveSecretEnvironment(variable)).toThrow(/absolute/u);
  });

  it('supports legacy direct values outside staging for compatibility', () => {
    process.env[variable] = 'legacy-synthetic-value';
    expect(resolveSecretEnvironment(variable, { required: true })).toBe(
      'legacy-synthetic-value',
    );
  });

  it('rejects direct and file values configured at the same time', () => {
    process.env[variable] = 'synthetic-direct-value';
    process.env[fileVariable] = writeSecret('synthetic-file-value');
    expect(() => resolveSecretEnvironment(variable)).toThrow(/both/u);
  });

  function writeSecret(contents: string | Buffer): string {
    const secretPath = join(directory, `secret-${Date.now()}-${Math.random()}`);
    writeFileSync(secretPath, contents, { mode: 0o600 });
    return secretPath;
  }
});
