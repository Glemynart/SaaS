/* global __dirname, process */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const base = path.join(root, 'deploy/local-staging/compose.yaml');
const demoOverride = path.join(__dirname, 'compose.demo.yaml');
const validationOverride = path.join(__dirname, 'compose.validation.yaml');
const e2eDockerfile = path.join(root, 'deploy/Dockerfile.e2e');
const sha = 'a'.repeat(40);
const secretNames = [
  'db-bootstrap-password',
  'db-migrator-password',
  'db-runtime-password',
  'jwt-secret',
  'audit-signing-key',
  'smtp-user',
  'smtp-password',
];
const sourceEnv = {};
for (const name of ['PATH', 'PATHEXT', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'WINDIR']) {
  if (process.env[name]) sourceEnv[name] = process.env[name];
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function config(projectName, envFile, files, profiles = []) {
  const args = ['compose', '--project-name', projectName, '--env-file', envFile];
  for (const profile of profiles) args.push('--profile', profile);
  for (const file of files) args.push('--file', file);
  args.push('config', '--format', 'json');
  const result = spawnSync('docker', args, {
    cwd: root,
    encoding: 'utf8',
    env: sourceEnv,
    maxBuffer: 16 * 1024 * 1024,
    timeout: 30_000,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Compose config failed for ${projectName}; details suppressed.`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`Compose config output was not JSON for ${projectName}.`);
  }
}

function portsOf(service) {
  return service.ports ?? [];
}

function hostIpOf(port) {
  return port.host_ip ?? port.HostIp ?? port.hostIp ?? '';
}

function serviceNetworkNames(service) {
  if (Array.isArray(service.networks)) return service.networks;
  return Object.keys(service.networks ?? {});
}

function assertAllNetworksInternal(model, label) {
  const networks = Object.values(model.networks ?? {});
  assert(networks.length > 0, `${label} must define isolated networks.`);
  assert(
    networks.every((network) => network.internal === true),
    `${label} contains a network with external routing.`,
  );
  assert(
    networks.every((network) => !network.external),
    `${label} must own every network.`,
  );
}

function assertLoopbackPorts(model, expected, label) {
  for (const [serviceName, port] of Object.entries(expected)) {
    const service = model.services?.[serviceName];
    assert(service, `${label} is missing service ${serviceName}.`);
    const ports = portsOf(service);
    assert(ports.length === 1, `${label} must publish one expected port for ${serviceName}.`);
    assert(hostIpOf(ports[0]) === '127.0.0.1', `${label} exposes ${serviceName} outside loopback.`);
    assert(
      String(ports[0].published) === String(port.host) &&
        Number(ports[0].target) === port.container &&
        (ports[0].protocol ?? 'tcp') === 'tcp',
      `${label} has an unexpected port for ${serviceName}.`,
    );
  }

  for (const [serviceName, service] of Object.entries(model.services ?? {})) {
    if (serviceName in expected) continue;
    assert(
      portsOf(service).length === 0,
      `${label} unexpectedly publishes a port from ${serviceName}.`,
    );
  }
}

function assertNoDatabasePublish(model, label) {
  assert(portsOf(model.services?.postgres ?? {}).length === 0, `${label} publishes PostgreSQL.`);
}

function assertE2ETypesBuiltIntoImage(model, label) {
  const e2e = model.services?.e2e;
  assert(e2e, `${label} is missing Browser E2E.`);
  assert(
    !(e2e.volumes ?? []).some((mount) => mount.target === '/workspace/packages/types/dist'),
    `${label} masks the generated @saas/types build with a bind mount.`,
  );
}

function assertFileBackedRuntime(model, label, nodeEnv = 'production') {
  const api = model.services?.api;
  const env = api?.environment ?? {};
  for (const key of [
    'DATABASE_URL_FILE',
    'JWT_SECRET_FILE',
    'AUDIT_LOG_SIGNING_KEY_FILE',
    'EMAIL_SMTP_USER_FILE',
    'EMAIL_SMTP_PASSWORD_FILE',
  ]) {
    assert(
      typeof env[key] === 'string' && env[key].startsWith('/run/secrets/'),
      `${label} is missing file-backed ${key}.`,
    );
  }
  for (const key of [
    'DATABASE_URL',
    'JWT_SECRET',
    'AUDIT_LOG_SIGNING_KEY',
    'EMAIL_SMTP_USER',
    'EMAIL_SMTP_PASSWORD',
  ]) {
    assert(!(key in env), `${label} places ${key} directly in the container environment.`);
  }
  assert(env.STORAGE_PROVIDER === 'local', `${label} must use private local storage.`);
  assert(env.APP_ENVIRONMENT === 'staging', `${label} must remain staging-only.`);
  assert(env.NODE_ENV === nodeEnv, `${label} API has an unexpected Node runtime mode.`);
  assert(env.EMAIL_FAKE_STAGING_SMTP === 'true', `${label} must use only the local mail sink.`);
  assert(
    !Object.keys(env).some((key) => /^(REDIS|R2_|MATIAS_|DIAN_)/.test(key)),
    `${label} configures a disabled external integration.`,
  );
  assert(
    serviceNetworkNames(api).includes('database'),
    `${label} API is not attached to its private database network.`,
  );
  assert(
    serviceNetworkNames(api).includes('mail'),
    `${label} API is not attached to its mail-sink network.`,
  );
}

function assertLabels(model, label, owner) {
  for (const [serviceName, service] of Object.entries(model.services ?? {})) {
    const labels = service.labels ?? {};
    assert(labels['com.dusema.owner'] === owner, `${label} service ownership label is missing.`);
    assert(labels['com.dusema.source-sha'] === sha, `${label} source SHA label is missing.`);
    assert(service.privileged !== true, `${label} enables privileged mode for ${serviceName}.`);
    assert(
      service.platform === 'linux/arm64',
      `${label} is not pinned to ARM64 for ${serviceName}.`,
    );
    assert(
      !service.network_mode ||
        service.network_mode === 'none' ||
        (serviceName === 'e2e' && service.network_mode === 'service:api'),
      `${label} has an unexpected network mode for ${serviceName}.`,
    );
    for (const networkName of serviceNetworkNames(service)) {
      assert(
        networkName in (model.networks ?? {}),
        `${label} uses undeclared network ${networkName}.`,
      );
    }
    for (const mount of service.volumes ?? []) {
      if (mount.type !== 'bind') continue;
      const relative = path.relative(root, mount.source);
      assert(
        relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative),
        `${label} bind mount escapes the pinned source checkout in ${serviceName}.`,
      );
    }
  }

  for (const resource of Object.values(model.networks ?? {})) {
    const labels = resource.labels ?? {};
    assert(labels['com.dusema.owner'] === owner, `${label} network ownership label is missing.`);
    assert(
      labels['com.dusema.source-sha'] === sha,
      `${label} network source SHA label is missing.`,
    );
  }

  for (const resource of Object.values(model.volumes ?? {})) {
    const labels = resource.labels ?? {};
    assert(labels['com.dusema.owner'] === owner, `${label} volume ownership label is missing.`);
    assert(labels['com.dusema.source-sha'] === sha, `${label} volume source SHA label is missing.`);
  }
}

function writeEnv(filePath, entries) {
  fs.writeFileSync(
    filePath,
    `${Object.entries(entries)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n')}\n`,
    { mode: 0o600 },
  );
}

const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dusema-compose-contract-'));
try {
  const e2eDockerfileContents = fs.readFileSync(e2eDockerfile, 'utf8');
  assert(
    e2eDockerfileContents.includes('pnpm --filter @saas/types build'),
    'E2E image must build @saas/types from the pinned source checkout.',
  );

  const demoSecrets = path.join(temporaryRoot, 'demo-secrets');
  const validationSecrets = path.join(temporaryRoot, 'validation-secrets');
  fs.mkdirSync(demoSecrets, { mode: 0o700 });
  fs.mkdirSync(validationSecrets, { mode: 0o700 });
  for (const directory of [demoSecrets, validationSecrets]) {
    for (const name of secretNames) {
      fs.writeFileSync(path.join(directory, name), 'synthetic-contract-placeholder', {
        mode: 0o400,
      });
    }
  }

  const demoEnv = path.join(temporaryRoot, 'demo.env');
  writeEnv(demoEnv, {
    DUSEMA_SOURCE_SHA: sha,
    DUSEMA_STAGING_RESOURCE_PREFIX: 'dusema-contract-demo',
    DUSEMA_STAGING_OWNER_PATH: '/tmp/dusema-contract/demo',
    DUSEMA_STAGING_SECRETS_DIR: demoSecrets,
    DUSEMA_API_IMAGE: `dusema-contract-api:${sha}`,
    DUSEMA_WEB_IMAGE: `dusema-contract-web:${sha}`,
    DUSEMA_E2E_IMAGE: `dusema-contract-e2e:${sha}`,
    DUSEMA_EXPECTED_MIGRATIONS: '132',
    DUSEMA_STAGING_FRONTEND_SUBNET: '172.22.10.0/24',
    DUSEMA_STAGING_DATABASE_SUBNET: '172.22.11.0/24',
    DUSEMA_STAGING_MAIL_SUBNET: '172.22.12.0/24',
    DUSEMA_API_HOST_PORT: '4000',
    DUSEMA_WEB_HOST_PORT: '3310',
    DUSEMA_MAIL_SINK_PORT: '8025',
    DUSEMA_FRONTEND_URL: 'http://127.0.0.1:3310',
    DUSEMA_ALLOWED_ORIGINS: 'http://127.0.0.1:3310,http://localhost:3310',
  });

  const validationEnv = path.join(temporaryRoot, 'validation.env');
  writeEnv(validationEnv, {
    DUSEMA_SOURCE_SHA: sha,
    DUSEMA_STAGING_RESOURCE_PREFIX: 'dusema-contract-validation',
    DUSEMA_STAGING_OWNER_PATH: '/tmp/dusema-contract/validation',
    DUSEMA_STAGING_SECRETS_DIR: validationSecrets,
    DUSEMA_API_IMAGE: `dusema-contract-validation-api:${sha}`,
    DUSEMA_WEB_IMAGE: `dusema-contract-validation-web:${sha}`,
    DUSEMA_E2E_IMAGE: `dusema-contract-validation-e2e:${sha}`,
    DUSEMA_STAGING_FRONTEND_SUBNET: '172.22.20.0/24',
    DUSEMA_STAGING_DATABASE_SUBNET: '172.22.21.0/24',
    DUSEMA_STAGING_MAIL_SUBNET: '172.22.22.0/24',
    DUSEMA_API_HOST_PORT: '4010',
    DUSEMA_WEB_HOST_PORT: '3311',
    DUSEMA_MAIL_SINK_PORT: '8026',
  });

  const demo = config('dusema-contract-demo', demoEnv, [base, demoOverride], ['demo']);
  const demoAllProfiles = config(
    'dusema-contract-demo-all',
    demoEnv,
    [base, demoOverride],
    ['demo', 'validation', 'e2e'],
  );
  const demoSeed = config(
    'dusema-contract-demo-seed',
    demoEnv,
    [base, demoOverride],
    ['demo', 'demo-seed'],
  );
  const validation = config(
    'dusema-contract-validation',
    validationEnv,
    [base, validationOverride],
    ['validation', 'e2e'],
  );

  assertAllNetworksInternal(demo, 'Persistent demo');
  assertAllNetworksInternal(demoAllProfiles, 'Persistent demo with validation services modeled');
  assertAllNetworksInternal(validation, 'Disposable validation');
  assertE2ETypesBuiltIntoImage(demoAllProfiles, 'Persistent demo E2E');
  assertE2ETypesBuiltIntoImage(validation, 'Disposable validation E2E');
  assertNoDatabasePublish(demo, 'Persistent demo');
  assertNoDatabasePublish(demoAllProfiles, 'Persistent demo with validation services modeled');
  assertNoDatabasePublish(validation, 'Disposable validation');
  assertLoopbackPorts(
    demo,
    {
      api: { host: '4000', container: 4000 },
      web: { host: '3310', container: 3000 },
      'mail-sink': { host: '8025', container: 8025 },
    },
    'Persistent demo',
  );
  assertLoopbackPorts(
    validation,
    {
      api: { host: '4010', container: 4000 },
      web: { host: '3311', container: 3000 },
      'mail-sink': { host: '8026', container: 8025 },
    },
    'Disposable validation',
  );
  assertFileBackedRuntime(demo, 'Persistent demo');
  assertFileBackedRuntime(demoAllProfiles, 'Persistent demo with validation services modeled');
  assertFileBackedRuntime(validation, 'Disposable validation', 'test');
  assertLabels(demo, 'Persistent demo', 'dusema-dev-clean');
  assertLabels(
    demoAllProfiles,
    'Persistent demo with validation services modeled',
    'dusema-dev-clean',
  );
  assertLabels(validation, 'Disposable validation', 'dusema-dev-clean-validation');
  for (const serviceName of ['api', 'web', 'e2e']) {
    const demoImage = demoAllProfiles.services?.[serviceName]?.image;
    const validationImage = validation.services?.[serviceName]?.image;
    assert(
      typeof demoImage === 'string' && demoImage.includes(sha),
      `Persistent demo ${serviceName} image is not source-SHA tagged.`,
    );
    assert(
      typeof validationImage === 'string' &&
        validationImage.includes(sha) &&
        validationImage !== demoImage,
      `Disposable validation ${serviceName} image is not uniquely source-SHA tagged.`,
    );
  }
  assert(!('redis' in demo.services), 'Persistent demo unexpectedly includes Redis.');
  assert(!('redis' in validation.services), 'Disposable validation unexpectedly includes Redis.');
  assert(
    !('postgres-rls-integration' in demo.services),
    'Persistent demo can start the destructive RLS suite by default.',
  );
  assert(
    validation.services['postgres-rls-integration'],
    'Disposable validation is missing the PostgreSQL/RLS suite.',
  );
  assert(validation.services.e2e, 'Disposable validation is missing Browser E2E.');
  assert(
    !('financial-demo-seed' in demo.services),
    'Persistent demo starts synthetic financial fixtures without an explicit request.',
  );
  assert(demoSeed.services['financial-demo-seed'], 'Explicit demo seed profile is unavailable.');

  const demoNetworkNames = Object.values(demo.networks)
    .map((network) => network.name)
    .sort();
  const validationNetworkNames = Object.values(validation.networks)
    .map((network) => network.name)
    .sort();
  assert(
    demoNetworkNames.every((name) => !validationNetworkNames.includes(name)),
    'Demo and validation share a Docker network.',
  );
  const demoVolumeNames = Object.values(demo.volumes)
    .map((volume) => volume.name)
    .sort();
  const validationVolumeNames = Object.values(validation.volumes)
    .map((volume) => volume.name)
    .sort();
  assert(
    demoVolumeNames.every((name) => !validationVolumeNames.includes(name)),
    'Demo and validation share a Docker volume.',
  );

  process.stdout.write(
    'PASS: persistent and disposable Compose contracts are isolated, ARM64-pinned, file-backed, and loopback-only.\n',
  );
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Compose contract validation failed.'}\n`,
  );
  process.exitCode = 1;
} finally {
  if (path.dirname(temporaryRoot) === os.tmpdir()) {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
}
