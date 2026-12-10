#!/usr/bin/env bash

# Source this file; it only defines a read-only identity check for the three
# persistent Dusema demo networks.
dusema_verify_demo_networks() {
  local expected_source_sha="${1:-}"
  local expected_frontend_subnet="${2:-}"
  local expected_database_subnet="${3:-}"
  local expected_mail_subnet="${4:-}"
  local observed_source_sha=""
  local logical_name expected_subnet network_name metadata
  local actual_name actual_owner actual_source_sha actual_project actual_logical_name
  local actual_owner_path actual_driver actual_internal actual_subnet
  local member_ids member_id member_metadata member_owner member_project

  [[ "$#" == 4 ]] || {
    printf '%s\n' 'Dusema network identity check requires one SHA and three CIDRs.' >&2
    return 1
  }
  [[ "$expected_source_sha" == "" || "$expected_source_sha" =~ ^[0-9a-f]{40}$ ]] || {
    printf '%s\n' 'Dusema network source SHA is invalid.' >&2
    return 1
  }
  [[ "$expected_frontend_subnet" == 172.22.10.0/24 &&
     "$expected_database_subnet" == 172.22.11.0/24 &&
     "$expected_mail_subnet" == 172.22.12.0/24 ]] || {
    printf '%s\n' 'Dusema demo network CIDRs do not match the approved private ranges.' >&2
    return 1
  }

  for logical_name in frontend database mail; do
    case "$logical_name" in
      frontend) expected_subnet="$expected_frontend_subnet" ;;
      database) expected_subnet="$expected_database_subnet" ;;
      mail) expected_subnet="$expected_mail_subnet" ;;
    esac
    network_name="dusema-dev-clean-demo-$logical_name"
    metadata="$(docker network inspect --format '{{.Name}}|{{index .Labels "com.dusema.owner"}}|{{index .Labels "com.dusema.source-sha"}}|{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.network"}}|{{index .Labels "com.dusema.staging.owner-path"}}|{{.Driver}}|{{.Internal}}|{{range .IPAM.Config}}{{.Subnet}}{{end}}' "$network_name" 2>/dev/null)" || {
      printf 'Dusema network %s is missing or unreadable.\n' "$network_name" >&2
      return 1
    }
    IFS='|' read -r actual_name actual_owner actual_source_sha actual_project \
      actual_logical_name actual_owner_path actual_driver actual_internal actual_subnet <<<"$metadata"
    [[ "$actual_name" == "$network_name" &&
       "$actual_owner" == dusema-dev-clean &&
       "$actual_project" == dusema-dev-clean-demo &&
       "$actual_logical_name" == "$logical_name" &&
       "$actual_owner_path" == /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev &&
       "$actual_driver" == bridge &&
       "$actual_internal" == true &&
       "$actual_subnet" == "$expected_subnet" &&
       "$actual_source_sha" =~ ^[0-9a-f]{40}$ ]] || {
      printf 'Dusema network %s does not match its approved ownership, project, isolation, or CIDR.\n' "$network_name" >&2
      return 1
    }
    if [[ -n "$expected_source_sha" && "$actual_source_sha" != "$expected_source_sha" ]]; then
      printf 'Dusema network %s does not match the pinned network source SHA.\n' "$network_name" >&2
      return 1
    fi
    if [[ -z "$observed_source_sha" ]]; then
      observed_source_sha="$actual_source_sha"
    elif [[ "$actual_source_sha" != "$observed_source_sha" ]]; then
      printf '%s\n' 'Dusema demo networks were not created from one consistent source SHA.' >&2
      return 1
    fi

    member_ids="$(docker network inspect --format '{{range $id, $container := .Containers}}{{println $id}}{{end}}' "$network_name" 2>/dev/null)" || {
      printf 'Could not verify containers attached to Dusema network %s.\n' "$network_name" >&2
      return 1
    }
    while IFS= read -r member_id; do
      [[ -n "$member_id" ]] || continue
      member_metadata="$(docker inspect --format '{{index .Config.Labels "com.dusema.owner"}}|{{index .Config.Labels "com.docker.compose.project"}}' "$member_id" 2>/dev/null)" || {
        printf 'Could not verify a container attached to Dusema network %s.\n' "$network_name" >&2
        return 1
      }
      IFS='|' read -r member_owner member_project <<<"$member_metadata"
      [[ "$member_owner" == dusema-dev-clean && "$member_project" == dusema-dev-clean-demo ]] || {
        printf 'A container outside the Dusema demo project is attached to %s.\n' "$network_name" >&2
        return 1
      }
    done <<<"$member_ids"
  done

  printf '%s' "$observed_source_sha"
}
