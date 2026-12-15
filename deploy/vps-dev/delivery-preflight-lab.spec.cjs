/* global __dirname, process */

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const script = path.join(__dirname, 'run-delivery-preflight-lab.sh');
const secretOps = path.join(__dirname, 'delivery-preflight-secret-ops.sh');
const secretOpsIntegration = path.join(__dirname, 'delivery-preflight-secret-ops.integration.sh');
const readme = fs.readFileSync(path.join(__dirname, 'README.md'), 'utf8');
const bash =
  process.platform === 'win32'
    ? path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe')
    : 'bash';
const sourceSha = 'a'.repeat(40);
const runId = '20261214235959-12345';

function runIdentifierValidation(provider, sha = sourceSha, candidateRunId = runId) {
  return spawnSync(bash, [script, '--validate-identifiers', provider, sha, candidateRunId], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
}

test('R2 and OCI project identities are lowercase Compose-safe and SHA-bound', () => {
  for (const provider of ['r2', 'oci']) {
    const result = runIdentifierValidation(provider);
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      new RegExp(
        `^IDENTIFIERS_OK project=dusema-${provider}-preflight-${sourceSha.slice(0, 12)}-${runId}\\n$`,
        'u',
      ),
    );
    const projectName = result.stdout.match(/project=([^\n]+)/u)?.[1];
    assert.ok(projectName);
    assert.equal(projectName, projectName.toLowerCase());
  }
});

test('identifier validation rejects the old uppercase timestamp shape and invalid SHAs', () => {
  assert.notEqual(runIdentifierValidation('r2', sourceSha, '20261214T235959Z-12345').status, 0);
  assert.notEqual(runIdentifierValidation('oci', sourceSha.toUpperCase()).status, 0);
  assert.notEqual(runIdentifierValidation('unknown').status, 0);
});

