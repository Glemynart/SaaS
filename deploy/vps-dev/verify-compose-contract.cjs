/* global __dirname, process */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const base = path.join(root, 'deploy/local-staging/compose.yaml');
const demoOverride = path.join(__dirname, 'compose.demo.yaml');
const externalDeliveryOverride = path.join(__dirname, 'compose.external-delivery.yaml');
const validationOverride = path.join(__dirname, 'compose.validation.yaml');
const e2eDockerfile = path.join(root, 'deploy/Dockerfile.e2e');
const demoLauncher = path.join(__dirname, 'dusema-dev.sh');
const roleBootstrap = path.join(root, 'deploy/local-staging/bootstrap-roles.cjs');
const maintenanceProvisionerScript = path.join(
  root,
  'deploy/local-staging/provision-migration-maintenance.cjs',
);
const maintenanceCommand = path.join(root, 'deploy/local-staging/migration-maintenance.cjs');
const migrationMembershipProbe = path.join(
  root,
  'deploy/local-staging/probe-migration-memberships.cjs',
);
const validationHarness = path.join(
  root,
  'deploy/local-staging/Invoke-DisbursementValidationLab.ps1',
);
const localStagingRunbook = path.join(root, 'deploy/local-staging/README.md');
const prepareUpgrade = path.join(__dirname, 'prepare-upgrade.sh');
const prepareInstance = path.join(__dirname, 'prepare-instance.sh');
const prepareE2EValidationProject = path.join(__dirname, 'prepare-e2e-validation-project.sh');
const demoVolumeIdentity = path.join(__dirname, 'demo-volume-identity.sh');
const demoVolumeSuffixes = {
  postgres_data: 'postgres-data',
  api_secrets: 'api-secrets',
  migrator_secrets: 'migrator-secrets',
  postgres_secrets: 'postgres-secrets',
  database_bootstrap_secrets: 'db-bootstrap-secrets',
  database_maintenance_secrets: 'db-maintenance-secrets',
  audit_provisioner_secrets: 'audit-provisioner-secrets',
  postgres_integration_secrets: 'postgres-integration-secrets',
  uploads: 'uploads',
};
const sha = 'a'.repeat(40);
const demoNetworkSha = 'b'.repeat(40);
const demoNetworkIdentity = path.join(__dirname, 'demo-network-identity.sh');
const secretNames = [
  'db-bootstrap-password',
  'db-migrator-password',
  'db-runtime-password',
  'db-maintenance-password',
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

function config(projectName, envFile, files, profiles = [], extraEnvFiles = []) {
  const args = ['compose', '--project-name', projectName, '--env-file', envFile];
  for (const additionalEnvFile of extraEnvFiles) {
    args.push('--env-file', additionalEnvFile);
  }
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
    const diagnostic = String(result.stderr ?? '')
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 300);
    throw new Error(
      `Compose config failed for ${projectName} (status ${result.status ?? 'spawn-error'}): ${diagnostic}`,
    );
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

function assertExternalDeliveryContract(model, secretDirectory) {
  const api = model.services?.api;
  const apiEnvironment = api?.environment ?? {};
  const apiNetworks = serviceNetworkNames(api).sort();
  const egress = model.networks?.external_egress;
  const secretSources = (service) =>
    (service?.secrets ?? [])
      .map((secret) => (typeof secret === 'string' ? secret : secret.source))
      .sort();
  const noPlaintextSecrets = (environment) =>
    !['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'EMAIL_SMTP_USER', 'EMAIL_SMTP_PASSWORD'].some(
      (name) => Object.hasOwn(environment, name),
    );

  assert(api, 'External delivery overlay is missing the Dusema API service.');
  assert(
    api.profiles?.includes('external-delivery') &&
      model.services.web?.profiles?.includes('external-delivery'),
    'External API and Web must require the explicit external-delivery Compose profile.',
  );
  assert(
    api.entrypoint?.join(' ') === 'node /opt/dusema-external-delivery-entrypoint.cjs' &&
      api.command?.join(' ') === 'apps/api/dist/src/main.js',
    'External API does not use the fixed fail-closed startup guard.',
  );
  assert(
    apiEnvironment.DUSEMA_ENVIRONMENT_ID === 'dusema-dev-clean-demo' &&
      apiEnvironment.DUSEMA_EXTERNAL_DELIVERY_CONFIRMATION === 'ENABLE_R2_AND_OCI_FOR_DUSEMA_DEV' &&
      apiEnvironment.STORAGE_PROVIDER === 'r2' &&
      apiEnvironment.REQUIRE_REAL_EMAIL === 'true' &&
      apiEnvironment.EMAIL_FAKE_STAGING_SMTP === 'false' &&
      apiEnvironment.EMAIL_SMTP_PORT === '587' &&
      apiEnvironment.EMAIL_SMTP_SECURE === 'false' &&
      apiEnvironment.EMAIL_SMTP_REQUIRE_TLS === 'true',
    'External delivery startup lacks its exact environment marker and opt-in requirements.',
  );
  assert(
    apiEnvironment.R2_ACCESS_KEY_ID_FILE === '/run/secrets/r2-access-key-id' &&
      apiEnvironment.R2_SECRET_ACCESS_KEY_FILE === '/run/secrets/r2-secret-access-key' &&
      apiEnvironment.EMAIL_SMTP_USER_FILE === '/run/secrets/oci-smtp-user' &&
      apiEnvironment.EMAIL_SMTP_PASSWORD_FILE === '/run/secrets/oci-smtp-password' &&
      noPlaintextSecrets(apiEnvironment),
    'External runtime secrets must be file-backed and absent from plaintext environment entries.',
  );
  assert(
    secretSources(api).sort().join(',') ===
      ['oci-smtp-password', 'oci-smtp-user', 'r2-access-key-id', 'r2-secret-access-key'].join(','),
    'External runtime must mount only its four file-backed provider credentials.',
  );
  for (const secretName of [
    'r2-access-key-id',
    'r2-secret-access-key',
    'oci-smtp-user',
    'oci-smtp-password',
  ]) {
    const source = model.secrets?.[secretName]?.file;
    assert(
      typeof source === 'string' &&
        path.dirname(source) === secretDirectory &&
        path.basename(source) === secretName,
      `${secretName} must come from its dedicated secret file directory.`,
    );
    if (process.platform === 'linux') {
      const mode = fs.statSync(source).mode & 0o777;
      assert(mode === 0o440, `${secretName} synthetic secret file mode must be 0440.`);
    }
  }
  assert(
    apiNetworks.join(',') === 'database,external_egress,frontend' &&
      Object.keys(api.depends_on ?? {}).join(',') === 'postgres' &&
      api.ports?.length === 1 &&
      (api.ports[0].host_ip ?? api.ports[0].hostIp) === '127.0.0.1',
    'External API must keep PostgreSQL private, avoid Mail Sink, and remain loopback-only.',
  );

  assert(
    egress &&
      egress.internal !== true &&
      egress.driver === 'bridge' &&
      egress.external !== true &&
      egress.name === 'dusema-contract-demo-external-egress' &&
      egress.labels?.['com.dusema.owner'] === 'dusema-dev-clean' &&
      egress.labels?.['com.dusema.source-sha'] === sha,
    'External egress network must be a project-owned Dusema network with a pinned identity.',
  );
  for (const serviceName of ['postgres', 'mail-sink', 'web']) {
    assert(
      !serviceNetworkNames(model.services?.[serviceName]).includes('external_egress'),
      `${serviceName} must not be attached to the external egress network.`,
    );
  }
  assert(
    serviceNetworkNames(model.services.web).sort().join(',') === 'frontend',
    'Web must remain on the private frontend network only.',
  );

  assert(
    model.networks.frontend.internal === true &&
      model.networks.database.internal === true &&
      model.networks.mail.internal === true,
    'External delivery must not change the existing internal networks.',
  );
}

function assertStandaloneDeliveryPreflight(
  model,
  { provider, serviceName, expectedSecrets, secretDirectory, sourceSha, image },
) {
  const service = model.services?.[serviceName];
  const network = model.networks?.external_egress;
  const secretSources = (serviceValue) =>
    (serviceValue?.secrets ?? [])
      .map((secret) => (typeof secret === 'string' ? secret : secret.source))
      .sort();
  const expectedEnvironmentKeys =
    provider === 'r2'
      ? [
          'APP_ENVIRONMENT',
          'NODE_ENV',
          'R2_ACCESS_KEY_ID_FILE',
          'R2_BUCKET',
          'R2_ENDPOINT',
          'R2_SECRET_ACCESS_KEY_FILE',
          'STAGING_SECRET_FILE_GROUP_GID',
          'STAGING_SECRET_FILE_OWNER_UID',
        ]
      : [
          'APP_ENVIRONMENT',
          'EMAIL_FROM',
          'EMAIL_SMTP_HOST',
          'EMAIL_SMTP_PASSWORD_FILE',
          'EMAIL_SMTP_PORT',
          'EMAIL_SMTP_REQUIRE_TLS',
          'EMAIL_SMTP_SECURE',
          'EMAIL_SMTP_USER_FILE',
          'NODE_ENV',
          'STAGING_SECRET_FILE_GROUP_GID',
          'STAGING_SECRET_FILE_OWNER_UID',
        ];
  assert(
    Object.keys(model.services ?? {}).join(',') === serviceName,
    `${serviceName} Compose file must model only its own one-shot runner.`,
  );
  assert(service, `${serviceName} one-shot runner is missing.`);
  const env = service.environment ?? {};
  assert(
    service.image === image &&
      /^[0-9a-f]{40}$/u.test(sourceSha) &&
      new RegExp(`^dusema-delivery-preflight-api:${sourceSha}-[0-9]{14}-[0-9]+$`, 'u').test(
        image,
      ) &&
      service.platform === 'linux/arm64' &&
      service.user === '1000:1000',
    `${serviceName} image, source SHA, platform, or user identity is invalid.`,
  );
  assert(
    service.entrypoint?.join(' ') === 'node apps/api/dist/src/ops/delivery-preflight-cli.js' &&
      !service.command,
    `${serviceName} must run the fixed CLI without a default operation.`,
  );
  assert(
    service.restart === 'no' &&
      service.read_only === true &&
      service.security_opt?.includes('no-new-privileges:true') &&
      service.cap_drop?.includes('ALL') &&
      !service.privileged,
    `${serviceName} restart, filesystem, or privilege restriction is invalid.`,
  );
  assert(
    Number(service.mem_limit) === 128 * 1024 * 1024,
    `${serviceName} memory limit is not 128m (normalized value: ${JSON.stringify(service.mem_limit)}).`,
  );
  assert(
    Number(service.cpus) === 0.2,
    `${serviceName} CPU limit is not 0.20 (normalized value: ${JSON.stringify(service.cpus)}).`,
  );
  assert(
    service.tmpfs?.includes('/tmp:size=16m,mode=1777'),
    `${serviceName} tmpfs is not the expected 16 MiB mount (normalized value: ${JSON.stringify(service.tmpfs)}).`,
  );
  assert(
    serviceNetworkNames(service).join(',') === 'external_egress' &&
      !(service.ports ?? []).length &&
      !(service.volumes ?? []).length &&
      Object.keys(service.depends_on ?? {}).length === 0 &&
      !service.build,
    `${serviceName} network, port, volume, dependency, or build isolation is invalid.`,
  );
  assert(
    service.logging?.driver === 'json-file' &&
      service.logging?.options?.['max-size'] === '10m' &&
      service.logging?.options?.['max-file'] === '3',
    `${serviceName} logging bounds are invalid.`,
  );
  assert(
    Object.keys(env).sort().join(',') === expectedEnvironmentKeys.join(',') &&
      env.APP_ENVIRONMENT === 'staging' &&
      env.NODE_ENV === 'production' &&
      env.STAGING_SECRET_FILE_OWNER_UID === '0' &&
      env.STAGING_SECRET_FILE_GROUP_GID === '1000' &&
      (provider !== 'r2' ||
        (env.R2_ENDPOINT === `https://${'a'.repeat(32)}.r2.cloudflarestorage.com` &&
          env.R2_BUCKET === 'dusema-contract-r2-bucket')) &&
      (provider !== 'oci' ||
        (env.EMAIL_SMTP_HOST === 'smtp.email.sa-bogota-1.oci.oraclecloud.com' &&
          env.EMAIL_SMTP_PORT === '587' &&
          env.EMAIL_SMTP_SECURE === 'false' &&
          env.EMAIL_SMTP_REQUIRE_TLS === 'true' &&
          env.EMAIL_FROM === 'no-reply@example.test')) &&
      !(provider === 'r2' && Object.keys(env).some((key) => key.startsWith('EMAIL_'))) &&
      !(provider === 'oci' && Object.keys(env).some((key) => key.startsWith('R2_'))),
    `${serviceName} must require only its provider's configuration and its standard runtime identity.`,
  );
  assert(
    secretSources(service).join(',') === [...expectedSecrets].sort().join(',') &&
      Object.keys(model.secrets ?? {})
        .sort()
        .join(',') === [...expectedSecrets].sort().join(','),
    `${serviceName} Compose file must declare only its own two credential files.`,
  );
  assert(
    network?.driver === 'bridge' && network.internal !== true && network.external !== true,
    `${serviceName} must use its own bridge egress network (normalized value: ${JSON.stringify(network)}).`,
  );
  assert(
    Object.keys(model.networks ?? {}).join(',') === 'external_egress' &&
      Object.keys(model.volumes ?? {}).length === 0,
    `${serviceName} Compose file must contain no other networks or named volumes.`,
  );
  assert(
    network.labels?.['com.dusema.owner'] === 'dusema-delivery-preflight' &&
      network.labels?.['com.dusema.source-sha'] === sourceSha &&
      network.labels?.['com.dusema.preflight.provider'] === provider,
    `${serviceName} network must carry provider-specific ownership and source identity.`,
  );
  assert(
    service.labels?.['com.dusema.owner'] === 'dusema-delivery-preflight' &&
      service.labels?.['com.dusema.source-sha'] === sourceSha &&
      service.labels?.['com.dusema.preflight.provider'] === provider,
    `${serviceName} must carry a provider-specific ownership and source identity.`,
  );
  for (const secretName of expectedSecrets) {
    const source = model.secrets?.[secretName]?.file;
    assert(
      typeof source === 'string' &&
        path.dirname(source) === secretDirectory &&
        path.basename(source) === secretName,
      `${secretName} must come from the isolated ${provider} secret directory.`,
    );
    if (process.platform === 'linux') {
      const mode = fs.statSync(source).mode & 0o777;
      assert(mode === 0o440, `${secretName} synthetic secret file mode must be 0440.`);
    }
  }
}

function assertLabels(model, label, owner, networkSourceSha = sha) {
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
      labels['com.dusema.source-sha'] === networkSourceSha,
      `${label} network source SHA label is missing.`,
    );
  }

  for (const resource of Object.values(model.volumes ?? {})) {
    if (resource.external === true) continue;
    const labels = resource.labels ?? {};
    assert(labels['com.dusema.owner'] === owner, `${label} volume ownership label is missing.`);
    assert(labels['com.dusema.source-sha'] === sha, `${label} volume source SHA label is missing.`);
  }
}

