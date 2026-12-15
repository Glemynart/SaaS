#!/usr/bin/env bash
set -Eeuo pipefail
set +x

readonly BASE=/home/ubuntu/dusema-delivery-preflight

die() {
  printf 'Delivery preflight refused: %s\n' "$1" >&2
  exit 1
}

validate_identifiers() {
  local provider="$1" sha="$2" run_id="$3"
  [[ "$provider" == r2 || "$provider" == oci ]] || return 1
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || return 1
  [[ "$run_id" =~ ^[0-9]{14}-[0-9]+$ ]] || return 1
  local project="dusema-${provider}-preflight-${sha:0:12}-${run_id}"
  [[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || return 1
  [[ "${project,,}" == "$project" ]] || return 1
}

normalize_arm64_architecture() {
  case "$1" in
    aarch64|arm64) printf 'arm64\n' ;;
    *) return 1 ;;
  esac
}

is_linux_arm64() {
  local os="$1" architecture="$2" normalized_architecture
  [[ "$os" == Linux || "$os" == linux ]] || return 1
  normalized_architecture="$(normalize_arm64_architecture "$architecture")" || return 1
  [[ "$normalized_architecture" == arm64 ]]
}

is_docker_linux_arm64() {
  local platform="$1" os architecture
  [[ "$platform" == */* && "${platform#*/}" != */* ]] || return 1
  os="${platform%%/*}"
  architecture="${platform#*/}"
  is_linux_arm64 "$os" "$architecture"
}

builder_supports_linux_arm64() {
  grep -Eq '^Platforms:.*([[:space:],])linux/arm64\*?([,[:space:]]|$)' <<<"$1"
}

image_is_linux_arm64() {
  [[ "$1/$2" == linux/arm64 ]]
}

if [[ "${1:-}" == --validate-identifiers ]]; then
  [[ "$#" == 4 ]] || die 'identifier validation expects provider, source SHA, and run ID.'
  validate_identifiers "$2" "$3" "$4" || die 'provider, source SHA, run ID, or generated project name is invalid.'
  printf 'IDENTIFIERS_OK project=dusema-%s-preflight-%s-%s\n' "$2" "${3:0:12}" "$4"
  exit 0
fi

if [[ "${1:-}" == --validate-platform-contract ]]; then
  [[ "$#" == 8 ]] || die 'platform validation expects host OS/architecture, Docker OS/architecture, builder details, and image OS/architecture.'
  is_linux_arm64 "$2" "$3" || die 'host is not Linux ARM64.'
  is_docker_linux_arm64 "$4/$5" || die 'Docker engine is not Linux ARM64.'
  builder_supports_linux_arm64 "$6" || die 'BuildKit does not advertise linux/arm64.'
  image_is_linux_arm64 "$7" "$8" || die 'image is not linux/arm64.'
  printf '%s\n' 'PLATFORM_CONTRACT_OK'
  exit 0
fi

[[ "$#" == 6 ]] || die 'usage: run-delivery-preflight-lab.sh <r2|oci> <sha> <run-id> <lab-dir> <lab-device:inode> <source-device:inode>'
PROVIDER="$1"
SHA="$2"
RUN_ID="$3"
LAB="$4"
LAB_ID="$5"
SOURCE_ID="$6"
validate_identifiers "$PROVIDER" "$SHA" "$RUN_ID" || die 'provider, source SHA, or run ID is invalid.'
[[ "$LAB_ID" =~ ^[0-9]+:[0-9]+$ && "$SOURCE_ID" =~ ^[0-9]+:[0-9]+$ ]] ||
  die 'created directory identities are malformed.'

PROJECT="dusema-${PROVIDER}-preflight-${SHA:0:12}-${RUN_ID}"
EXPECTED_LAB="$BASE/${PROVIDER}-${SHA:0:12}-${RUN_ID}"
[[ "$LAB" == "$EXPECTED_LAB" ]] || die 'lab path does not match the provider-specific generated identity.'
SOURCE="$LAB/source"
ENV_FILE="$LAB/runner.env"
SECRETS="$LAB/secrets"
JOURNAL="$BASE/.${PROJECT}.journal"
IMAGE="dusema-delivery-preflight-api:${SHA}-${RUN_ID}"
IMAGE_CREATED=0
IMAGE_ID=''
CLAIM_CREATED=0
CLAIM_ID=''
SECRETS_CREATED=0
SECRETS_ID=''
ENV_CREATED=0
ENV_ID=''
SECRET_PATHS=()
SECRET_IDS=()
COMPOSE=()
COMPOSE_RUN_STARTED=0
DEMO_BASELINE_IDS=''

directory_identity() {
  stat -c '%d:%i' -- "$1"
}

project_resource_state() {
  local containers networks volumes
  containers="$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")" || return 2
  networks="$(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT")" || return 2
  volumes="$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT")" || return 2
  [[ -n "$containers$networks$volumes" ]]
}

