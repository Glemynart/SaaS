#!/usr/bin/env bash
set -Eeuo pipefail

readonly ROOT=/home/ubuntu/dusema-dev-clean
readonly SOURCE="$ROOT/source"
readonly DEMO_PROJECT=dusema-dev-clean-demo
readonly DEMO_ENV="$ROOT/config/demo.env"
readonly DEMO=(
  docker compose
  --project-name "$DEMO_PROJECT"
  --env-file "$DEMO_ENV"
  --file "$SOURCE/deploy/local-staging/compose.yaml"
  --file "$SOURCE/deploy/vps-dev/compose.demo.yaml"
)

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

acquire_lifecycle_lock() {
  local lock_file="$ROOT/config/.dusema-lifecycle.lock"
  local directory_metadata directory_owner directory_mode lock_metadata
  [[ -d "$ROOT/config" && ! -L "$ROOT/config" ]] || fail 'The Dusema config directory is missing or is a symlink.'
  directory_metadata="$(stat -c '%u:%a' "$ROOT/config")"
  directory_owner="${directory_metadata%%:*}"
  directory_mode="${directory_metadata#*:}"
  [[ "$directory_owner" == "$(id -u)" ]] || fail 'The Dusema config directory has an unexpected owner.'
  (( (8#$directory_mode & 0022) == 0 )) || fail 'The Dusema config directory is writable by another user.'
  command -v flock >/dev/null 2>&1 || fail 'The util-linux flock command is required for serialized Dusema lifecycle operations.'

  [[ ! -L "$lock_file" ]] || fail 'The Dusema lifecycle lock path must not be a symlink.'
  if [[ ! -e "$lock_file" ]]; then
    (umask 077; set -o noclobber; : > "$lock_file") 2>/dev/null || \
      [[ -f "$lock_file" && ! -L "$lock_file" ]] || fail 'Could not create the Dusema lifecycle lock safely.'
  fi
  [[ -f "$lock_file" && ! -L "$lock_file" ]] || fail 'The Dusema lifecycle lock is not a regular file.'
  lock_metadata="$(stat -c '%u:%a' "$lock_file")"
  [[ "$lock_metadata" == "$(id -u):600" ]] || fail 'The Dusema lifecycle lock owner or permissions are invalid.'
  exec {lifecycle_lock_fd}>"$lock_file"
  flock -n "$lifecycle_lock_fd" || fail 'Another Dusema lifecycle operation is already running.'
}

[[ "$(id -un)" == ubuntu ]] || fail 'Run this command as ubuntu.'
[[ -d "$ROOT" && ! -L "$ROOT" ]] || fail 'The Dusema root is missing or is a symlink.'
[[ -d "$SOURCE" && ! -L "$SOURCE" ]] || fail 'The Dusema source directory is missing or is a symlink.'
[[ -f "$DEMO_ENV" && ! -L "$DEMO_ENV" ]] || fail 'The demo Compose environment file is missing or is a symlink.'
[[ "$(stat -c '%u:%a' "$DEMO_ENV")" == "$(id -u):600" ]] || fail 'The demo environment file owner or permissions are invalid.'

assert_demo_container() {
  local service="$1" id owner project
  id="$("${DEMO[@]}" ps --all --quiet "$service")"
  [[ -n "$id" && "$id" != *$'\n'* ]] || fail "Dusema demo service '$service' is not uniquely installed."
  owner="$(docker inspect --format '{{ index .Config.Labels "com.dusema.owner" }}' "$id")"
  project="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$id")"
  [[ "$owner" == dusema-dev-clean && "$project" == "$DEMO_PROJECT" ]] || \
    fail "Dusema demo service '$service' does not match the authorized owner and Compose project."
}

assert_demo_services() {
  local service
  for service in postgres mail-sink api web; do
    assert_demo_container "$service"
  done
}

start_demo_container() {
  local service="$1" id
  assert_demo_container "$service"
  id="$("${DEMO[@]}" ps --all --quiet "$service")"
  docker start "$id" >/dev/null
}

wait_healthy() {
  local service="$1" id status attempts=0
  id="$("${DEMO[@]}" ps --all --quiet "$service")"
  while (( attempts < 60 )); do
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id")"
    case "$status" in
      healthy) return 0 ;;
      running) ;;
      unhealthy|exited|dead) fail "Dusema demo service '$service' is $status." ;;
      *) ;;
    esac
    sleep 2
    ((attempts += 1))
  done
  fail "Timed out waiting for Dusema demo service '$service'."
}