test('the runner shell script parses without invoking Docker or a provider', () => {
  const result = spawnSync(bash, ['-n', script], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
});

test('protected secret operations use sudo for metadata, writes, and identity-scoped cleanup', () => {
  const source = fs.readFileSync(script, 'utf8');
  const secretSource = fs.readFileSync(secretOps, 'utf8');
  const cleanup = source.slice(
    source.indexOf('cleanup_lab()'),
    source.indexOf('\ntrap cleanup_lab EXIT'),
  );
  const secretFunctions = source.slice(
    source.indexOf('create_secret_file()'),
    source.indexOf('if [[ "$PROVIDER" == r2 ]]'),
  );

  assert.match(source, /source "\$SOURCE\/deploy\/vps-dev\/delivery-preflight-secret-ops\.sh"/u);
  assert.match(source, /delivery_secret_create_directory "\$SECRETS"/u);
  assert.match(source, /delivery_secret_assert_absent "\$SECRETS"/u);
  assert.match(secretFunctions, /delivery_secret_create_file "\$SECRETS" "\$SECRETS_ID"/u);
  assert.match(secretFunctions, /delivery_secret_assert_file/u);
  assert.match(secretFunctions, /delivery_secret_write_from_stdin/u);
  assert.doesNotMatch(secretFunctions, /-f "\$target"|-L "\$target"|! -e "\$target"/u);
  assert.match(cleanup, /delivery_secret_remove_file/u);
  assert.match(cleanup, /delivery_secret_remove_directory/u);
  assert.doesNotMatch(
    cleanup,
    /\[\[ -[fd] "\$secret_path"|\[\[ -d "\$SECRETS"|sudo test -e "\$secret_path"/u,
  );
  assert.match(secretSource, /sudo stat -c '%d:%i:%F:%u:%g:%a'/u);
  assert.match(secretSource, /chmod 0750 -- "\$path"/u);
  assert.match(secretSource, /chmod 000 -- "\$path"/u);
  assert.match(secretSource, /chmod 0440 -- "\$path"/u);
  assert.match(secretSource, /rmdir -- "\$path"/u);

  const integration = fs.readFileSync(secretOpsIntegration, 'utf8');
  assert.match(integration, /id -u\)" == 1001 && "\$\(id -g\)" == 1001/u);
  assert.match(integration, /GID 1000/u);
  assert.match(integration, /delivery_secret_create_file/u);
  assert.match(integration, /delivery_secret_write_from_stdin/u);
  assert.match(integration, /delivery_secret_remove_file/u);
  assert.match(integration, /delivery_secret_remove_directory/u);
});

test('runbook bootstraps source in the unique lab and never depends on the persistent checkout', () => {
  assert.doesNotMatch(readme, /SOURCE=\/home\/ubuntu\/dusema-dev-clean\/source/u);
  assert.match(readme, /SOURCE="\$LAB\/source"/u);
  assert.match(readme, /git -C "\$SOURCE" fetch --depth=1 origin "\$SHA"/u);
  assert.match(readme, /git -C "\$SOURCE" checkout --detach FETCH_HEAD/u);
  assert.match(readme, /run-delivery-preflight-lab\.sh/u);
  assert.match(readme, /RUN_ID="\$\(date -u \+%Y%m%d%H%M%S\)-\$\$"/u);
  assert.doesNotMatch(readme, /date -u \+%Y%m%dT%H%M%SZ/u);
});

test('R2 bootstrap commands are valid Bash and carry the created directory identities', () => {
  const headingOffset = readme.indexOf('Procedimiento para preparar el clone aislado');
  const openingFence = readme.indexOf('```bash', headingOffset);
  const blockStart = openingFence + '```bash'.length;
  const closingFence = readme.indexOf('```', blockStart);
  const block =
    headingOffset >= 0 && openingFence >= 0 && closingFence >= 0
      ? readme.slice(blockStart, closingFence).replace(/^\r?\n/u, '')
      : undefined;
  assert.ok(block, 'R2 bootstrap code block must be present.');
  assert.match(block, /BASE_CREATED=0/u);
  assert.match(block, /LAB_ID="\$\(stat -c '%d:%i' -- "\$LAB"\)"/u);
  assert.match(block, /SOURCE_ID="\$\(stat -c '%d:%i' -- "\$SOURCE"\)"/u);
  const result = spawnSync(bash, ['-n'], {
    input: block,
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
});

test('the runner scopes cleanup to recorded identities and preserves attempted journals', () => {
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /--project-name "\$PROJECT"/u);
  assert.match(
    source,
    /PROJECT already has resources|generated Compose project already has resources/u,
  );
  assert.match(source, /directory_identity "\$LAB"/u);
  assert.match(source, /directory_identity "\$SOURCE"/u);
  assert.match(source, /directory_identity "\$JOURNAL"/u);
  assert.match(source, /docker buildx inspect/u);
  assert.match(source, /Driver:\[\[:space:\]\]\+docker/u);
  assert.match(source, /\$\{DOCKER_HOST:-\}.*\$\{DOCKER_CONTEXT:-\}.*\$\{BUILDX_BUILDER:-\}/u);
  assert.match(
    source,
    /\$\{COMPOSE_FILE:-\}.*\$\{COMPOSE_PROJECT_NAME:-\}.*\$\{COMPOSE_PROFILES:-\}.*\$\{COMPOSE_ENV_FILES:-\}/u,
  );
  assert.match(source, /DOCKER_CONTEXT" == default/u);
  assert.match(source, /healthy_demo_ids/u);
  assert.match(source, /rm -rf --one-file-system -- "\$SOURCE"/u);
  assert.match(source, /rmdir -- "\$LAB"/u);
  assert.doesNotMatch(source, /docker compose[^\n]*--remove-orphans/u);
  assert.doesNotMatch(source, /docker system prune|docker volume prune/u);
  assert.match(source, /COMPOSE_RUN_STARTED" != 1/u);
});
