/* global __dirname, process */

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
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

function runPlatformValidation({
  hostOs = 'Linux',
  hostArch = 'aarch64',
  dockerOs = 'linux',
  dockerArch = 'aarch64',
  builderInfo = 'Name: default\nPlatforms: linux/arm64, linux/amd64\n',
  imageOs = 'linux',
  imageArch = 'arm64',
} = {}) {
  return spawnSync(
    bash,
    [
      script,
      '--validate-platform-contract',
      hostOs,
      hostArch,
      dockerOs,
      dockerArch,
      builderInfo,
      imageOs,
      imageArch,
    ],
    { encoding: 'utf8', timeout: 5_000, windowsHide: true },
  );
}

function extractBootstrapBlock() {
  const headingOffset = readme.indexOf('Procedimiento para preparar el clone aislado');
  const openingFence = readme.indexOf('```bash', headingOffset);
  const blockStart = openingFence + '```bash'.length;
  const closingFence = readme.indexOf('```', blockStart);
  return headingOffset >= 0 && openingFence >= 0 && closingFence >= 0
    ? readme.slice(blockStart, closingFence).replace(/^\r?\n/u, '')
    : undefined;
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

test('R2 and OCI runner.env values resolve secret file paths through Compose --env-file', (t) => {
  const source = fs.readFileSync(script, 'utf8');
  const composeAvailable = spawnSync('docker', ['compose', 'version'], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  const canValidateCompose = !composeAvailable.error && composeAvailable.status === 0;

  const tempRoot = fs.realpathSync(os.tmpdir());
  const labRoot = fs.mkdtempSync(path.join(tempRoot, 'dusema-compose-interpolation-'));
  try {
    assert.equal(path.dirname(fs.realpathSync(labRoot)), tempRoot);
    assert.match(path.basename(labRoot), /^dusema-compose-interpolation-/u);

    for (const provider of ['r2', 'oci']) {
      const secretsDir = path.join(labRoot, provider, 'secrets');
      fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
      const secretNames =
        provider === 'r2'
          ? ['r2-access-key-id', 'r2-secret-access-key']
          : ['oci-smtp-user', 'oci-smtp-password'];
      for (const secretName of secretNames) {
        fs.writeFileSync(path.join(secretsDir, secretName), '', { mode: 0o000 });
      }

      const secretsVariable =
        provider === 'r2'
          ? 'DUSEMA_R2_PREFLIGHT_SECRETS_DIR'
          : 'DUSEMA_OCI_PREFLIGHT_SECRETS_DIR';
      const printfPrefix = `printf '${secretsVariable}=`;
      const printfCommand = source
        .split(/\r?\n/u)
        .find((line) => line.trimStart().startsWith(printfPrefix));
      assert.ok(printfCommand, `${provider} env generation printf must exist.`);

      const runnerEnvironment = {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        USERPROFILE: process.env.USERPROFILE,
        SystemRoot: process.env.SystemRoot,
        SECRETS: secretsDir.replaceAll('\\', '/'),
        R2_ENDPOINT: 'https://synthetic-account.r2.cloudflarestorage.com',
      };
      const generatedProviderEnvironment = spawnSync(bash, ['-c', printfCommand.trim()], {
        encoding: 'utf8',
        env: runnerEnvironment,
        timeout: 5_000,
        windowsHide: true,
      });
      assert.equal(generatedProviderEnvironment.status, 0, generatedProviderEnvironment.stderr);
      const generatedVariables = Object.fromEntries(
        generatedProviderEnvironment.stdout
          .trimEnd()
          .split(/\r?\n/u)
          .map((line) => {
            const separator = line.indexOf('=');
            return [line.slice(0, separator), line.slice(separator + 1)];
          }),
      );
      const expectedProviderVariables =
        provider === 'r2'
          ? {
              DUSEMA_R2_PREFLIGHT_SECRETS_DIR: secretsDir.replaceAll('\\', '/'),
              DUSEMA_R2_ENDPOINT: 'https://synthetic-account.r2.cloudflarestorage.com',
              DUSEMA_R2_BUCKET: 'dusema-dev-private',
            }
          : {
              DUSEMA_OCI_PREFLIGHT_SECRETS_DIR: secretsDir.replaceAll('\\', '/'),
              DUSEMA_EXTERNAL_EMAIL_FROM: 'no-reply@dusema.com',
              DUSEMA_OCI_SMTP_HOST: 'smtp.email.sa-bogota-1.oci.oraclecloud.com',
            };
      assert.deepEqual(
        generatedVariables,
        expectedProviderVariables,
        `${provider} runner.env generation must supply each required, non-empty provider value.`,
      );
      assert.equal(
        generatedVariables[secretsVariable],
        secretsDir.replaceAll('\\', '/'),
        `${provider} runner.env must include its non-empty synthetic secret directory.`,
      );

      const runnerEnvPath = path.join(labRoot, `${provider}.runner.env`);
      const runnerEnvLines = [
        `DUSEMA_PREFLIGHT_SHA=${sourceSha}`,
        `DUSEMA_PREFLIGHT_IMAGE=dusema-delivery-preflight-api:synthetic-${provider}`,
        ...generatedProviderEnvironment.stdout.trimEnd().split(/\r?\n/u),
        '',
      ];
      fs.writeFileSync(runnerEnvPath, runnerEnvLines.join('\n'), { mode: 0o600 });
      if (!canValidateCompose) {
        assert.notEqual(
          process.env.CI,
          'true',
          'CI must provide Docker Compose so actual interpolation is exercised for both providers.',
        );
        t.diagnostic('Docker Compose unavailable; checked generated variables for both providers only.');
        continue;
      }

      const composePath = path.join(__dirname, `compose.delivery-preflight-${provider}.yaml`);
      const composeEnvironment = {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        USERPROFILE: process.env.USERPROFILE,
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
      };

      const composeArgs = [
        'compose',
        '--project-name',
        `dusema-${provider}-interpolation-test`,
        '--env-file',
        runnerEnvPath,
        '--file',
        composePath,
        'config',
        '--quiet',
      ];
      const composeResult = spawnSync('docker', composeArgs, {
        encoding: 'utf8',
        env: composeEnvironment,
        timeout: 10_000,
        windowsHide: true,
      });
      assert.equal(composeResult.status, 0, `${provider}: ${composeResult.stderr}`);
      assert.equal(composeArgs.includes('run'), false);
      assert.equal(composeArgs.includes('up'), false);

      const requiredVariables = [
        'DUSEMA_PREFLIGHT_SHA',
        'DUSEMA_PREFLIGHT_IMAGE',
        ...Object.keys(expectedProviderVariables),
      ];
      for (const missingVariable of requiredVariables) {
        const incompleteRunnerEnvPath = path.join(
          labRoot,
          `${provider}.missing-${missingVariable}.runner.env`,
        );
        fs.writeFileSync(
          incompleteRunnerEnvPath,
          runnerEnvLines.filter((line) => !line.startsWith(`${missingVariable}=`)).join('\n'),
          { mode: 0o600 },
        );
        const incompleteComposeResult = spawnSync(
          'docker',
          composeArgs.map((argument) =>
            argument === runnerEnvPath ? incompleteRunnerEnvPath : argument,
          ),
          { encoding: 'utf8', env: composeEnvironment, timeout: 10_000, windowsHide: true },
        );
        assert.notEqual(
          incompleteComposeResult.status,
          0,
          `${provider} Compose config must reject missing ${missingVariable}.`,
        );

        const emptyRunnerEnvPath = path.join(
          labRoot,
          `${provider}.empty-${missingVariable}.runner.env`,
        );
        fs.writeFileSync(
          emptyRunnerEnvPath,
          runnerEnvLines.map((line) => (line.startsWith(`${missingVariable}=`) ? `${missingVariable}=` : line)).join('\n'),
          { mode: 0o600 },
        );
        const emptyComposeResult = spawnSync(
          'docker',
          composeArgs.map((argument) =>
            argument === runnerEnvPath ? emptyRunnerEnvPath : argument,
          ),
          { encoding: 'utf8', env: composeEnvironment, timeout: 10_000, windowsHide: true },
        );
        assert.notEqual(
          emptyComposeResult.status,
          0,
          `${provider} Compose config must reject empty ${missingVariable}.`,
        );
      }
    }
  } finally {
    const resolvedLabRoot = fs.realpathSync(labRoot);
    assert.equal(path.dirname(resolvedLabRoot), tempRoot);
    assert.match(path.basename(resolvedLabRoot), /^dusema-compose-interpolation-/u);
    fs.rmSync(resolvedLabRoot, { recursive: true, force: true });
  }
});

test('Compose configuration is checked before prompting for provider credentials and again before run', () => {
  const source = fs.readFileSync(script, 'utf8');
  const secretFilesCreated = source.indexOf('for secret_name in "${SECRET_NAMES[@]}"; do create_secret_file');
  const composeValidations = [...source.matchAll(/"\$\{COMPOSE\[@\]\}" config --quiet/gu)].map(
    (match) => match.index,
  );
  const credentialPrompts = [
    source.indexOf("write_secret 'R2 access key ID'"),
    source.indexOf("write_secret 'OCI SMTP username'"),
  ];
  const credentialsRemovedFromEnvironment = source.lastIndexOf(
    'unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES',
  );

  assert.ok(secretFilesCreated >= 0);
  assert.equal(composeValidations.length, 2, 'Keep one pre-prompt and one final Compose validation.');
  assert.ok(composeValidations[0] > secretFilesCreated);
  assert.ok(credentialPrompts.every((offset) => offset > composeValidations[0]));
  assert.ok(composeValidations[1] > credentialsRemovedFromEnvironment);
});

test('identifier validation rejects the old uppercase timestamp shape and invalid SHAs', () => {
  assert.notEqual(runIdentifierValidation('r2', sourceSha, '20261214T235959Z-12345').status, 0);
  assert.notEqual(runIdentifierValidation('oci', sourceSha.toUpperCase()).status, 0);
  assert.notEqual(runIdentifierValidation('unknown').status, 0);
});

test('Linux ARM64 host and Docker aliases aarch64 and arm64 are accepted', () => {
  for (const [hostArch, dockerArch] of [
    ['aarch64', 'aarch64'],
    ['arm64', 'arm64'],
    ['aarch64', 'arm64'],
    ['arm64', 'aarch64'],
  ]) {
    const result = runPlatformValidation({ hostArch, dockerArch });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, 'PLATFORM_CONTRACT_OK\n');
  }
  const builderMarkedNative = runPlatformValidation({
    builderInfo: 'Name: default\nPlatforms: linux/arm64*, linux/amd64\n',
  });
  assert.equal(builderMarkedNative.status, 0, builderMarkedNative.stderr);
});

test('platform contract rejects non-Linux, x86, unknown, and non-ARM64 builder/image values', () => {
  const rejected = [
    { hostOs: 'Darwin' },
    { hostArch: 'amd64' },
    { hostArch: 'armv8l' },
    { dockerOs: 'windows' },
    { dockerArch: 'amd64' },
    { dockerArch: 'unknown-arch' },
    { builderInfo: 'Name: default\nPlatforms: linux/amd64, linux/386\n' },
    { builderInfo: 'Name: default\nPlatforms: linux/arm64v8\n' },
    { imageOs: 'windows' },
    { imageArch: 'amd64' },
    { imageArch: 'aarch64' },
  ];

  for (const input of rejected) {
    const result = runPlatformValidation(input);
    assert.notEqual(result.status, 0, JSON.stringify(input));
    assert.match(result.stderr, /Delivery preflight refused:/u);
  }
});

test('platform preconditions are validated before build, credentials, or provider Compose execution', () => {
  const source = fs.readFileSync(script, 'utf8');
  const validation = source.indexOf('--validate-platform-contract');
  const runnerArguments = source.indexOf('[[ "$#" == 6 ]]');
  const hostGuard = source.indexOf('is_linux_arm64 "$(uname -s)"');
  const builderGuard = source.indexOf('builder_supports_linux_arm64 "$BUILDER_INFO"');
  const build = source.indexOf('docker buildx build');
  const firstSecretPrompt = source.indexOf('read -r -s -p');
  const providerCompose = source.indexOf('"${COMPOSE[@]}" run --pull never');

  assert.ok(validation >= 0 && validation < runnerArguments);
  assert.ok(hostGuard < builderGuard && builderGuard < build);
  assert.ok(build < firstSecretPrompt && firstSecretPrompt < providerCompose);
  const failedPrecondition = runPlatformValidation({ dockerArch: 'amd64' });
  assert.notEqual(failedPrecondition.status, 0);
  assert.doesNotMatch(failedPrecondition.stdout, /ATTEMPT_STARTED|R2|SMTP/u);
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
  const block = extractBootstrapBlock();
  assert.ok(block, 'R2 bootstrap code block must be present.');
  assert.match(block, /^\s*\(\s*set -Eeuo pipefail/u);
  assert.match(block, /\n\s*\)\s*$/u);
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

test('bootstrap failure is isolated: parent shell survives and owned empty paths are cleaned', () => {
  const block = extractBootstrapBlock();
  assert.ok(block, 'R2 bootstrap code block must be present.');
  const isolatedBlock = block
    .replace("SHA='<SHA-40-hex-del-release-aprobado>'", `SHA='${sourceSha}'`)
    .replace(
      'BASE=/home/ubuntu/dusema-delivery-preflight',
      'BASE="$TEST_ROOT/dusema-delivery-preflight"',
    )
    .replaceAll('/home/ubuntu', '$TEST_HOME');
  assert.notEqual(isolatedBlock, block, 'test harness must replace the live paths and sample SHA.');

  const harness = `
set +e
TEST_ROOT="$(mktemp -d)" || exit 90
TEST_HOME="$TEST_ROOT/operator-home"
mkdir() {
  if [[ "$1" == -m ]]; then command mkdir -- "$3"; else command mkdir "$@"; fi
}
mkdir -m 0700 "$TEST_HOME" || exit 91
EXPECTED_SHA='${sourceSha}'
PARENT_FLAGS="$-"
PARENT_PIPEFAIL="$(set -o | awk '$1 == "pipefail" {print $2}')"
id() {
  case "$1" in
    -un) printf 'ubuntu\\n' ;;
    -u|-g) printf '1001\\n' ;;
    *) return 2 ;;
  esac
}
stat() {
  local format="$2" target="\${@: -1}"
  case "$format" in
    %u) printf '1001\\n' ;;
    %u:%a) printf '1001:700\\n' ;;
    %d:%i)
      case "$target" in
        "$TEST_ROOT/dusema-delivery-preflight") printf '1:101\\n' ;;
        "$BASE") printf '1:101\\n' ;;
        "$LAB") printf '1:102\\n' ;;
        "$SOURCE") printf '1:103\\n' ;;
        *) return 1 ;;
      esac ;;
    *) return 2 ;;
  esac
}
date() { printf '20261215000000\\n'; }
git() {
  case "$*" in
    *' rev-parse HEAD') printf '%s\\n' "$EXPECTED_SHA" ;;
    *' status --porcelain') return 0 ;;
    *) return 0 ;;
  esac
}
bash() { printf 'MOCK_RUNNER_FAILED_BEFORE_BUILD\\n'; return 23; }
${isolatedBlock}
status=$?
[[ "$status" == 23 ]] || { printf 'unexpected child status=%s\\n' "$status" >&2; exit 92; }
[[ "$-" == "$PARENT_FLAGS" ]] || { printf '%s\\n' 'parent shell options changed' >&2; exit 95; }
[[ "$(set -o | awk '$1 == "pipefail" {print $2}')" == "$PARENT_PIPEFAIL" ]] || { printf '%s\\n' 'parent pipefail option changed' >&2; exit 96; }
[[ -d "$TEST_ROOT" ]] || exit 93
[[ ! -e "$TEST_ROOT/dusema-delivery-preflight" ]] || { printf '%s\\n' 'owned bootstrap paths were not cleaned' >&2; exit 94; }
printf 'PARENT_SHELL_ALIVE status=%s options-preserved=1\\n' "$status"
rmdir -- "$TEST_HOME"
rmdir -- "$TEST_ROOT"
`;
  const result = spawnSync(bash, ['-c', harness], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
  assert.match(result.stdout, /MOCK_RUNNER_FAILED_BEFORE_BUILD/u);
  assert.match(result.stdout, /PARENT_SHELL_ALIVE status=23/u);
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
  const journalWrite = source.indexOf("printf 'ATTEMPT_STARTED_UTC=%s\\nIMAGE_ID=%s\\n'");
  const attemptFlag = source.indexOf('COMPOSE_RUN_STARTED=1', journalWrite);
  const providerRequest = source.indexOf('"${COMPOSE[@]}" run --pull never', attemptFlag);
  assert.ok(journalWrite >= 0 && attemptFlag > journalWrite && providerRequest > attemptFlag);
  const journalRemoval = source.indexOf('rm -- "$JOURNAL"');
  assert.ok(journalRemoval >= 0 && journalRemoval < journalWrite);
  assert.match(
    source,
    /if \[\[ "\$cleanup_failed" == 0 && "\$COMPOSE_RUN_STARTED" != 1 \]\]; then[\s\S]*?rm -- "\$JOURNAL"/u,
  );
});