initialize_demo() {
  local source_sha api_image web_image service id state attempts image resource
  local resource_prefix owner_path
  source_sha="$(demo_value DUSEMA_SOURCE_SHA)" || fail 'The demo config does not have one source SHA.'
  assert_pinned_source "$source_sha"
  assert_demo_networks
  resource_prefix="$(demo_value DUSEMA_STAGING_RESOURCE_PREFIX)" || fail 'The demo resource prefix is missing.'
  owner_path="$(demo_value DUSEMA_STAGING_OWNER_PATH)" || fail 'The demo owner path is missing.'
  [[ "$resource_prefix" == "$DEMO_PROJECT" && "$owner_path" == "$SOURCE/deploy/vps-dev" ]] || \
    fail 'Demo volume prefix or owner path is not the authorized project identity.'
  source "$SOURCE/deploy/vps-dev/demo-volume-identity.sh"
  api_image="$(demo_value DUSEMA_API_IMAGE)" || fail 'The demo API image is not uniquely configured.'
  web_image="$(demo_value DUSEMA_WEB_IMAGE)" || fail 'The demo Web image is not uniquely configured.'
  [[ "$api_image" == "dusema-dev-clean-api:$source_sha" && "$web_image" == "dusema-dev-clean-web:$source_sha" ]] || \
    fail 'API/Web image tags are not scoped to the pinned source SHA.'
  [[ "$(uname -m)" == aarch64 ]] || fail 'Initial Dusema installation requires the native ARM64 host.'
  [[ "$(docker info --format '{{.OSType}}/{{.Architecture}}')" == linux/aarch64 ||
     "$(docker info --format '{{.OSType}}/{{.Architecture}}')" == linux/arm64 ]] || \
    fail 'Docker is not reporting the native Linux ARM64 architecture.'

  if [[ -n "$("${DEMO[@]}" ps --all --quiet)" ]]; then
    fail 'Dusema Compose containers already exist. Initialization never overwrites or replaces an existing database.'
  fi
  for resource in \
    "$DEMO_PROJECT-postgres-data" "$DEMO_PROJECT-api-secrets" \
    "$DEMO_PROJECT-migrator-secrets" "$DEMO_PROJECT-postgres-secrets" \
    "$DEMO_PROJECT-db-bootstrap-secrets" "$DEMO_PROJECT-db-maintenance-secrets" \
    "$DEMO_PROJECT-audit-provisioner-secrets" "$DEMO_PROJECT-postgres-integration-secrets" \
    "$DEMO_PROJECT-uploads"; do
    if docker volume inspect "$resource" >/dev/null 2>&1; then
      fail 'A Dusema target volume already exists. Initialization will not reuse or delete existing data.'
    fi
  done
  for resource in "$DEMO_PROJECT-database" "$DEMO_PROJECT-frontend" "$DEMO_PROJECT-mail"; do
    if docker network inspect "$resource" >/dev/null 2>&1; then
      fail 'A Dusema target network already exists. Initialization will not reuse or delete existing resources.'
    fi
  done

  "${DEMO[@]}" build --pull=false api web
  for image in "$api_image" "$web_image"; do
    [[ "$(docker image inspect --format '{{.Architecture}}' "$image")" == arm64 ]] || \
      fail 'A built API/Web image is not ARM64.'
  done

  dusema_create_demo_volumes "$resource_prefix" "$owner_path" || \
    fail 'Persistent Dusema volumes could not be provisioned safely; created resources were preserved for diagnosis.'

  "${DEMO[@]}" --profile initialize run --rm --no-deps --pull never secret-materializer
  "${DEMO[@]}" up --detach --no-deps --pull never postgres mail-sink
  wait_healthy postgres
  wait_healthy mail-sink
  "${DEMO[@]}" --profile initialize up --detach --no-build --pull never finalize-demo-bootstrap

  id="$("${DEMO[@]}" ps --all --quiet finalize-demo-bootstrap)"
  [[ -n "$id" && "$id" != *$'\n'* ]] || fail 'The one-shot Dusema bootstrap finalizer is missing.'
  attempts=0
  while (( attempts < 120 )); do
    state="$(docker inspect --format '{{.State.Status}}' "$id")"
    case "$state" in
      exited)
        [[ "$(docker inspect --format '{{.State.ExitCode}}' "$id")" == 0 ]] || \
          fail 'Initial Dusema schema setup failed; all created synthetic resources were preserved for diagnosis.'
        break
        ;;
      running) ;;
      *) fail "Initial Dusema schema setup stopped in state '$state'; resources were preserved." ;;
    esac
    sleep 2
    ((attempts += 1))
  done
  (( attempts < 120 )) || fail 'Timed out waiting for the one-shot Dusema schema setup.'

  "${DEMO[@]}" --profile operations run --rm --no-deps --pull never verify-runtime-role
  "${DEMO[@]}" up --detach --no-deps --no-build --pull never api
  wait_healthy api
  "${DEMO[@]}" up --detach --no-deps --no-build --pull never web
  id="$("${DEMO[@]}" ps --all --quiet web)"
  [[ -n "$id" && "$(docker inspect --format '{{.State.Status}}' "$id")" == running ]] || \
    fail 'Dusema Web failed to start after the clean installation.'
  printf 'PASS: clean Dusema Dev initialized from %s; bootstrap was finalized; runtime API/Web use no initialization dependencies.\n' "$source_sha"
}