healthy_demo_ids() {
  local ids services id health
  ids="$(docker ps -q --filter label=com.docker.compose.project=dusema-dev-clean-demo | sort)" || return 2
  services="$(docker ps --filter label=com.docker.compose.project=dusema-dev-clean-demo \
    --format '{{.Label "com.docker.compose.service"}}' | sort -u | paste -sd ' ' -)" || return 2
  [[ -n "$ids" && "$services" == 'api mail-sink postgres web' ]] || return 1
  for id in $ids; do
    health="$(docker inspect --format '{{.State.Health.Status}}' "$id")" || return 2
    [[ "$health" == healthy ]] || return 1
  done
  printf '%s\n' "$ids"
}

cleanup_lab() {
  local original_status=$? cleanup_failed=0 cleanup_status=0
  trap - EXIT INT TERM HUP
  set +e

  if [[ "$CLAIM_CREATED" != 1 ]]; then exit "$original_status"; fi
  if [[ ! -f "$JOURNAL" || -L "$JOURNAL" || "$(directory_identity "$JOURNAL" 2>/dev/null)" != "$CLAIM_ID" ]]; then
    printf '%s\n' 'Attempt journal identity changed; preserving every path and resource.' >&2
    exit 1
  fi
  if [[ "$(directory_identity "$LAB" 2>/dev/null)" != "$LAB_ID" || -L "$LAB" ]]; then
    printf '%s\n' 'Lab identity changed; preserving every path and resource.' >&2
    exit 1
  fi

  if [[ "$COMPOSE_RUN_STARTED" == 1 ]]; then
    "${COMPOSE[@]}" down >/dev/null 2>&1
    cleanup_status=$?
    project_resource_state
    local resources_status=$?
    if [[ "$cleanup_status" != 0 || "$resources_status" != 1 ]]; then
      printf '%s\n' 'Compose cleanup could not be verified; preserving lab files, secrets, and image.' >&2
      exit 1
    fi
  fi

  for index in "${!SECRET_PATHS[@]}"; do
    local secret_path="${SECRET_PATHS[$index]}" expected_id="${SECRET_IDS[$index]}"
    local secret_name="${secret_path#"$SECRETS"/}"
    if ! delivery_secret_remove_file "$SECRETS" "$SECRETS_ID" "$secret_name" "$expected_id"; then
      printf 'Secret file identity or metadata changed; preserving it: %s\n' "$secret_path" >&2
      cleanup_failed=1
    fi
  done

  if [[ "$ENV_CREATED" == 1 && -e "$ENV_FILE" ]]; then
    if [[ -f "$ENV_FILE" && ! -L "$ENV_FILE" && "$(directory_identity "$ENV_FILE" 2>/dev/null)" == "$ENV_ID" ]]; then
      rm -- "$ENV_FILE" || cleanup_failed=1
    else
      printf '%s\n' 'runner.env identity changed; preserving it.' >&2
      cleanup_failed=1
    fi
  fi

  if [[ "$cleanup_failed" == 0 && "$SECRETS_CREATED" == 1 ]]; then
    if ! delivery_secret_remove_directory "$SECRETS" "$SECRETS_ID"; then
      printf '%s\n' 'Secrets directory identity changed; preserving it.' >&2
      cleanup_failed=1
    fi
  fi

  if [[ "$IMAGE_CREATED" == 1 && -n "$IMAGE_ID" ]]; then
    local observed_image_id consumers
    observed_image_id="$(docker image inspect --format '{{.Id}}' "$IMAGE" 2>/dev/null)" || observed_image_id=''
    if [[ "$observed_image_id" == "$IMAGE_ID" ]]; then
      consumers="$(docker ps -aq --filter "ancestor=$IMAGE_ID")" || consumers='unknown'
      if [[ -z "$consumers" ]]; then
        docker image rm "$IMAGE" >/dev/null || {
          printf 'Created image could not be removed; preserving tag %s.\n' "$IMAGE" >&2
          cleanup_failed=1
        }
      else
        printf 'Created image has a container consumer; preserving tag %s.\n' "$IMAGE" >&2
        cleanup_failed=1
      fi
    elif [[ -n "$observed_image_id" ]]; then
      printf 'Image tag identity changed; preserving it: %s\n' "$IMAGE" >&2
      cleanup_failed=1
    fi
  fi

  if [[ "$cleanup_failed" == 0 ]]; then
    local observed_source_id source_real
    observed_source_id="$(directory_identity "$SOURCE" 2>/dev/null)" || observed_source_id=''
    source_real="$(realpath -e -- "$SOURCE" 2>/dev/null)" || source_real=''
    if [[ -d "$SOURCE" && ! -L "$SOURCE" && "$observed_source_id" == "$SOURCE_ID" && "$source_real" == "$EXPECTED_LAB/source" ]]; then
      rm -rf --one-file-system -- "$SOURCE" || cleanup_failed=1
    else
      printf '%s\n' 'Pinned source path identity changed; preserving it and the lab.' >&2
      cleanup_failed=1
    fi
  fi

  if [[ "$cleanup_failed" == 0 ]]; then
    rmdir -- "$LAB" || cleanup_failed=1
  fi

  if [[ "$cleanup_failed" == 0 && "$COMPOSE_RUN_STARTED" != 1 ]]; then
    if [[ -f "$JOURNAL" && ! -L "$JOURNAL" && "$(directory_identity "$JOURNAL" 2>/dev/null)" == "$CLAIM_ID" ]]; then
      rm -- "$JOURNAL" || cleanup_failed=1
    else
      printf '%s\n' 'Unstarted attempt journal identity changed; preserving it.' >&2
      cleanup_failed=1
    fi
  fi

  if [[ "$cleanup_failed" != 0 ]]; then
    printf 'Cleanup incomplete; inspect only this execution: LAB=%s PROJECT=%s IMAGE=%s\n' "$LAB" "$PROJECT" "$IMAGE" >&2
    [[ "$original_status" != 0 ]] || original_status=1
  fi
  exit "$original_status"
}

