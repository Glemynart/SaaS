#!/usr/bin/env bash
set -Eeuo pipefail

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
source "$SCRIPT_DIR/demo-volume-identity.sh"

mock_mode=valid
created_count=0
readonly CONTAINER_ID=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef

docker() {
  local name logical owner project compose_logical owner_path dusema_project dusema_logical
  if [[ "$1" == volume && "$2" == inspect ]]; then
    if [[ "$3" != --format ]]; then
      [[ "$mock_mode" == all-missing ]] && return 1
      return 0
    fi
    name="$5"
    [[ "$name" == dusema-dev-clean-demo-* ]] || return 1
    [[ "$mock_mode" != missing-volume || "$name" != dusema-dev-clean-demo-postgres-data ]] || return 1
    case "${name#dusema-dev-clean-demo-}" in
      postgres-data) logical=postgres_data ;;
      api-secrets) logical=api_secrets ;;
      migrator-secrets) logical=migrator_secrets ;;
      postgres-secrets) logical=postgres_secrets ;;
      db-bootstrap-secrets) logical=database_bootstrap_secrets ;;
      db-maintenance-secrets) logical=database_maintenance_secrets ;;
      audit-provisioner-secrets) logical=audit_provisioner_secrets ;;
      postgres-integration-secrets) logical=postgres_integration_secrets ;;
      uploads) logical=uploads ;;
      *) return 1 ;;
    esac
    owner=dusema-dev-clean
    project=dusema-dev-clean-demo
    compose_logical="$logical"
    owner_path=/home/ubuntu/dusema-dev-clean/source/deploy/vps-dev
    dusema_project=
    dusema_logical=
    case "$mock_mode" in
      custom-only) project=; compose_logical=; dusema_project=dusema-dev-clean-demo; dusema_logical="$logical" ;;
      wrong-owner) owner=another-project ;;
      wrong-project) project=foreign-compose-project ;;
      wrong-logical) compose_logical=foreign-volume ;;
      wrong-owner-path) owner_path=/tmp/foreign-checkout ;;
    esac
    printf '%s|%s|%s|%s|%s|%s|%s\n' \
      "$name" "$owner" "$project" "$compose_logical" "$owner_path" "$dusema_project" "$dusema_logical"
    return 0
  fi

  if [[ "$1" == volume && "$2" == create ]]; then
    ((created_count += 1))
    [[ "$*" == *'--label com.dusema.owner=dusema-dev-clean'* &&
       "$*" == *'--label com.dusema.project=dusema-dev-clean-demo'* &&
       "$*" == *'--label com.dusema.staging.owner-path=/home/ubuntu/dusema-dev-clean/source/deploy/vps-dev'* ]] || return 1
    printf '%s\n' "${*: -1}"
    return 0
  fi

  if [[ "$1" == ps && "$2" == --all && "$3" == --quiet && "$4" == --filter ]]; then
    printf '%s\n' "$CONTAINER_ID"
    return 0
  fi

  if [[ "$1" == inspect && "$2" == --format ]]; then
    if [[ "$mock_mode" == foreign-consumer ]]; then
      printf '%s|%s|%s\n' another-project foreign-compose-project ''
    else
      printf '%s|%s|%s\n' dusema-dev-clean dusema-dev-clean-demo ''
    fi
    return 0
  fi

  printf 'Unexpected Docker operation in test: %s\n' "$*" >&2
  return 1
}

dusema_verify_demo_volumes dusema-dev-clean-demo /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev

mock_mode=custom-only
dusema_verify_demo_volumes dusema-dev-clean-demo /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev

assert_rejected() {
  local mode="$1"
  mock_mode="$mode"
  if dusema_verify_demo_volumes dusema-dev-clean-demo /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev >/dev/null 2>&1; then
    printf 'Unsafe Dusema volume state was accepted: %s\n' "$mode" >&2
    exit 1
  fi
}

assert_rejected missing-volume
assert_rejected wrong-owner
assert_rejected wrong-project
assert_rejected wrong-logical
assert_rejected wrong-owner-path
assert_rejected foreign-consumer
mock_mode=valid
if dusema_verify_demo_volumes dusema-other-project /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev >/dev/null 2>&1; then
  printf '%s\n' 'An unapproved Dusema volume prefix was accepted.' >&2
  exit 1
fi

mock_mode=all-missing
dusema_create_demo_volumes dusema-dev-clean-demo /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev >/dev/null
[[ "$created_count" == 9 ]] || {
  printf 'Expected 9 first-install volumes, created %s.\n' "$created_count" >&2
  exit 1
}
mock_mode=valid
if dusema_create_demo_volumes dusema-dev-clean-demo /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev >/dev/null 2>&1; then
  printf '%s\n' 'Initialization reused existing persistent volumes.' >&2
  exit 1
fi
[[ "$created_count" == 9 ]] || {
  printf '%s\n' 'Initialization created volumes despite finding an existing one.' >&2
  exit 1
}

printf '%s\n' 'PASS: persistent Dusema volumes are accepted only with exact owner, project, logical name, path, and project-owned consumers.'
