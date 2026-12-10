#!/usr/bin/env bash

# Source this file; it only defines read-only verification and first-install
# provisioning for the persistent Dusema demo volumes.
dusema_demo_volume_specs() {
  cat <<'EOF'
postgres-data|postgres_data
api-secrets|api_secrets
migrator-secrets|migrator_secrets
postgres-secrets|postgres_secrets
db-bootstrap-secrets|database_bootstrap_secrets
db-maintenance-secrets|database_maintenance_secrets
audit-provisioner-secrets|audit_provisioner_secrets
postgres-integration-secrets|postgres_integration_secrets
uploads|uploads
EOF
}

dusema_verify_demo_volumes() {
  local prefix="${1:-}"
  local owner_path="${2:-}"
  local expected_name expected_logical metadata
  local actual_name actual_owner actual_compose_project actual_compose_volume actual_owner_path
  local actual_dusema_project actual_dusema_volume member_ids member_id
  local member_metadata member_owner member_project member_dusema_project

  [[ "$#" == 2 && "$prefix" == dusema-dev-clean-demo &&
     "$owner_path" == /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev ]] || {
    printf '%s\n' 'Dusema volume identity check requires the authorized demo prefix and owner path.' >&2
    return 1
  }

  while IFS='|' read -r expected_suffix expected_logical; do
    [[ -n "$expected_suffix" && -n "$expected_logical" ]] || return 1
    expected_name="$prefix-$expected_suffix"
    metadata="$(docker volume inspect --format '{{.Name}}|{{index .Labels "com.dusema.owner"}}|{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.volume"}}|{{index .Labels "com.dusema.staging.owner-path"}}|{{index .Labels "com.dusema.project"}}|{{index .Labels "com.dusema.volume"}}' "$expected_name" 2>/dev/null)" || {
      printf 'Dusema volume %s is missing or unreadable.\n' "$expected_name" >&2
      return 1
    }
    IFS='|' read -r actual_name actual_owner actual_compose_project actual_compose_volume \
      actual_owner_path actual_dusema_project actual_dusema_volume <<<"$metadata"
    [[ "$actual_name" == "$expected_name" &&
       "$actual_owner" == dusema-dev-clean &&
       ( -z "$actual_compose_project" || "$actual_compose_project" == dusema-dev-clean-demo ) &&
       ( -z "$actual_dusema_project" || "$actual_dusema_project" == dusema-dev-clean-demo ) &&
       ( -z "$actual_compose_volume" || "$actual_compose_volume" == "$expected_logical" ) &&
       ( -z "$actual_dusema_volume" || "$actual_dusema_volume" == "$expected_logical" ) &&
       ( "$actual_compose_project" == dusema-dev-clean-demo || "$actual_dusema_project" == dusema-dev-clean-demo ) &&
       ( "$actual_compose_volume" == "$expected_logical" || "$actual_dusema_volume" == "$expected_logical" ) &&
       "$actual_owner_path" == "$owner_path" ]] || {
      printf 'Dusema volume %s does not match its exact owner, project, logical name, or owner path.\n' "$expected_name" >&2
      return 1
    }

    member_ids="$(docker ps --all --quiet --filter "volume=$expected_name")" || {
      printf 'Could not verify consumers of Dusema volume %s.\n' "$expected_name" >&2
      return 1
    }
    while IFS= read -r member_id; do
      [[ -n "$member_id" ]] || continue
      member_metadata="$(docker inspect --format '{{index .Config.Labels "com.dusema.owner"}}|{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.dusema.project"}}' "$member_id" 2>/dev/null)" || {
        printf 'Could not verify a consumer of Dusema volume %s.\n' "$expected_name" >&2
        return 1
      }
      IFS='|' read -r member_owner member_project member_dusema_project <<<"$member_metadata"
      [[ "$member_owner" == dusema-dev-clean &&
         ( "$member_project" == dusema-dev-clean-demo || "$member_dusema_project" == dusema-dev-clean-demo ) &&
         ( -z "$member_project" || "$member_project" == dusema-dev-clean-demo ) &&
         ( -z "$member_dusema_project" || "$member_dusema_project" == dusema-dev-clean-demo ) ]] || {
        printf 'A container outside the Dusema demo project consumes volume %s.\n' "$expected_name" >&2
        return 1
      }
    done <<<"$member_ids"
  done <<<"$(dusema_demo_volume_specs)"
}

dusema_create_demo_volumes() {
  local prefix="${1:-}"
  local owner_path="${2:-}"
  local expected_suffix expected_logical volume_name

  [[ "$#" == 2 && "$prefix" == dusema-dev-clean-demo &&
     "$owner_path" == /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev ]] || {
    printf '%s\n' 'Dusema volume provisioning requires the authorized demo prefix and owner path.' >&2
    return 1
  }

  while IFS='|' read -r expected_suffix expected_logical; do
    volume_name="$prefix-$expected_suffix"
    if docker volume inspect "$volume_name" >/dev/null 2>&1; then
      printf 'Dusema target volume %s already exists; initialization will not reuse or replace it.\n' "$volume_name" >&2
      return 1
    fi
  done <<<"$(dusema_demo_volume_specs)"

  while IFS='|' read -r expected_suffix expected_logical; do
    volume_name="$prefix-$expected_suffix"
    docker volume create \
      --label com.dusema.owner=dusema-dev-clean \
      --label com.dusema.project=dusema-dev-clean-demo \
      --label "com.dusema.volume=$expected_logical" \
      --label "com.dusema.staging.owner-path=$owner_path" \
      "$volume_name" >/dev/null || {
      printf 'Could not create Dusema volume %s; created resources were preserved for diagnosis.\n' "$volume_name" >&2
      return 1
    }
  done <<<"$(dusema_demo_volume_specs)"

  dusema_verify_demo_volumes "$prefix" "$owner_path"
}