demo_value() {
  local key="$1"
  awk -F= -v key="$key" '$1 == key { print substr($0, index($0, "=") + 1); found++ } END { if (found != 1) exit 1 }' "$DEMO_ENV"
}

assert_demo_networks() {
  local source_sha network_source_sha frontend_subnet database_subnet mail_subnet resource_prefix owner_path
  source_sha="$(demo_value DUSEMA_SOURCE_SHA)" || fail 'The demo config does not have one source SHA.'
  assert_pinned_source "$source_sha"
  source "$SOURCE/deploy/vps-dev/demo-network-identity.sh"
  network_source_sha="$(demo_value DUSEMA_NETWORK_SOURCE_SHA)" || fail 'The demo config does not have one network source SHA.'
  [[ "$network_source_sha" =~ ^[0-9a-f]{40}$ ]] || fail 'The demo network source SHA is invalid.'
  frontend_subnet="$(demo_value DUSEMA_STAGING_FRONTEND_SUBNET)" || fail 'The demo frontend CIDR is missing or duplicated.'
  database_subnet="$(demo_value DUSEMA_STAGING_DATABASE_SUBNET)" || fail 'The demo database CIDR is missing or duplicated.'
  mail_subnet="$(demo_value DUSEMA_STAGING_MAIL_SUBNET)" || fail 'The demo mail CIDR is missing or duplicated.'
  resource_prefix="$(demo_value DUSEMA_STAGING_RESOURCE_PREFIX)" || fail 'The demo resource prefix is missing or duplicated.'
  owner_path="$(demo_value DUSEMA_STAGING_OWNER_PATH)" || fail 'The demo owner path is missing or duplicated.'
  [[ "$resource_prefix" == "$DEMO_PROJECT" &&
     "$owner_path" == "$SOURCE/deploy/vps-dev" ]] || fail 'Demo Compose resource prefix or owner path is not the authorized project identity.'
  dusema_verify_demo_networks "$network_source_sha" "$frontend_subnet" "$database_subnet" "$mail_subnet" >/dev/null || \
    fail 'Dusema demo network identity failed; no Compose operation was started.'
}

assert_demo_volumes() {
  local resource_prefix owner_path
  resource_prefix="$(demo_value DUSEMA_STAGING_RESOURCE_PREFIX)" || fail 'The demo resource prefix is missing or duplicated.'
  owner_path="$(demo_value DUSEMA_STAGING_OWNER_PATH)" || fail 'The demo owner path is missing or duplicated.'
  source "$SOURCE/deploy/vps-dev/demo-volume-identity.sh"
  dusema_verify_demo_volumes "$resource_prefix" "$owner_path" || \
    fail 'Dusema volume identity failed; no Compose operation was started.'
}