trap cleanup_lab EXIT
trap 'exit 130' INT
trap 'exit 129' HUP
trap 'exit 143' TERM

[[ "$(id -un)" == ubuntu ]] || die 'run as ubuntu; do not run the script through sudo.'
[[ -d /home/ubuntu && ! -L /home/ubuntu && "$(stat -c '%u' /home/ubuntu)" == "$(id -u)" ]] ||
  die '/home/ubuntu ownership or path type does not match the expected operator.'
[[ -d "$BASE" && ! -L "$BASE" && "$(stat -c '%u:%a' "$BASE")" == "$(id -u):700" ]] ||
  die 'preflight root must be a private directory owned by ubuntu.'
[[ -d "$LAB" && ! -L "$LAB" && "$(stat -c '%u:%a' "$LAB")" == "$(id -u):700" ]] ||
  die 'lab directory is not a private directory owned by ubuntu.'
[[ "$(directory_identity "$LAB")" == "$LAB_ID" ]] || die 'lab directory identity differs from the bootstrap record.'
[[ -d "$SOURCE" && ! -L "$SOURCE" && "$(stat -c '%u:%a' "$SOURCE")" == "$(id -u):700" ]] ||
  die 'source directory is not a private directory owned by ubuntu.'
[[ "$(directory_identity "$SOURCE")" == "$SOURCE_ID" ]] || die 'source directory identity differs from the bootstrap record.'
[[ "$(realpath -e -- "$SOURCE")" == "$EXPECTED_LAB/source" ]] || die 'source resolved outside the one-shot lab.'
[[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]] || die 'isolated source HEAD does not equal the approved SHA.'
[[ -z "$(git -C "$SOURCE" status --porcelain)" ]] || die 'isolated source checkout is not clean.'
source "$SOURCE/deploy/vps-dev/delivery-preflight-secret-ops.sh" || die 'secret operations helper is unavailable.'

[[ -z "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${BUILDX_BUILDER:-}" ]] ||
  die 'Docker host, context, or builder environment override is set; clear it in this shell and retry with a new run ID.'
[[ -z "${COMPOSE_FILE:-}${COMPOSE_PROJECT_NAME:-}${COMPOSE_PROFILES:-}${COMPOSE_ENV_FILES:-}" ]] ||
  die 'Compose environment override is set; clear it in this shell and retry with a new run ID.'

