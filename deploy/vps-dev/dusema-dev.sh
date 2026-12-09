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
    id="$("${validation[@]}" --profile validation --profile e2e ps --all --quiet "$service")"
    [[ -n "$id" && "$id" != *$'\n'* ]] || fail "Disposable validation service '$service' is not uniquely installed."
    owner="$(docker inspect --format '{{ index .Config.Labels "com.dusema.owner" }}' "$id")"
    actual_project="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$id")"
    [[ "$owner" == dusema-dev-clean-validation && "$actual_project" == "$project" ]] || \
      fail "Disposable validation service '$service' does not match its owner and project."
  done
  id="$("${validation[@]}" --profile validation --profile e2e ps --all --quiet e2e-fixture-role-provisioner)"
  exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$id")"
  [[ "$exit_code" == 0 ]] || fail 'The dedicated E2E fixture role provisioning did not complete successfully.'
  id="$("${validation[@]}" --profile validation --profile e2e ps --all --quiet verify-runtime-role)"
  exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$id")"
  [[ "$exit_code" == 0 ]] || fail 'The restricted runtime role verification did not complete successfully.'
  for service in database-role-bootstrap migrator postgres-rls-integration catalog-seed audit-key-provisioner revoke-migrator-function-owner finalize-database-bootstrap; do
    id="$("${validation[@]}" --profile validation --profile e2e ps --all --quiet "$service")"
    [[ -n "$id" ]] || fail "Disposable validation one-shot service '$service' is missing."
    exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$id")"
    [[ "$exit_code" == 0 ]] || fail "Disposable validation one-shot service '$service' did not complete successfully."
  done
  for service in postgres mail-sink api web web-tls; do
    id="$("${validation[@]}" --profile validation --profile e2e ps --all --quiet "$service")"
    [[ "$(docker inspect --format '{{.State.Status}}' "$id")" == running ]] || fail "Disposable validation service '$service' is not running."
  done
  "${validation[@]}" --profile validation --profile e2e run --rm --no-deps e2e
}

command="${1:-}"
case "$command" in
  start)
    assert_demo_services
    start_demo_container postgres
    start_demo_container mail-sink
    wait_healthy postgres
    wait_healthy mail-sink
    "${DEMO[@]}" --profile demo run --rm --no-deps verify-runtime-role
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
  e2e)
    [[ $# == 2 ]] || fail 'Usage: dusema-dev.sh e2e <8-character-validation-SHA-suffix>'
    show_validation_e2e "$2"
    ;;
  seed)
    [[ $# == 3 ]] || fail 'Usage: dusema-dev.sh seed <tenant-UUID> <admin-UUID>'
    [[ "$2" =~ ^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$ ]] || fail 'Tenant identifier must be a UUID.'
    [[ "$3" =~ ^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$ ]] || fail 'Administrator identifier must be a UUID.'
    assert_demo_services
    id="$("${DEMO[@]}" ps --all --quiet postgres)"
    [[ "$(docker inspect --format '{{.State.Status}}' "$id")" == running ]] || fail 'Start the Dusema demo database before seeding.'
    wait_healthy postgres
    "${DEMO[@]}" --profile demo-seed run --rm --no-deps \
      -e "FINANCIAL_DEMO_SEED_TENANT_ID=$2" \
      financial-demo-seed --tenant-id "$2" --actor-id "$3" --confirm-demo
    ;;
  *)
    fail 'Usage: dusema-dev.sh {start|stop|status|resources|seed <tenant-UUID> <admin-UUID>|e2e <validation-SHA-suffix>}'
    ;;
esac
