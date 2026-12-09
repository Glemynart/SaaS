/* global Buffer, TextDecoder, process */

const fs = require('node:fs');

const INPUT = '/run/secrets';
const INPUT_FILES = Object.freeze({
  'db-bootstrap-password': 'db_bootstrap_password',
  'db-migrator-password': 'db_migrator_password',
  'db-runtime-password': 'db_runtime_password',
  'db-maintenance-password': 'db_maintenance_password',
  'db-e2e-fixture-password': 'db_e2e_fixture_password',
  'jwt-secret': 'jwt_secret',
  'audit-signing-key': 'audit_signing_key',
  'smtp-user': 'smtp_user',
  'smtp-password': 'smtp_password',
});
const OUTPUTS = {
  api: { path: '/out/api', gid: 1000, mode: 0o550 },
  migrator: { path: '/out/migrator', gid: 1001, mode: 0o550 },
  postgres: { path: '/out/postgres', gid: 999, mode: 0o550 },
  databaseBootstrap: {
    path: '/out/database-bootstrap',
    gid: 1002,
    mode: 0o550,
  },
  databaseMaintenance: {
    path: '/out/database-maintenance',
    gid: 1007,
    mode: 0o550,
  },
  e2eFixture: {
    path: '/out/e2e-fixture',
    gid: 1005,
    mode: 0o550,
  },
  e2eFixtureProvisioner: {
    path: '/out/e2e-fixture-provisioner',
    gid: 1006,
    mode: 0o550,
  },
  auditProvisioner: {
    path: '/out/audit-provisioner',
    gid: 1003,
    mode: 0o550,
  },
  postgresIntegration: {
    path: '/out/postgres-integration',
    gid: 1004,
    mode: 0o550,
  },
  uploads: { path: '/out/uploads', gid: 1000, mode: 0o770 },
};

function input(name) {
  const fileName = INPUT_FILES[name];
  if (!fileName) throw new Error('Unknown synthetic secret input.');
  const bytes = fs.readFileSync(`${INPUT}/${fileName}`);
  if (bytes.length === 0 || bytes.length > 16 * 1024) {
    throw new Error(`Input ${name} has an invalid size.`);
  }
  const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (value.endsWith('\r\n')) return value.slice(0, -2);
  if (value.endsWith('\n')) return value.slice(0, -1);
  return value;
}

function ensureDirectory(output) {
  fs.mkdirSync(output.path, { recursive: true });
  const stat = fs.lstatSync(output.path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error('Secret output is not a regular directory.');
  }
  const entries = fs.readdirSync(output.path);
  if (entries.length === 0) {
    fs.chownSync(output.path, 0, output.gid);
    fs.chmodSync(output.path, output.mode);
    return;
  }
  if (stat.uid !== 0 || stat.gid !== output.gid || (stat.mode & 0o7777) !== output.mode) {
    throw new Error('Existing secret output directory metadata is invalid.');
  }
}

function writeFile(output, fileName, value) {
  ensureDirectory(output);
  const target = `${output.path}/${fileName}`;
  const bytes = Buffer.from(value, 'utf8');
  if (fs.existsSync(target)) {
    const stat = fs.lstatSync(target);
    const existing = fs.readFileSync(target);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.uid !== 0 ||
      stat.gid !== output.gid ||
      (stat.mode & 0o7777) !== 0o440 ||
      !existing.equals(bytes)
    ) {
      throw new Error('Existing secret output differs; refusing to overwrite.');
    }
    return;
  }
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o440 });
  fs.chownSync(target, 0, output.gid);
  fs.chmodSync(target, 0o440);
}

function requireHexPassword(name) {
  const value = input(name);
  if (!/^[a-f0-9]{64}$/.test(value)) {
    throw new Error(`Input ${name} must be a synthetic 256-bit hex value.`);
  }
  return value;
}

try {
  const bootstrapPassword = requireHexPassword('db-bootstrap-password');
  const migratorPassword = requireHexPassword('db-migrator-password');
  const runtimePassword = requireHexPassword('db-runtime-password');
  const maintenancePassword = requireHexPassword('db-maintenance-password');
  const e2eFixtureEnabled = process.env.STAGING_E2E_FIXTURE_ENABLED === 'true';
  if (
    process.env.STAGING_E2E_FIXTURE_ENABLED !== undefined &&
    !['true', 'false'].includes(process.env.STAGING_E2E_FIXTURE_ENABLED)
  ) {
    throw new Error('E2E fixture materialization flag is invalid.');
  }
  const runtimeUrl = `postgresql://staging_runtime:${runtimePassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
  const migratorUrl = `postgresql://staging_migrator:${migratorPassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
  const bootstrapUrl = `postgresql://staging_bootstrap:${bootstrapPassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
  const e2eFixturePassword = e2eFixtureEnabled
    ? requireHexPassword('db-e2e-fixture-password')
    : undefined;

  writeFile(OUTPUTS.api, 'database-url', runtimeUrl);
  writeFile(OUTPUTS.api, 'jwt-secret', input('jwt-secret'));
  writeFile(OUTPUTS.api, 'audit-signing-key', input('audit-signing-key'));
  writeFile(OUTPUTS.api, 'smtp-user', input('smtp-user'));
  writeFile(OUTPUTS.api, 'smtp-password', input('smtp-password'));
  writeFile(OUTPUTS.migrator, 'database-url', migratorUrl);
  writeFile(OUTPUTS.auditProvisioner, 'database-url', migratorUrl);
  writeFile(OUTPUTS.auditProvisioner, 'audit-signing-key', input('audit-signing-key'));
  writeFile(OUTPUTS.postgresIntegration, 'database-url', bootstrapUrl);
  writeFile(OUTPUTS.postgresIntegration, 'audit-signing-key', input('audit-signing-key'));
  writeFile(OUTPUTS.postgres, 'bootstrap-password', bootstrapPassword);
  writeFile(OUTPUTS.databaseBootstrap, 'db-bootstrap-password', bootstrapPassword);
  writeFile(OUTPUTS.databaseBootstrap, 'db-migrator-password', migratorPassword);
  writeFile(OUTPUTS.databaseBootstrap, 'db-runtime-password', runtimePassword);
  writeFile(OUTPUTS.databaseMaintenance, 'database-maintenance-password', maintenancePassword);
  if (e2eFixturePassword) {
    writeFile(OUTPUTS.e2eFixtureProvisioner, 'db-bootstrap-password', bootstrapPassword);
    writeFile(OUTPUTS.e2eFixtureProvisioner, 'db-e2e-fixture-password', e2eFixturePassword);
    writeFile(
      OUTPUTS.e2eFixture,
      'database-url',
      `postgresql://staging_e2e_fixture:${e2eFixturePassword}@postgres:5432/dusema_release_control_disposable?schema=public`,
    );
  }
  ensureDirectory(OUTPUTS.uploads);
  fs.chownSync(OUTPUTS.uploads.path, 1000, 1000);
  fs.chmodSync(OUTPUTS.uploads.path, 0o770);
  process.stdout.write('Local staging secrets materialized into isolated consumer volumes.\n');
} catch {
  process.stderr.write('Local staging secret materialization failed; values were not logged.\n');
  process.exitCode = 1;
}