assert_pinned_source() {
  local configured_sha="$1" checkout_sha
  [[ "$configured_sha" =~ ^[0-9a-f]{40}$ ]] || fail 'The demo config SHA is invalid.'
  checkout_sha="$(git -C "$SOURCE" rev-parse HEAD)"
  [[ "$checkout_sha" == "$configured_sha" ]] || fail 'The source checkout and demo config SHA differ.'
  [[ -z "$(git -C "$SOURCE" status --porcelain)" ]] || fail 'The source checkout is not clean.'
}

postgres_snapshot() {
  local id snapshot
  id="$("${DEMO[@]}" ps --all --quiet postgres)"
  [[ -n "$id" && "$id" != *$'\n'* ]] || fail 'Dusema PostgreSQL is not uniquely installed.'
  snapshot="$(docker inspect --format '{{.Id}}|{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$id")"
  [[ "$snapshot" == *'|'* && "${snapshot#*|}" == "$DEMO_PROJECT-postgres-data" ]] || \
    fail 'Dusema PostgreSQL does not use its exact named demo data volume.'
  printf '%s' "$snapshot"
}

assert_postgres_unchanged() {
  local expected="$1" actual
  actual="$(postgres_snapshot)"
  [[ "$actual" == "$expected" ]] || fail 'PostgreSQL container or persistent data volume changed during schema upgrade.'
}

maintenance_action() {
  local action="$1"
  assert_demo_networks
  assert_demo_volumes
  "${DEMO[@]}" --profile operations run --rm --no-deps --pull never migration-maintenance "$action"
}

maintenance_status() {
  local output status
  if output="$(maintenance_action status)"; then
    status=0
  else
    status=$?
  fi
  case "$status:$output" in
    '0:migration_memberships=none'|'0:migration_memberships=expected-set-only')
      printf '%s' "$output"
      ;;
    '3:migration_memberships=unexpected')
      printf '%s' "$output"
      ;;
    *)
      fail 'Maintenance identity/status check failed; schema upgrade stopped before taking the API offline.'
      ;;
  esac
}

recover_residual_memberships() {
  local state
  state="$(maintenance_status)"
  if [[ "$state" != migration_memberships=none ]]; then
    maintenance_action revoke >/dev/null || fail 'Residual migration memberships could not be revoked; no migration was started.'
    state="$(maintenance_status)"
    [[ "$state" == migration_memberships=none ]] || fail 'Residual migration memberships remain after recovery; no migration was started.'
  fi
}

assert_maintenance_volume() {
  local volume="$DEMO_PROJECT-db-maintenance-secrets" owner project
  docker volume inspect "$volume" >/dev/null 2>&1 || \
    fail 'This database predates the maintenance identity. A clean Dusema database installation is required; no upgrade was attempted.'
  owner="$(docker volume inspect --format '{{ index .Labels "com.dusema.owner" }}' "$volume")"
  project="$(docker volume inspect --format '{{ index .Labels "com.docker.compose.project" }}' "$volume")"
  [[ "$owner" == dusema-dev-clean && "$project" == "$DEMO_PROJECT" ]] || \
    fail 'Maintenance secret volume ownership does not match the Dusema demo project.'
}

recover_migration_memberships() {
  local postgres_id state
  assert_demo_volumes
  assert_demo_networks
  assert_demo_container postgres
  postgres_id="$("${DEMO[@]}" ps --all --quiet postgres)"
  [[ "$(docker inspect --format '{{.State.Status}}' "$postgres_id")" == running ]] || fail 'Start Dusema PostgreSQL before membership recovery.'
  wait_healthy postgres
  assert_maintenance_volume
  recover_residual_memberships
  state="$(maintenance_status)"
  [[ "$state" == migration_memberships=none ]] || fail 'Migration membership recovery did not reach the empty state.'
  printf '%s\n' 'PASS: no temporary migrator memberships remain; no schema or runtime service was changed.'
}