[[ ! -e "$JOURNAL" && ! -L "$JOURNAL" ]] || die 'one-shot journal already exists; do not reuse this run ID.'
( set -o noclobber; umask 077; printf 'PROVIDER=%s\nSHA=%s\nRUN_ID=%s\nPROJECT=%s\n' "$PROVIDER" "$SHA" "$RUN_ID" "$PROJECT" > "$JOURNAL" )
CLAIM_CREATED=1
CLAIM_ID="$(directory_identity "$JOURNAL")"
chmod 0600 -- "$JOURNAL"

is_linux_arm64 "$(uname -s)" "$(uname -m)" || die 'host is not Linux ARM64.'
DOCKER_PLATFORM="$(docker info --format '{{.OSType}}/{{.Architecture}}')" || die 'could not inspect Docker engine platform.'
is_docker_linux_arm64 "$DOCKER_PLATFORM" || die 'Docker engine is not Linux ARM64.'
DOCKER_CONTEXT="$(docker context show)"
[[ "$DOCKER_CONTEXT" == default ]] || die 'Docker context is not the previously verified default context.'
DOCKER_ENDPOINT="$(docker context inspect "$DOCKER_CONTEXT" --format '{{.Endpoints.docker.Host}}')"
[[ "$DOCKER_ENDPOINT" == unix://* ]] || die 'Docker context is not the expected local socket.'
docker compose version
docker buildx version
BUILDER_INFO="$(docker buildx inspect)"
grep -Eq '^Name:[[:space:]]+default$' <<<"$BUILDER_INFO" || die 'active Buildx builder is not the existing default builder.'
grep -Eq '^Driver:[[:space:]]+docker$' <<<"$BUILDER_INFO" || die 'active Buildx builder is not the local Docker driver.'
builder_supports_linux_arm64 "$BUILDER_INFO" || die 'existing default builder does not advertise linux/arm64.'
if project_resource_state; then
  die 'generated Compose project already has resources; refusing to build or touch them.'
else
  resource_status=$?
  [[ "$resource_status" == 1 ]] || die 'could not verify absence of generated Compose project resources.'
fi
AVAILABLE_HOME_BYTES="$(df -B1 --output=avail /home | awk 'NR==2 {print $1}')"
AVAILABLE_MEMORY_KB="$(awk '/MemAvailable/ {print $2}' /proc/meminfo)"
[[ "$AVAILABLE_HOME_BYTES" =~ ^[0-9]+$ && "$AVAILABLE_MEMORY_KB" =~ ^[0-9]+$ ]] || die 'could not measure free disk and available memory.'
(( AVAILABLE_HOME_BYTES >= 20 * 1024 * 1024 * 1024 )) || die 'less than the existing 20 GiB /home build minimum is available.'
(( AVAILABLE_MEMORY_KB >= 8 * 1024 * 1024 )) || die 'less than the existing 8 GiB MemAvailable build minimum is available.'
printf 'Pre-build capacity: /home=%s bytes MemAvailable=%s KiB\n' "$AVAILABLE_HOME_BYTES" "$AVAILABLE_MEMORY_KB"
DEMO_BASELINE_IDS="$(healthy_demo_ids)" || die 'persistent Dusema demo is not fully healthy before the build.'

IMAGE_CREATED=0
if docker image inspect "$IMAGE" >/dev/null 2>&1; then
  die 'unique image tag already exists; refusing to overwrite it.'
fi
docker buildx build --pull=false --platform linux/arm64 --load \
  --label "com.dusema.owner=dusema-delivery-preflight" \
  --label "com.dusema.source-sha=$SHA" \
  --tag "$IMAGE" --file "$SOURCE/deploy/Dockerfile.api" "$SOURCE"
IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$IMAGE")"
[[ -n "$IMAGE_ID" ]] || die 'built image identity is unavailable.'
IMAGE_CREATED=1
IMAGE_PLATFORM="$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$IMAGE")" || die 'could not inspect the built image platform.'
image_is_linux_arm64 "${IMAGE_PLATFORM%%/*}" "${IMAGE_PLATFORM#*/}" || die 'built image is not linux/arm64.'
[[ "$(docker image inspect --format '{{index .Config.Labels "com.dusema.source-sha"}}' "$IMAGE")" == "$SHA" ]] ||
  die 'built image source SHA label does not match.'
[[ "$(healthy_demo_ids)" == "$DEMO_BASELINE_IDS" ]] || die 'persistent Dusema demo health changed during the image build.'

if project_resource_state; then
  die 'generated Compose project already has resources; refusing to touch them.'
else
  resource_status=$?
  [[ "$resource_status" == 1 ]] || die 'could not verify absence of generated Compose project resources.'
fi
[[ ! -e "$ENV_FILE" && ! -L "$ENV_FILE" ]] || die 'runner.env path collision; preserving the existing path.'
delivery_secret_assert_absent "$SECRETS" || die 'secrets directory path collision; preserving the existing path.'
SECRETS_ID="$(delivery_secret_create_directory "$SECRETS")" || die 'could not create or verify the protected secrets directory.'
SECRETS_CREATED=1
delivery_secret_assert_directory "$SECRETS" "$SECRETS_ID" || die 'secrets directory owner or permissions are invalid.'

create_secret_file() {
  local target="$1" identity name
  [[ "$target" == "$SECRETS/"* ]] || die 'secret file path is outside the protected directory.'
  name="${target#"$SECRETS"/}"
  [[ "$name" != */ ]] || die 'secret file name is invalid.'
  identity="$(delivery_secret_create_file "$SECRETS" "$SECRETS_ID" "$name")" ||
    die 'secret file collision, type, owner, or permission validation failed.'
  [[ "$identity" =~ ^[0-9]+:[0-9]+$ ]] || die 'could not record the exclusive secret file identity.'
  SECRET_PATHS+=("$target")
  SECRET_IDS+=("$identity")
}

write_secret() {
  local prompt="$1" target="$2" value='' expected_id='' index
  for index in "${!SECRET_PATHS[@]}"; do
    if [[ "${SECRET_PATHS[$index]}" == "$target" ]]; then expected_id="${SECRET_IDS[$index]}"; fi
  done
  [[ -n "$expected_id" && "$target" == "$SECRETS/"* ]] || die 'secret file is not an exclusively created path.'
  local name="${target#"$SECRETS"/}"
  delivery_secret_assert_file "$SECRETS" "$SECRETS_ID" "$name" "$expected_id" 000 ||
    die 'secret file identity, type, owner, or permissions changed.'
  IFS= read -r -s -p "$prompt: " value </dev/tty
  printf '\n' >/dev/tty
  [[ -n "$value" ]] || die 'empty credential input is refused.'
  if ! printf '%s' "$value" | delivery_secret_write_from_stdin "$SECRETS" "$SECRETS_ID" "$name" "$expected_id"; then
    unset value
    die 'secret write or post-write metadata validation failed.'
  fi
  unset value
  delivery_secret_assert_file "$SECRETS" "$SECRETS_ID" "$name" "$expected_id" 440 ||
    die 'secret file owner or permissions are invalid.'
}

if [[ "$PROVIDER" == r2 ]]; then
  read -r -p 'R2 endpoint (non-secret, exact HTTPS endpoint): ' R2_ENDPOINT
  [[ "$R2_ENDPOINT" != *$'\n'* && "$R2_ENDPOINT" =~ ^https://[A-Fa-f0-9]{32}(\.(eu|us|fedramp))?\.r2\.cloudflarestorage\.com$ ]] ||
    die 'R2 endpoint does not match the expected Cloudflare account endpoint shape.'
  DUSEMA_R2_PREFLIGHT_SECRETS_DIR="$SECRETS"
  DUSEMA_R2_ENDPOINT="$R2_ENDPOINT"
  DUSEMA_R2_BUCKET=dusema-dev-private
  COMPOSE_YAML="$SOURCE/deploy/vps-dev/compose.delivery-preflight-r2.yaml"
  SECRET_NAMES=(r2-access-key-id r2-secret-access-key)
else
  DUSEMA_OCI_PREFLIGHT_SECRETS_DIR="$SECRETS"
  DUSEMA_EXTERNAL_EMAIL_FROM=no-reply@dusema.com
  DUSEMA_OCI_SMTP_HOST=smtp.email.sa-bogota-1.oci.oraclecloud.com
  COMPOSE_YAML="$SOURCE/deploy/vps-dev/compose.delivery-preflight-oci.yaml"
  SECRET_NAMES=(oci-smtp-user oci-smtp-password)
fi

[[ ! -e "$ENV_FILE" && ! -L "$ENV_FILE" ]] || die 'runner.env path collision; refusing overwrite.'
( set -o noclobber; umask 077; : > "$ENV_FILE" )
ENV_CREATED=1
ENV_ID="$(directory_identity "$ENV_FILE")"
{
  printf 'DUSEMA_PREFLIGHT_SHA=%s\n' "$SHA"
  printf 'DUSEMA_PREFLIGHT_IMAGE=%s\n' "$IMAGE"
  if [[ "$PROVIDER" == r2 ]]; then
    printf 'DUSEMA_R2_PREFLIGHT_SECRETS_DIR=%s\nDUSEMA_R2_ENDPOINT=%s\nDUSEMA_R2_BUCKET=dusema-dev-private\n' "$SECRETS" "$R2_ENDPOINT"
  else
    printf 'DUSEMA_OCI_PREFLIGHT_SECRETS_DIR=%s\nDUSEMA_EXTERNAL_EMAIL_FROM=no-reply@dusema.com\nDUSEMA_OCI_SMTP_HOST=smtp.email.sa-bogota-1.oci.oraclecloud.com\n' "$SECRETS"
  fi
} >> "$ENV_FILE"
chmod 0600 -- "$ENV_FILE"
[[ "$(stat -c '%u:%a' -- "$ENV_FILE")" == "$(id -u):600" ]] || die 'runner.env owner or permissions are invalid.'

for secret_name in "${SECRET_NAMES[@]}"; do create_secret_file "$SECRETS/$secret_name"; done

# Check interpolation with protected empty secret files before requesting credentials.
COMPOSE=(docker compose --project-name "$PROJECT" --env-file "$ENV_FILE" --file "$COMPOSE_YAML")
if ! (
  unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES \
    DUSEMA_PREFLIGHT_SHA DUSEMA_PREFLIGHT_IMAGE \
    DUSEMA_R2_PREFLIGHT_SECRETS_DIR DUSEMA_R2_ENDPOINT DUSEMA_R2_BUCKET \
    DUSEMA_OCI_PREFLIGHT_SECRETS_DIR DUSEMA_EXTERNAL_EMAIL_FROM DUSEMA_OCI_SMTP_HOST
  "${COMPOSE[@]}" config --quiet
); then
  die 'Compose configuration validation failed before credential entry.'
fi

if [[ "$PROVIDER" == r2 ]]; then
  write_secret 'R2 access key ID' "$SECRETS/r2-access-key-id"
  write_secret 'R2 secret access key' "$SECRETS/r2-secret-access-key"
else
  write_secret 'OCI SMTP username' "$SECRETS/oci-smtp-user"
  write_secret 'OCI SMTP password' "$SECRETS/oci-smtp-password"
fi

unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES \
  DUSEMA_PREFLIGHT_SHA DUSEMA_PREFLIGHT_IMAGE \
  DUSEMA_R2_PREFLIGHT_SECRETS_DIR DUSEMA_R2_ENDPOINT DUSEMA_R2_BUCKET \
  DUSEMA_OCI_PREFLIGHT_SECRETS_DIR DUSEMA_EXTERNAL_EMAIL_FROM DUSEMA_OCI_SMTP_HOST
"${COMPOSE[@]}" config --quiet
if project_resource_state; then
  die 'Compose project resources appeared before start; preserving the collision.'
else
  resource_status=$?
  [[ "$resource_status" == 1 ]] || die 'could not re-verify absence of generated Compose project resources.'
fi
[[ "$(healthy_demo_ids)" == "$DEMO_BASELINE_IDS" ]] || die 'persistent Dusema demo health changed before the provider request.'

printf 'LAB=%s PROJECT=%s IMAGE=%s IMAGE_ID=%s\n' "$LAB" "$PROJECT" "$IMAGE" "$IMAGE_ID"
printf 'ATTEMPT_STARTED_UTC=%s\nIMAGE_ID=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$IMAGE_ID" >> "$JOURNAL"
COMPOSE_RUN_STARTED=1
if [[ "$PROVIDER" == r2 ]]; then
  set +e
  "${COMPOSE[@]}" run --pull never --rm --no-deps delivery-preflight-r2 \
    --r2-write --confirm-r2-bucket=dusema-dev-private
  PREFLIGHT_STATUS=$?
  set -e
else
  set +e
  "${COMPOSE[@]}" run --pull never --rm --no-deps delivery-preflight-oci \
    --smtp-verify --confirm-smtp-connect
  PREFLIGHT_STATUS=$?
  set -e
fi
printf 'RETURNED_STATUS=%s\nRETURNED_UTC=%s\n' "$PREFLIGHT_STATUS" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$JOURNAL"
if [[ "$(healthy_demo_ids)" != "$DEMO_BASELINE_IDS" ]]; then
  printf '%s\n' 'Persistent Dusema demo health changed during the preflight; do not retry.' >&2
  [[ "$PREFLIGHT_STATUS" != 0 ]] || PREFLIGHT_STATUS=1
fi
exit "$PREFLIGHT_STATUS"
