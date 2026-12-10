#!/usr/bin/env bash
set -Eeuo pipefail

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
readonly SOURCE_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
readonly OTHER_SHA=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
source "$SCRIPT_DIR/demo-network-identity.sh"

mock_mode=valid
docker() {
  local format logical_name logical_label source_sha internal owner owner_path project subnet
  if [[ "$1" == network && "$2" == inspect ]]; then
    format="$4"
    logical_name="${5##*-}"
    if [[ "$format" == *'.Containers'* ]]; then
      printf '%s\n' 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
      return 0
    fi
    source_sha="$SOURCE_SHA"
    internal=true
    owner=dusema-dev-clean
    owner_path=/home/ubuntu/dusema-dev-clean/source/deploy/vps-dev
    project=dusema-dev-clean-demo
    logical_label="$logical_name"
    case "$logical_name" in
      frontend) subnet=172.22.10.0/24 ;;
      database) subnet=172.22.11.0/24 ;;
      mail) subnet=172.22.12.0/24 ;;
      *) return 1 ;;
    esac
    case "$mock_mode" in
      external) internal=false ;;
      inconsistent-sha)
        [[ "$logical_name" != mail ]] || source_sha="$OTHER_SHA"
        ;;
      wrong-network-label) logical_label=foreign-network ;;
      wrong-project) project=foreign-compose-project ;;
      wrong-owner-path) owner_path=/tmp/foreign-checkout ;;
      wrong-cidr) [[ "$logical_name" != database ]] || subnet=172.22.99.0/24 ;;
    esac
    [[ "$mock_mode" != wrong-owner ]] || owner=another-project
    printf 'dusema-dev-clean-demo-%s|%s|%s|%s|%s|%s|bridge|%s|%s\n' \
      "$logical_name" "$owner" "$source_sha" "$project" "$logical_label" "$owner_path" "$internal" "$subnet"
    return 0
  fi
  if [[ "$1" == inspect ]]; then
    if [[ "$mock_mode" == foreign-container ]]; then
      printf '%s\n' 'foreign-owner|foreign-project'
    else
      printf '%s\n' 'dusema-dev-clean|dusema-dev-clean-demo'
    fi
    return 0
  fi
  return 1
}

observed="$(dusema_verify_demo_networks "$SOURCE_SHA" 172.22.10.0/24 172.22.11.0/24 172.22.12.0/24)"
[[ "$observed" == "$SOURCE_SHA" ]] || {
  printf '%s\n' 'Valid Dusema demo network identity was rejected.' >&2
  exit 1
}

assert_rejected() {
  local mode="$1"
  mock_mode="$mode"
  if dusema_verify_demo_networks "$SOURCE_SHA" 172.22.10.0/24 172.22.11.0/24 172.22.12.0/24 >/dev/null 2>&1; then
    printf 'Unsafe Dusema network state was accepted: %s\n' "$mode" >&2
    exit 1
  fi
}

assert_rejected external
assert_rejected inconsistent-sha
assert_rejected wrong-owner
assert_rejected wrong-project
assert_rejected wrong-network-label
assert_rejected wrong-owner-path
assert_rejected wrong-cidr
assert_rejected foreign-container
mock_mode=valid
if dusema_verify_demo_networks "$OTHER_SHA" 172.22.10.0/24 172.22.11.0/24 172.22.12.0/24 >/dev/null 2>&1; then
  printf '%s\n' 'A configured network SHA mismatch was accepted.' >&2
  exit 1
fi

printf '%s\n' 'PASS: Dusema network identity guard accepts only the owned, isolated, CIDR-pinned demo networks and containers.'