upgrade_cleanup() {
  local original_status=$?
  trap - EXIT INT TERM
  if [[ "${upgrade_membership_may_exist:-0}" == 1 ]]; then
    if ! maintenance_action revoke >/dev/null; then
      printf '%s\n' 'URGENT: maintenance revocation failed. Leave API/Web stopped and run the documented recovery command.' >&2
      exit 1
    fi
    local status_output
    if ! status_output="$(maintenance_status)" || [[ "$status_output" != migration_memberships=none ]]; then
      printf '%s\n' 'URGENT: residual migration membership remains. Leave API/Web stopped and run the documented recovery command.' >&2
      exit 1
    fi
  fi
  if [[ "${upgrade_runtime_may_be_running:-0}" == 1 && "${upgrade_complete:-0}" != 1 ]]; then
    if ! "${DEMO[@]}" stop web api >/dev/null 2>&1; then
      printf '%s\n' 'URGENT: API/Web could not be confirmed stopped after a failed recreation; inspect the Dusema Compose project before retrying.' >&2
      exit 1
    fi
  fi
  exit "$original_status"
}

upgrade_schema() {
  local source_sha api_image web_image snapshot
  local api_id web_id state status_output
  source_sha="$(demo_value DUSEMA_SOURCE_SHA)" || fail 'The demo config does not have one source SHA.'
  assert_pinned_source "$source_sha"
  assert_demo_networks
  assert_demo_volumes
  api_image="$(demo_value DUSEMA_API_IMAGE)" || fail 'The demo API image is not uniquely configured.'
  web_image="$(demo_value DUSEMA_WEB_IMAGE)" || fail 'The demo Web image is not uniquely configured.'
  [[ "$api_image" == "dusema-dev-clean-api:$source_sha" && "$web_image" == "dusema-dev-clean-web:$source_sha" ]] || \
    fail 'API/Web image tags are not scoped to the pinned source SHA.'
  [[ "$(uname -m)" == aarch64 ]] || fail 'Schema upgrades require the native ARM64 Dusema host.'
  [[ "$(docker info --format '{{.OSType}}/{{.Architecture}}')" == linux/aarch64 ||
     "$(docker info --format '{{.OSType}}/{{.Architecture}}')" == linux/arm64 ]] || \
    fail 'Docker is not reporting the native Linux ARM64 architecture.'

  assert_demo_services
  local postgres_id api_status web_status
  postgres_id="$("${DEMO[@]}" ps --all --quiet postgres)"
  [[ "$(docker inspect --format '{{.State.Status}}' "$postgres_id")" == running ]] || fail 'Start Dusema PostgreSQL before upgrading.'
  wait_healthy postgres
  snapshot="$(postgres_snapshot)"
  assert_maintenance_volume

  "${DEMO[@]}" build --pull=false api web
  for image in "$api_image" "$web_image"; do
    [[ "$(docker image inspect --format '{{.Architecture}}' "$image")" == arm64 ]] || \
      fail 'A built API/Web image is not ARM64.'
  done

  recover_residual_memberships
  api_id="$("${DEMO[@]}" ps --all --quiet api)"
  web_id="$("${DEMO[@]}" ps --all --quiet web)"
  api_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$api_id")"
  web_status="$(docker inspect --format '{{.State.Status}}' "$web_id")"
  [[ "$api_status" == healthy && "$web_status" == running ]] || fail 'API and Web must be healthy/running after maintenance recovery and before an upgrade.'
  upgrade_membership_may_exist=0
  upgrade_runtime_may_be_running=0
  upgrade_complete=0
  trap upgrade_cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  docker stop "$web_id" "$api_id" >/dev/null
  state="$(maintenance_status)"
  [[ "$state" == migration_memberships=none ]] || fail 'Membership recovery did not settle to the empty state before downtime.'

  upgrade_membership_may_exist=1
  maintenance_action grant >/dev/null
  state="$(maintenance_status)"
  [[ "$state" == migration_memberships=expected-set-only ]] || fail 'Temporary migration membership grant was not verified.'
  "${DEMO[@]}" --profile operations run --rm --no-deps --pull never migration-membership-probe
  "${DEMO[@]}" --profile operations run --rm --no-deps --pull never migrator
  maintenance_action revoke >/dev/null
  state="$(maintenance_status)"
  [[ "$state" == migration_memberships=none ]] || fail 'Migration memberships remain after the migration.'
  upgrade_membership_may_exist=0

  "${DEMO[@]}" --profile operations run --rm --no-deps --pull never verify-migration-state
  "${DEMO[@]}" --profile operations run --rm --no-deps --pull never verify-runtime-role
  assert_postgres_unchanged "$snapshot"

  upgrade_runtime_may_be_running=1
  "${DEMO[@]}" up --detach --no-deps --force-recreate --no-build --pull never api web
  wait_healthy api
  local new_api_id new_web_id
  new_api_id="$("${DEMO[@]}" ps --all --quiet api)"
  new_web_id="$("${DEMO[@]}" ps --all --quiet web)"
  [[ "$(docker inspect --format '{{.State.Status}}' "$new_web_id")" == running ]] || fail 'Updated Dusema Web did not start.'
  [[ "$(docker inspect --format '{{.Config.Image}}' "$new_api_id")" == "$api_image" &&
     "$(docker inspect --format '{{.Config.Image}}' "$new_web_id")" == "$web_image" ]] || \
    fail 'API/Web are not running the SHA-scoped images that were just built.'
  docker exec "$new_api_id" node /opt/verify-runtime-role.cjs >/dev/null || fail 'Updated API runtime privilege verification failed.'
  assert_postgres_unchanged "$snapshot"
  upgrade_complete=1
  trap - EXIT INT TERM
  printf 'PASS: Dusema schema upgraded at %s; migration memberships are absent; API/Web are healthy on native ARM64; PostgreSQL container and data volume are unchanged.\n' "$source_sha"
}