function assertPersistentDemoVolumes(model, label, prefix, requireCompleteInventory = false) {
  const volumes = model.volumes ?? {};
  const inventory = Object.keys(volumes).sort();
  const expectedInventory = Object.keys(demoVolumeSuffixes).sort();
  assert(
    inventory.every((logicalName) => expectedInventory.includes(logicalName)) &&
      (!requireCompleteInventory || inventory.join(',') === expectedInventory.join(',')),
    `${label} volume inventory changed unexpectedly: ${inventory.join(',')}.`,
  );
  for (const logicalName of inventory) {
    const suffix = demoVolumeSuffixes[logicalName];
    const volume = volumes[logicalName];
    assert(
      volume.external === true,
      `${label} volume ${logicalName} must be external and lifecycle-independent.`,
    );
    assert(
      volume.name === `${prefix}-${suffix}`,
      `${label} volume ${logicalName} must reference its exact stable resource name.`,
    );
    assert(
      !('labels' in volume) && !('driver_opts' in volume) && !('driver' in volume),
      `${label} external volume ${logicalName} must not carry Compose-managed resource configuration.`,
    );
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
  const demoLauncherContents = fs.readFileSync(demoLauncher, 'utf8');
  const normalizedDemoLauncherContents = demoLauncherContents.replace(/\r\n/gu, '\n');
  const initializeDemoStart = normalizedDemoLauncherContents.indexOf('initialize_demo() {');
  const initializeDemoEnd = normalizedDemoLauncherContents.indexOf(
    '\n}\n\ndemo_value()',
    initializeDemoStart,
  );
  const initializeDemoContents = normalizedDemoLauncherContents.slice(
    initializeDemoStart,
    initializeDemoEnd,
  );
  const roleBootstrapContents = fs.readFileSync(roleBootstrap, 'utf8');
  const maintenanceProvisionerContents = fs.readFileSync(maintenanceProvisionerScript, 'utf8');
  const maintenanceCommandContents = fs.readFileSync(maintenanceCommand, 'utf8');
  const migrationProbeContents = fs.readFileSync(migrationMembershipProbe, 'utf8');
  const validationHarnessContents = fs.readFileSync(validationHarness, 'utf8');
  const localStagingRunbookContents = fs.readFileSync(localStagingRunbook, 'utf8');
  const prepareUpgradeContents = fs.readFileSync(prepareUpgrade, 'utf8');
  const prepareInstanceContents = fs.readFileSync(prepareInstance, 'utf8');
  const prepareE2EValidationContents = fs.readFileSync(prepareE2EValidationProject, 'utf8');
  const demoNetworkIdentityContents = fs.readFileSync(demoNetworkIdentity, 'utf8');
  const demoVolumeIdentityContents = fs.readFileSync(demoVolumeIdentity, 'utf8');
  assert(
    e2eDockerfileContents.includes('pnpm --filter @saas/types build'),
    'E2E image must build @saas/types from the pinned source checkout.',
  );
  assert(
    !/"\$\{DEMO\[@\]\}"\s+start\b/u.test(demoLauncherContents) &&
      demoLauncherContents.includes('docker start "$id"') &&
      demoLauncherContents.includes(
        '--profile operations run --rm --no-deps --pull never verify-runtime-role',
      ) &&
      demoLauncherContents.includes(
        '--profile operations --profile demo-seed run --rm --no-deps --pull never',
      ) &&
      demoLauncherContents.includes('initialize_demo') &&
      demoLauncherContents.includes('up --detach --no-deps --no-build --pull never api'),
    'Daily demo start must start only validated runtime containers, and one-time initialization must be a separate command.',
  );
  assert(
    demoLauncherContents.includes('acquire_lifecycle_lock()') &&
      demoLauncherContents.includes('flock -n "$lifecycle_lock_fd"') &&
      demoLauncherContents.includes(
        'initialize|start|stop|recover-migration-memberships|upgrade-schema|seed',
      ),
    'Mutating Dusema lifecycle operations must be serialized by the owner-scoped host lock.',
  );
  assert(
    demoLauncherContents.includes('recover-migration-memberships') &&
      demoLauncherContents.includes(
        '--profile operations run --rm --no-deps --pull never migration-maintenance',
      ) &&
      demoLauncherContents.includes('migration-membership-probe') &&
      demoLauncherContents.includes('trap upgrade_cleanup EXIT') &&
      demoLauncherContents.includes('migration_memberships=none'),
    'The VPS update path must recover residual grants, probe privileges, and revoke on all shell exits.',
  );
  assert(
    roleBootstrapContents.includes(
      'CREATE ROLE dusema_db_maintenance LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE',
    ) &&
      /CREATE ROLE dusema_migration_membership_broker\s+NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE/u.test(
        roleBootstrapContents,
      ) &&
      roleBootstrapContents.includes(
        'GRANT saas_audit_log_function_owner TO staging_migrator WITH ADMIN FALSE, SET TRUE, INHERIT FALSE',
      ) &&
      roleBootstrapContents.includes(
        'GRANT saas_fiscal_snapshot_function_owner TO staging_migrator WITH ADMIN FALSE, SET TRUE, INHERIT FALSE',
      ) &&
      !roleBootstrapContents.includes('TO dusema_migration_membership_broker WITH ADMIN TRUE') &&
      maintenanceProvisionerContents.includes(
        'GRANT saas_audit_log_function_owner TO dusema_migration_membership_broker WITH ADMIN TRUE, SET FALSE, INHERIT FALSE',
      ) &&
      maintenanceProvisionerContents.includes(
        'REVOKE saas_audit_log_function_owner FROM staging_migrator GRANTED BY staging_bootstrap RESTRICT',
      ) &&
      maintenanceProvisionerContents.includes('WITH ADMIN FALSE, SET TRUE, INHERIT FALSE'),
    'Initial bootstrap must grant only SET-only migrator membership; maintenance ADMIN membership must be activated after initial migrations.',
  );
  assert(
    maintenanceProvisionerContents.includes('SECURITY DEFINER') &&
      maintenanceProvisionerContents.includes('SET search_path = pg_catalog') &&
      maintenanceProvisionerContents.includes('RETURNS boolean') &&
      maintenanceProvisionerContents.includes(
        'GRANTED BY dusema_migration_membership_broker RESTRICT',
      ) &&
      maintenanceProvisionerContents.includes('WITH ADMIN FALSE, SET TRUE, INHERIT FALSE'),
    'Maintenance routines are not fixed-path security-definer functions with exact grant/revoke behavior.',
  );
  assert(
    maintenanceCommandContents.includes("new Set(['status', 'grant', 'revoke'])") &&
      maintenanceCommandContents.includes('STAGING_DB_MAINTENANCE_PASSWORD') &&
      maintenanceCommandContents.includes('AS succeeded') &&
      !maintenanceCommandContents.includes('STAGING_DB_BOOTSTRAP_PASSWORD') &&
      migrationProbeContents.includes('SET LOCAL ROLE') &&
      migrationProbeContents.includes('ADMIN TRUE'),
    'Maintenance operations do not use their dedicated credential or the migrator least-privilege probe.',
  );
  const migrationRecoveryStart = validationHarnessContents.indexOf(
    'function Invoke-DisposableMigrationWithRecovery',
  );
  const migrationRecoveryEnd = validationHarnessContents.indexOf(
    'function Assert-NoTemporaryMemberships',
    migrationRecoveryStart,
  );
  const migrationRecoveryBody = validationHarnessContents.slice(
    migrationRecoveryStart,
    migrationRecoveryEnd,
  );
  const migrationGrantIndex = migrationRecoveryBody.indexOf('-Action grant');
  const migrationFinallyIndex = migrationRecoveryBody.indexOf('finally');
  const migrationRevokeIndex = migrationRecoveryBody.indexOf('-Action revoke');
  assert(
    validationHarnessContents.includes('20261209110000_grant_tax_capability_helper_to_runtime') &&
      validationHarnessContents.includes(
        'immediate parent of the exact blocked migration commit',
      ) &&
      validationHarnessContents.includes('git -C $repositoryRoot archive --format=tar') &&
      migrationGrantIndex >= 0 &&
      migrationFinallyIndex > migrationGrantIndex &&
      migrationRevokeIndex > migrationFinallyIndex &&
      migrationRecoveryBody.includes('Assert-NoTemporaryMemberships') &&
      validationHarnessContents.includes('Invoke-ComposeExpectedFailure') &&
      validationHarnessContents.includes("'resume-validation'") &&
      validationHarnessContents.includes('function Assert-ResumableLab') &&
      validationHarnessContents.includes('-ForceRecreate') &&
      validationHarnessContents.includes('docker stop --time 10 $postgresName') &&
      validationHarnessContents.includes('Assert-TemporaryMembershipsPresent') &&
      validationHarnessContents.includes('Invoke-StartExactPostgres') &&
      validationHarnessContents.includes('verify-staging-persistence.cjs') &&
      localStagingRunbookContents.includes('run-maintenance-cycle') &&
      localStagingRunbookContents.includes('-InitialMigrationBaselineSha'),
    'The disposable harness must test the real pending migration, finally/recovery revocation, exact database interruption, and data/runtime persistence.',
  );
  assert(
    prepareUpgradeContents.includes('git -C "$SOURCE" status --porcelain') &&
      prepareUpgradeContents.includes('dusema_verify_demo_networks') &&
      prepareUpgradeContents.includes('replacement["DUSEMA_NETWORK_SOURCE_SHA"] = network_sha') &&
      !prepareUpgradeContents.includes('replacement["DUSEMA_NETWORK_SOURCE_SHA"] = sha') &&
      prepareUpgradeContents.includes('mv -f -- "$temporary" "$CONFIG"') &&
      !prepareUpgradeContents.includes('git -C "$SOURCE" pull') &&
      prepareUpgradeContents.includes('dusema_verify_demo_volumes') &&
      prepareInstanceContents.includes('DUSEMA_NETWORK_SOURCE_SHA=$SHA') &&
      prepareE2EValidationContents.includes('DUSEMA_NETWORK_SOURCE_SHA=$SHA'),
    'Upgrade preparation must verify existing networks and volumes, preserve their creation identities, require a clean source, and update only its configuration atomically.',
  );
  assert(
    demoNetworkIdentityContents.includes('docker network inspect') &&
      demoNetworkIdentityContents.includes('com.dusema.owner') &&
      demoNetworkIdentityContents.includes('com.dusema.source-sha') &&
      demoNetworkIdentityContents.includes('com.docker.compose.project') &&
      demoNetworkIdentityContents.includes('com.docker.compose.network') &&
      demoNetworkIdentityContents.includes('com.dusema.staging.owner-path') &&
      demoNetworkIdentityContents.includes('actual_internal" == true') &&
      demoNetworkIdentityContents.includes('actual_driver" == bridge') &&
      demoNetworkIdentityContents.includes('docker inspect --format') &&
      demoLauncherContents.includes('assert_demo_networks') &&
      initializeDemoStart >= 0 &&
      initializeDemoEnd > initializeDemoStart &&
      initializeDemoContents.includes('assert_pinned_source "$source_sha"') &&
      initializeDemoContents.includes('assert_demo_networks') &&
      demoLauncherContents.includes('dusema_verify_demo_networks') &&
      /maintenance_action\(\)\s*\{\s*local action="\$1"\s*assert_demo_networks/u.test(
        demoLauncherContents,
      ) &&
      /assert_pinned_source "\$source_sha"\s*assert_demo_networks/u.test(demoLauncherContents),
    'Persistent demo network operations must fail closed on any ownership or isolation mismatch.',
  );
  assert(
    demoVolumeIdentityContents.includes('docker volume inspect') &&
      demoVolumeIdentityContents.includes('docker ps --all --quiet --filter') &&
      demoVolumeIdentityContents.includes('com.dusema.owner') &&
      demoVolumeIdentityContents.includes('com.dusema.staging.owner-path') &&
      demoVolumeIdentityContents.includes('com.docker.compose.project') &&
      demoVolumeIdentityContents.includes('com.docker.compose.volume') &&
      !demoVolumeIdentityContents.includes('com.dusema.source-sha') &&
      demoLauncherContents.includes('dusema_verify_demo_volumes') &&
      demoLauncherContents.includes('dusema_create_demo_volumes'),
    'Persistent Dusema volumes must be verified by ownership and consumers, independent of release SHAs.',
  );
  const vpsRunbookContents = fs.readFileSync(path.join(__dirname, 'README.md'), 'utf8');
  assert(
    vpsRunbookContents.includes('La primera instalación tiene un ciclo separado') &&
      vpsRunbookContents.includes(
        'Las actualizaciones posteriores usan exclusivamente el perfil `operations`',
      ) &&
      vpsRunbookContents.includes('git checkout --detach "$SHA"') &&
      vpsRunbookContents.includes('`detached HEAD`') &&
      !vpsRunbookContents.includes('branch --show-current)" = main') &&
      !vpsRunbookContents.includes('merge --ff-only "$SHA"') &&
      !vpsRunbookContents.includes(
        'La instalación nueva y las actualizaciones usan el mismo ciclo',
      ),
    'The operator runbook must distinguish bootstrap from maintenance upgrades and pin releases on clean detached HEADs.',
  );

  const demoSecrets = path.join(temporaryRoot, 'demo-secrets');
  const validationSecrets = path.join(temporaryRoot, 'validation-secrets');
  const externalDeliverySecrets = path.join(temporaryRoot, 'external-delivery-secrets');
  const r2PreflightSecrets = path.join(temporaryRoot, 'r2-preflight-secrets');
  const ociPreflightSecrets = path.join(temporaryRoot, 'oci-preflight-secrets');
  fs.mkdirSync(demoSecrets, { mode: 0o700 });
  fs.mkdirSync(validationSecrets, { mode: 0o700 });
  fs.mkdirSync(externalDeliverySecrets, { mode: 0o700 });
  fs.mkdirSync(r2PreflightSecrets, { mode: 0o700 });
  fs.mkdirSync(ociPreflightSecrets, { mode: 0o700 });
  for (const directory of [demoSecrets, validationSecrets]) {
    for (const name of secretNames) {
      fs.writeFileSync(path.join(directory, name), 'synthetic-contract-placeholder', {
        mode: 0o400,
      });
    }
  }
  fs.writeFileSync(
    path.join(validationSecrets, 'db-e2e-fixture-password'),
    'synthetic-e2e-fixture-password',
    { mode: 0o400 },
  );
  for (const name of [
    'r2-access-key-id',
    'r2-secret-access-key',
    'oci-smtp-user',
    'oci-smtp-password',
  ]) {
    fs.writeFileSync(path.join(externalDeliverySecrets, name), 'synthetic-only-placeholder', {
      mode: 0o440,
    });
  }
  for (const name of ['r2-access-key-id', 'r2-secret-access-key']) {
    fs.writeFileSync(path.join(r2PreflightSecrets, name), 'synthetic-r2-placeholder', {
      mode: 0o440,
    });
  }
  for (const name of ['oci-smtp-user', 'oci-smtp-password']) {
    fs.writeFileSync(path.join(ociPreflightSecrets, name), 'synthetic-oci-placeholder', {
      mode: 0o440,
    });
  }

  const demoEnv = path.join(temporaryRoot, 'demo.env');
  writeEnv(demoEnv, {
    DUSEMA_SOURCE_SHA: sha,
    DUSEMA_NETWORK_SOURCE_SHA: demoNetworkSha,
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
    DUSEMA_NETWORK_SOURCE_SHA: sha,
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

  const externalDeliveryEnv = path.join(temporaryRoot, 'external-delivery.env');
  writeEnv(externalDeliveryEnv, {
    DUSEMA_EXTERNAL_SECRETS_DIR: externalDeliverySecrets,
    DUSEMA_R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
    DUSEMA_R2_BUCKET: 'dusema-contract-private-bucket',
    DUSEMA_EXTERNAL_EMAIL_FROM: 'no-reply@example.test',
    DUSEMA_OCI_SMTP_HOST: 'smtp.email.sa-bogota-1.oci.oraclecloud.com',
    DUSEMA_EXTERNAL_DELIVERY_CONFIRMATION: 'ENABLE_R2_AND_OCI_FOR_DUSEMA_DEV',
    DUSEMA_EXTERNAL_EGRESS_NETWORK_SOURCE_SHA: sha,
  });

  const r2PreflightEnv = path.join(temporaryRoot, 'r2-preflight.env');
  writeEnv(r2PreflightEnv, {
    DUSEMA_PREFLIGHT_SHA: sha,
    DUSEMA_PREFLIGHT_IMAGE: `dusema-delivery-preflight-api:${sha}-20261214235959-12345`,
    DUSEMA_R2_PREFLIGHT_SECRETS_DIR: r2PreflightSecrets,
    DUSEMA_R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
    DUSEMA_R2_BUCKET: 'dusema-contract-r2-bucket',
  });

  const ociPreflightEnv = path.join(temporaryRoot, 'oci-preflight.env');
  writeEnv(ociPreflightEnv, {
    DUSEMA_PREFLIGHT_SHA: sha,
    DUSEMA_PREFLIGHT_IMAGE: `dusema-delivery-preflight-api:${sha}-20261214235959-12345`,
    DUSEMA_OCI_PREFLIGHT_SECRETS_DIR: ociPreflightSecrets,
    DUSEMA_EXTERNAL_EMAIL_FROM: 'no-reply@example.test',
    DUSEMA_OCI_SMTP_HOST: 'smtp.email.sa-bogota-1.oci.oraclecloud.com',
  });

  const demo = config('dusema-contract-demo', demoEnv, [base, demoOverride], ['demo']);
  const demoAllProfiles = config(
    'dusema-contract-demo-all',
    demoEnv,
    [base, demoOverride],
    ['demo', 'validation', 'e2e', 'initialize', 'operations'],
  );
  const demoSeed = config(
    'dusema-contract-demo-seed',
    demoEnv,
    [base, demoOverride],
    ['demo', 'demo-seed', 'operations'],
  );
  const validation = config(
    'dusema-contract-validation',
    validationEnv,
    [base, validationOverride],
    ['initialize', 'validation', 'e2e'],
  );
  const externalDelivery = config(
    'dusema-contract-demo-external-delivery',
    demoEnv,
    [base, demoOverride, externalDeliveryOverride],
    ['external-delivery'],
    [externalDeliveryEnv],
  );
  const externalDeliveryDefault = config(
    'dusema-contract-demo-external-default',
    demoEnv,
    [base, demoOverride, externalDeliveryOverride],
    [],
    [externalDeliveryEnv],
  );
  const r2Preflight = config('dusema-contract-preflight-r2', r2PreflightEnv, [
    path.join(__dirname, 'compose.delivery-preflight-r2.yaml'),
  ]);
  const ociPreflight = config('dusema-contract-preflight-oci', ociPreflightEnv, [
    path.join(__dirname, 'compose.delivery-preflight-oci.yaml'),
  ]);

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
  assertExternalDeliveryContract(externalDelivery, externalDeliverySecrets);
  assertStandaloneDeliveryPreflight(r2Preflight, {
    provider: 'r2',
    serviceName: 'delivery-preflight-r2',
    expectedSecrets: ['r2-access-key-id', 'r2-secret-access-key'],
    secretDirectory: r2PreflightSecrets,
    sourceSha: sha,
    image: `dusema-delivery-preflight-api:${sha}-20261214235959-12345`,
  });
  assertStandaloneDeliveryPreflight(ociPreflight, {
    provider: 'oci',
    serviceName: 'delivery-preflight-oci',
    expectedSecrets: ['oci-smtp-user', 'oci-smtp-password'],
    secretDirectory: ociPreflightSecrets,
    sourceSha: sha,
    image: `dusema-delivery-preflight-api:${sha}-20261214235959-12345`,
  });
  assert(
    !externalDeliveryDefault.services.api &&
      !externalDeliveryDefault.services.web &&
      !externalDeliveryDefault.networks?.external_egress &&
      Object.values(externalDeliveryDefault.networks ?? {}).every(
        (network) => network.internal === true,
      ),
    'Loading the external overlay without its activation profile must not start runtime/API Web or create egress configuration.',
  );
  const maintenance = demoAllProfiles.services?.['migration-maintenance'];
  const maintenanceProvisionerService =
    demoAllProfiles.services?.['migration-maintenance-provisioner'];
  const membershipGrantService = demoAllProfiles.services?.['migration-membership-grant'];
  const membershipRevokerService = demoAllProfiles.services?.['revoke-migrator-function-owner'];
  const bootstrap = demoAllProfiles.services?.['database-role-bootstrap'];
  const migrator = demoAllProfiles.services?.migrator;
  const initialMigrator = demoAllProfiles.services?.['initial-migrator'];
  const runtimeApi = demoAllProfiles.services?.api;
  const runtimeDependencies = Object.keys(runtimeApi?.depends_on ?? {}).sort();
  assert(
    !demoAllProfiles.services?.postgres?.depends_on?.['secret-materializer'] &&
      runtimeDependencies.join(',') === 'mail-sink,postgres' &&
      !demo.services?.['finalize-demo-bootstrap'] &&
      !demo.services?.['verify-runtime-role'] &&
      demoAllProfiles.services?.['finalize-demo-bootstrap']?.profiles?.includes('initialize') &&
      demoAllProfiles.services?.['verify-runtime-role']?.profiles?.includes('operations'),
    'Normal demo start can reactivate bootstrap or provisioning one-shots, or skips the explicit initialization/operations profile boundary.',
  );
  assert(
    maintenance?.profiles?.includes('operations') &&
      maintenance.user === '1000:1007' &&
      maintenance.environment?.STAGING_DB_MAINTENANCE_PASSWORD_FILE ===
        '/run/secrets/database-maintenance-password' &&
      maintenance.environment?.STAGING_SECRET_FILE_GROUP_GID === '1007',
    'Migration maintenance is not an operations-only, file-backed dedicated identity.',
  );
  assert(
    serviceNetworkNames(maintenance).includes('database') &&
      !(maintenance.ports ?? []).length &&
      maintenance.read_only === true &&
      maintenance.security_opt?.includes('no-new-privileges:true') &&
      maintenance.cap_drop?.includes('ALL'),
    'Migration maintenance has an unexpected network or container privilege.',
  );
  assert(
    (maintenance.volumes ?? []).some(
      (mount) =>
        mount.source === 'database_maintenance_secrets' &&
        mount.target === '/run/secrets' &&
        mount.read_only,
    ) &&
      !(maintenance.volumes ?? []).some(
        (mount) => mount.source === 'database_bootstrap_secrets' || mount.source === 'api_secrets',
      ),
    'Migration maintenance can read credentials beyond its dedicated secret volume.',
  );
  assert(
    bootstrap.environment?.STAGING_DB_BOOTSTRAP_PASSWORD_FILE ===
      '/run/secrets/bootstrap/db-bootstrap-password' &&
      bootstrap.environment?.STAGING_DB_MIGRATOR_PASSWORD_FILE ===
        '/run/secrets/bootstrap/db-migrator-password' &&
      bootstrap.environment?.STAGING_DB_RUNTIME_PASSWORD_FILE ===
        '/run/secrets/bootstrap/db-runtime-password' &&
      bootstrap.environment?.STAGING_DB_MAINTENANCE_PASSWORD_FILE ===
        '/run/secrets/maintenance/database-maintenance-password' &&
      bootstrap.group_add?.includes('1007') &&
      (bootstrap.volumes ?? []).some(
        (mount) =>
          mount.source === 'database_bootstrap_secrets' &&
          mount.target === '/run/secrets/bootstrap' &&
          mount.read_only,
      ) &&
      (bootstrap.volumes ?? []).some(
        (mount) =>
          mount.source === 'database_maintenance_secrets' &&
          mount.target === '/run/secrets/maintenance' &&
          mount.read_only,
      ),
    'Bootstrap cannot provision the dedicated maintenance login from its isolated read-only mount.',
  );
  assert(
    bootstrap.profiles?.includes('initialize') &&
      demoAllProfiles.services?.['secret-materializer']?.profiles?.includes('initialize') &&
      maintenanceProvisionerService?.profiles?.includes('initialize') &&
      maintenanceProvisionerService?.depends_on?.['audit-key-provisioner']?.condition ===
        'service_completed_successfully' &&
      membershipGrantService?.profiles?.includes('operations') &&
      membershipGrantService?.command?.includes('grant') &&
      membershipGrantService?.user === '1000:1007' &&
      membershipGrantService?.environment?.STAGING_DB_MAINTENANCE_PASSWORD_FILE ===
        '/run/secrets/database-maintenance-password' &&
      !migrator?.depends_on?.['migration-membership-grant'] &&
      !migrator?.depends_on?.['migration-maintenance-provisioner'] &&
      migrator?.profiles?.includes('operations') &&
      initialMigrator?.profiles?.includes('initialize') &&
      initialMigrator?.depends_on?.['database-role-bootstrap']?.condition ===
        'service_completed_successfully' &&
      demoAllProfiles.services?.['migration-membership-probe']?.profiles?.includes('operations') &&
      demoAllProfiles.services?.['initial-migration-membership-probe']?.profiles?.includes(
        'initialize',
      ) &&
      demoAllProfiles.services?.['initial-migration-membership-probe']?.depends_on?.[
        'initial-migrator'
      ]?.condition === 'service_completed_successfully' &&
      demoAllProfiles.services?.['audit-key-provisioner']?.depends_on?.[
        'initial-migration-membership-probe'
      ]?.condition === 'service_completed_successfully' &&
      membershipRevokerService?.depends_on?.['migration-maintenance-provisioner']?.condition ===
        'service_completed_successfully',
    'Initial-install and operational migrators are not isolated from each other or the bootstrap sequence.',
  );
  assert(
    membershipRevokerService?.command?.includes('revoke') &&
      membershipRevokerService?.user === '1000:1007' &&
      membershipRevokerService?.environment?.STAGING_DB_MAINTENANCE_PASSWORD_FILE ===
        '/run/secrets/database-maintenance-password' &&
      (membershipRevokerService?.volumes ?? []).some(
        (mount) => mount.source === 'database_maintenance_secrets' && mount.read_only,
      ) &&
      !(membershipRevokerService?.volumes ?? []).some(
        (mount) => mount.source === 'database_bootstrap_secrets',
      ),
    'Initial-install membership revocation does not use the restricted maintenance identity.',
  );
  assert(
    !(migrator.volumes ?? []).some((mount) => mount.source === 'database_maintenance_secrets') &&
      !(demoAllProfiles.services.api.volumes ?? []).some(
        (mount) => mount.source === 'database_maintenance_secrets',
      ) &&
      !(demoAllProfiles.services.web.volumes ?? []).some(
        (mount) => mount.source === 'database_maintenance_secrets',
      ) &&
      !(demoAllProfiles.services.e2e?.volumes ?? []).some(
        (mount) => mount.source === 'database_maintenance_secrets',
      ) &&
      !/(ADMIN|CREATEROLE|SUPERUSER)/u.test(JSON.stringify(migrator.environment ?? {})),
    'The maintenance credential is exposed to a runtime/migrator service or the migrator receives elevated role controls.',
  );
  const maintenanceVolumeConsumers = Object.entries(demoAllProfiles.services ?? {}).flatMap(
    ([serviceName, service]) =>
      (service.volumes ?? [])
        .filter((mount) => mount.source === 'database_maintenance_secrets')
        .map((mount) => ({ serviceName, mount })),
  );
  assert(
    maintenanceVolumeConsumers.length === 5 &&
      maintenanceVolumeConsumers.some(
        ({ serviceName, mount }) =>
          serviceName === 'secret-materializer' && mount.target === '/out/database-maintenance',
      ) &&
      maintenanceVolumeConsumers.some(
        ({ serviceName, mount }) =>
          serviceName === 'database-role-bootstrap' &&
          mount.target === '/run/secrets/maintenance' &&
          mount.read_only,
      ) &&
      maintenanceVolumeConsumers.some(
        ({ serviceName, mount }) =>
          serviceName === 'migration-maintenance' &&
          mount.target === '/run/secrets' &&
          mount.read_only,
      ) &&
      maintenanceVolumeConsumers.some(
        ({ serviceName, mount }) =>
          serviceName === 'migration-membership-grant' &&
          mount.target === '/run/secrets' &&
          mount.read_only,
      ) &&
      maintenanceVolumeConsumers.some(
        ({ serviceName, mount }) =>
          serviceName === 'revoke-migrator-function-owner' &&
          mount.target === '/run/secrets' &&
          mount.read_only,
      ),
    'The maintenance secret volume is mounted outside its five explicit provisioning/operation consumers.',
  );
  assertLabels(demo, 'Persistent demo', 'dusema-dev-clean', demoNetworkSha);
  assertPersistentDemoVolumes(demo, 'Persistent demo', 'dusema-contract-demo');
  assertLabels(
    demoAllProfiles,
    'Persistent demo with validation services modeled',
    'dusema-dev-clean',
    demoNetworkSha,
  );
  assertPersistentDemoVolumes(
    demoAllProfiles,
    'Persistent demo with validation services modeled',
    'dusema-contract-demo',
    true,
  );
  assertLabels(validation, 'Disposable validation', 'dusema-dev-clean-validation', sha);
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
    !('e2e-fixture-role-provisioner' in demo.services),
    'Persistent demo can provision the validation-only E2E role.',
  );
  assert(
    !('H2_FIXTURE_DATABASE_URL' in (demo.services.e2e?.environment ?? {})) &&
      !('H2_FIXTURE_DATABASE_URL_FILE' in (demo.services.e2e?.environment ?? {})),
    'Persistent demo exposes the validation E2E fixture identity.',
  );
  assert(
    !('STAGING_E2E_FIXTURE_ENABLED' in (demo.services['secret-materializer']?.environment ?? {})),
    'Persistent demo enables E2E fixture materialization.',
  );
  assert(
    !Object.values(demo.services['secret-materializer']?.secrets ?? {}).some(
      (secret) => secret.source === 'db_e2e_fixture_password',
    ),
    'Persistent demo receives the validation-only E2E fixture password.',
  );
  assert(
    validation.services['secret-materializer']?.environment?.STAGING_E2E_FIXTURE_ENABLED === 'true',
    'Disposable validation does not explicitly enable E2E fixture materialization.',
  );
  assert(
    validation.services['e2e-fixture-role-provisioner']?.profiles?.includes('validation'),
    'E2E fixture identity provisioning is not validation-profile-only.',
  );
  assert(
    validation.services['verify-runtime-role']?.profiles?.includes('validation') &&
      validation.services['api']?.depends_on?.['verify-runtime-role']?.condition ===
        'service_completed_successfully',
    'Disposable validation can start API without verifying the restricted runtime identity.',
  );
  assert(
    validation.services['verify-runtime-role']?.user === '1000:1000' &&
      validation.services['verify-runtime-role']?.environment?.DATABASE_URL_FILE ===
        '/run/secrets/database-url' &&
      !(validation.services['verify-runtime-role']?.volumes ?? []).some(
        (mount) => mount.source === 'database_bootstrap_secrets',
      ),
    'Disposable runtime-role verification does not use only the runtime secret volume and identity.',
  );
  assert(
    validation.services['e2e-fixture-role-provisioner']?.user === '1000:1006',
    'E2E fixture identity provisioning does not use its restricted bootstrap consumer UID/GID.',
  );
  assert(
    validation.services['e2e-fixture-role-provisioner']?.environment
      ?.STAGING_DB_E2E_FIXTURE_PASSWORD_FILE === '/run/secrets/db-e2e-fixture-password',
    'E2E fixture role provisioning is missing its isolated file-backed password input.',
  );
  assert(
    !(validation.services['e2e-fixture-role-provisioner']?.volumes ?? []).some(
      (mount) => mount.source === 'database_bootstrap_secrets',
    ) &&
      (validation.services['e2e-fixture-role-provisioner']?.volumes ?? []).some(
        (mount) =>
          mount.source === 'e2e_fixture_provisioner_secrets' &&
          mount.target === '/run/secrets' &&
          mount.read_only,
      ),
    'E2E fixture provisioner can read unrelated bootstrap, migrator, or runtime credentials.',
  );
  assert(
    validation.services['finalize-database-bootstrap']?.depends_on?.['e2e-fixture-role-provisioner']
      ?.condition === 'service_completed_successfully',
    'Bootstrap finalization can run before the validation fixture role is provisioned.',
  );
  const e2eEnvironment = validation.services.e2e?.environment ?? {};
  assert(
    e2eEnvironment.H2_FIXTURE_DATABASE_URL_FILE === '/run/e2e-fixture/database-url' &&
      !('H2_FIXTURE_DATABASE_URL' in e2eEnvironment),
    'Disposable validation passes raw fixture credentials through Compose environment.',
  );
  assert(
    validation.services.e2e?.group_add?.includes('1005') &&
      (validation.services.e2e?.volumes ?? []).some(
        (mount) =>
          mount.source === 'e2e_fixture_secrets' &&
          mount.target === '/run/e2e-fixture' &&
          mount.read_only,
      ),
    'Disposable E2E runner lacks a read-only mount for the dedicated fixture identity.',
  );
  assert(
    validation.volumes?.e2e_fixture_secrets?.name?.startsWith('dusema-contract-validation-') &&
      validation.volumes.e2e_fixture_secrets.name.endsWith('-e2e-fixture-secrets'),
    'Disposable validation fixture secret volume does not have a unique validation owner name.',
  );
  assert(
    path.basename(validation.secrets?.db_e2e_fixture_password?.file ?? '') ===
      'db-e2e-fixture-password',
    'Disposable validation fixture password is not sourced from its dedicated secret file.',
  );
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
    'PASS: persistent, disposable, and opt-in external-delivery Compose contracts preserve local defaults, ARM64 identities, file-backed secrets, and loopback bindings.\n',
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