show_validation_e2e() {
  local short_sha="$1"
  [[ "$short_sha" =~ ^[0-9a-f]{8}$ ]] || fail 'Pass the eight-character SHA suffix for a prepared disposable validation project.'
  local project="dusema-dev-clean-validation-e2e-$short_sha"
  local env_file="$ROOT/config/validation-e2e-$short_sha.env"
  [[ -f "$env_file" && ! -L "$env_file" ]] || fail 'The SHA-scoped validation Compose environment is missing or is a symlink.'
  [[ "$(stat -c '%u:%a' "$env_file")" == "$(id -u):600" ]] || fail 'The validation Compose environment owner or permissions are invalid.'
  local validation=(
    docker compose
    --project-name "$project"
    --env-file "$env_file"
    --file "$SOURCE/deploy/local-staging/compose.yaml"
    --file "$SOURCE/deploy/vps-dev/compose.validation.yaml"
  )
  local service id owner actual_project exit_code
  for service in postgres mail-sink api web web-tls e2e-fixture-role-provisioner verify-runtime-role; do
    id="$("${validation[@]}" --profile initialize --profile validation --profile e2e ps --all --quiet "$service")"
    [[ -n "$id" && "$id" != *$'\n'* ]] || fail "Disposable validation service '$service' is not uniquely installed."
    owner="$(docker inspect --format '{{ index .Config.Labels "com.dusema.owner" }}' "$id")"
    actual_project="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$id")"
    [[ "$owner" == dusema-dev-clean-validation && "$actual_project" == "$project" ]] || \
      fail "Disposable validation service '$service' does not match its owner and project."
  done
  id="$("${validation[@]}" --profile initialize --profile validation --profile e2e ps --all --quiet e2e-fixture-role-provisioner)"
  exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$id")"
  [[ "$exit_code" == 0 ]] || fail 'The dedicated E2E fixture role provisioning did not complete successfully.'
  id="$("${validation[@]}" --profile initialize --profile validation --profile e2e ps --all --quiet verify-runtime-role)"
  exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$id")"
  [[ "$exit_code" == 0 ]] || fail 'The restricted runtime role verification did not complete successfully.'
  for service in database-role-bootstrap initial-migrator initial-migration-membership-probe migration-maintenance-provisioner postgres-rls-integration catalog-seed audit-key-provisioner revoke-migrator-function-owner finalize-database-bootstrap; do
    id="$("${validation[@]}" --profile initialize --profile validation --profile e2e ps --all --quiet "$service")"
    [[ -n "$id" ]] || fail "Disposable validation one-shot service '$service' is missing."
    exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$id")"
    [[ "$exit_code" == 0 ]] || fail "Disposable validation one-shot service '$service' did not complete successfully."
  done
  for service in postgres mail-sink api web web-tls; do
    id="$("${validation[@]}" --profile initialize --profile validation --profile e2e ps --all --quiet "$service")"
    [[ "$(docker inspect --format '{{.State.Status}}' "$id")" == running ]] || fail "Disposable validation service '$service' is not running."
  done
  "${validation[@]}" --profile initialize --profile validation --profile e2e run --rm --no-deps e2e
}

command="${1:-}"
case "$command" in
  initialize|start|stop|recover-migration-memberships|upgrade-schema|seed)
    acquire_lifecycle_lock
    ;;
esac

case "$command" in
  start)
    assert_demo_networks
    assert_demo_volumes
    assert_demo_services
    start_demo_container postgres
    start_demo_container mail-sink
    wait_healthy postgres
    wait_healthy mail-sink
    "${DEMO[@]}" --profile operations run --rm --no-deps --pull never verify-runtime-role
    start_demo_container api
    wait_healthy api
    start_demo_container web
    id="$("${DEMO[@]}" ps --all --quiet web)"
    [[ "$(docker inspect --format '{{.State.Status}}' "$id")" == running ]] || fail 'Dusema Web did not start.'
    printf '%s\n' 'Dusema demo started. One-shot bootstrap and migration services were not invoked.'
    ;;
  stop)
    assert_demo_services
    "${DEMO[@]}" stop web api mail-sink postgres
    ;;
  status)
    assert_demo_networks
    assert_demo_services
    "${DEMO[@]}" ps --all
    ;;
  resources)
    for owner in dusema-dev-clean dusema-dev-clean-validation; do
      ids="$(docker ps --quiet --filter "label=com.dusema.owner=$owner")"
      if [[ -n "$ids" ]]; then
        docker stats --no-stream $ids
      fi
    done
    df -h /home
    ;;
  recover-migration-memberships)
    [[ $# == 1 ]] || fail 'recover-migration-memberships accepts no arguments.'
    recover_migration_memberships
    ;;
  upgrade-schema)
    [[ $# == 1 ]] || fail 'upgrade-schema accepts no arguments; prepare the pinned source/config first.'
    upgrade_schema
    ;;
  e2e)
    [[ $# == 2 ]] || fail 'Usage: dusema-dev.sh e2e <8-character-validation-SHA-suffix>'
    show_validation_e2e "$2"
    ;;
  seed)
    [[ $# == 3 ]] || fail 'Usage: dusema-dev.sh seed <tenant-UUID> <admin-UUID>'
    [[ "$2" =~ ^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$ ]] || fail 'Tenant identifier must be a UUID.'
    [[ "$3" =~ ^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$ ]] || fail 'Administrator identifier must be a UUID.'
    assert_demo_networks
    assert_demo_volumes
    assert_demo_services
    id="$("${DEMO[@]}" ps --all --quiet postgres)"
    [[ "$(docker inspect --format '{{.State.Status}}' "$id")" == running ]] || fail 'Start the Dusema demo database before seeding.'
    wait_healthy postgres
    "${DEMO[@]}" --profile operations run --rm --no-deps --pull never verify-runtime-role
    "${DEMO[@]}" --profile operations --profile demo-seed run --rm --no-deps --pull never \
      -e "FINANCIAL_DEMO_SEED_TENANT_ID=$2" \
      financial-demo-seed --tenant-id "$2" --actor-id "$3" --confirm-demo
    ;;
  initialize)
    [[ $# == 1 ]] || fail 'initialize accepts no arguments; source SHA and configuration must already be verified.'
    initialize_demo
    ;;
  *)
    fail 'Usage: dusema-dev.sh {initialize|start|stop|status|resources|recover-migration-memberships|upgrade-schema|seed <tenant-UUID> <admin-UUID>|e2e <validation-SHA-suffix>}'
    ;;
esac
