#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly ROOT=/home/ubuntu/dusema-dev-clean
readonly SOURCE="$ROOT/source"
readonly CONFIG="$ROOT/config/demo.env"
readonly LOCK_FILE="$ROOT/config/.dusema-lifecycle.lock"
readonly SHA="${1:-}"

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

demo_config_value() {
  local key="$1"
  awk -F= -v key="$key" '$1 == key { print substr($0, index($0, "=") + 1); found++ } END { if (found != 1) exit 1 }' "$CONFIG"
}

[[ "$(id -un)" == ubuntu ]] || fail 'Run this command as ubuntu.'
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'Pass the verified 40-character source SHA.'
[[ -d "$SOURCE/.git" && ! -L "$SOURCE" ]] || fail 'The Dusema source checkout is missing or is a symlink.'
[[ -d "$ROOT/config" && ! -L "$ROOT/config" ]] || fail 'The Dusema config directory is missing or is a symlink.'
[[ -f "$CONFIG" && ! -L "$CONFIG" ]] || fail 'The demo configuration is missing or is a symlink.'
[[ "$(stat -c '%u:%a' "$CONFIG")" == "$(id -u):600" ]] || fail 'The demo configuration owner or permissions are invalid.'
directory_metadata="$(stat -c '%u:%a' "$ROOT/config")"
directory_owner="${directory_metadata%%:*}"
directory_mode="${directory_metadata#*:}"
[[ "$directory_owner" == "$(id -u)" ]] || fail 'The Dusema config directory has an unexpected owner.'
(( (8#$directory_mode & 0022) == 0 )) || fail 'The Dusema config directory is writable by another user.'
command -v flock >/dev/null 2>&1 || fail 'The util-linux flock command is required for serialized Dusema lifecycle operations.'
[[ ! -L "$LOCK_FILE" ]] || fail 'The Dusema lifecycle lock path must not be a symlink.'
if [[ ! -e "$LOCK_FILE" ]]; then
  (umask 077; set -o noclobber; : > "$LOCK_FILE") 2>/dev/null || \
    [[ -f "$LOCK_FILE" && ! -L "$LOCK_FILE" ]] || fail 'Could not create the Dusema lifecycle lock safely.'
fi
[[ -f "$LOCK_FILE" && ! -L "$LOCK_FILE" ]] || fail 'The Dusema lifecycle lock is not a regular file.'
[[ "$(stat -c '%u:%a' "$LOCK_FILE")" == "$(id -u):600" ]] || fail 'The Dusema lifecycle lock owner or permissions are invalid.'
exec {lifecycle_lock_fd}>"$LOCK_FILE"
flock -n "$lifecycle_lock_fd" || fail 'Another Dusema lifecycle operation is already running.'
[[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]] || fail 'The source checkout does not match the requested SHA.'
[[ -z "$(git -C "$SOURCE" status --porcelain)" ]] || fail 'The source checkout is not clean.'
resource_prefix="$(demo_config_value DUSEMA_STAGING_RESOURCE_PREFIX)" || fail 'Demo resource prefix is missing or duplicated.'
owner_path="$(demo_config_value DUSEMA_STAGING_OWNER_PATH)" || fail 'Demo owner path is missing or duplicated.'
[[ "$resource_prefix" == dusema-dev-clean-demo && "$owner_path" == "$SOURCE/deploy/vps-dev" ]] || \
  fail 'Demo volume prefix or owner path is not the authorized project identity.'
source "$SOURCE/deploy/vps-dev/demo-volume-identity.sh"
dusema_verify_demo_volumes "$resource_prefix" "$owner_path" || \
  fail 'Existing Dusema volumes failed the read-only ownership and consumer check; release config was not changed.'
source "$SOURCE/deploy/vps-dev/demo-network-identity.sh"

readonly MIGRATION_COUNT="$(find "$SOURCE/apps/api/prisma/migrations" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d '[:space:]')"
[[ "$MIGRATION_COUNT" =~ ^[1-9][0-9]*$ ]] || fail 'The pinned source has no usable migration set.'

config_value() {
  local key="$1"
  awk -F= -v key="$key" '$1 == key { print substr($0, index($0, "=") + 1); found++ } END { if (found != 1) exit 1 }' "$CONFIG"
}

network_sha_count="$(awk -F= '$1 == "DUSEMA_NETWORK_SOURCE_SHA" { found++ } END { print found + 0 }' "$CONFIG")"
[[ "$network_sha_count" == 0 || "$network_sha_count" == 1 ]] || fail 'Demo config has duplicate network source SHA fields.'
configured_network_sha=""
if [[ "$network_sha_count" == 1 ]]; then
  configured_network_sha="$(config_value DUSEMA_NETWORK_SOURCE_SHA)" || fail 'Demo network source SHA could not be read uniquely.'
  [[ "$configured_network_sha" =~ ^[0-9a-f]{40}$ ]] || fail 'Demo network source SHA is invalid.'
fi
frontend_subnet="$(config_value DUSEMA_STAGING_FRONTEND_SUBNET)" || fail 'Demo frontend CIDR is missing or duplicated.'
database_subnet="$(config_value DUSEMA_STAGING_DATABASE_SUBNET)" || fail 'Demo database CIDR is missing or duplicated.'
mail_subnet="$(config_value DUSEMA_STAGING_MAIL_SUBNET)" || fail 'Demo mail CIDR is missing or duplicated.'
resource_prefix="$(config_value DUSEMA_STAGING_RESOURCE_PREFIX)" || fail 'Demo resource prefix is missing or duplicated.'
owner_path="$(config_value DUSEMA_STAGING_OWNER_PATH)" || fail 'Demo owner path is missing or duplicated.'
[[ "$resource_prefix" == dusema-dev-clean-demo &&
   "$owner_path" == "$SOURCE/deploy/vps-dev" ]] || fail 'Demo Compose resource prefix or owner path is not the authorized project identity.'
network_source_sha="$(dusema_verify_demo_networks "$configured_network_sha" "$frontend_subnet" "$database_subnet" "$mail_subnet")" || \
  fail 'Existing Dusema networks failed the read-only ownership and isolation check; release config was not changed.'
[[ "$network_source_sha" =~ ^[0-9a-f]{40}$ ]] || fail 'Verified Dusema networks did not provide a valid creation SHA.'

temporary="$(mktemp "$ROOT/config/.demo.env.XXXXXX")"
cleanup() {
  [[ -z "${temporary:-}" || ! -e "$temporary" ]] || rm -f -- "$temporary"
}
trap cleanup EXIT

if ! awk -F= -v sha="$SHA" -v network_sha="$network_source_sha" -v migrations="$MIGRATION_COUNT" '
  BEGIN {
    replacement["DUSEMA_SOURCE_SHA"] = sha
    replacement["DUSEMA_NETWORK_SOURCE_SHA"] = network_sha
    replacement["DUSEMA_API_IMAGE"] = "dusema-dev-clean-api:" sha
    replacement["DUSEMA_WEB_IMAGE"] = "dusema-dev-clean-web:" sha
    replacement["DUSEMA_E2E_IMAGE"] = "dusema-dev-clean-e2e:" sha
    replacement["DUSEMA_EXPECTED_MIGRATIONS"] = migrations
  }
  {
    key = $1
    if (key in replacement) {
      seen[key]++
      if (seen[key] != 1) exit 2
      print key "=" replacement[key]
    } else {
      print $0
    }
  }
  END {
    for (key in replacement) {
      if (key == "DUSEMA_NETWORK_SOURCE_SHA") {
        if (seen[key] > 1) exit 2
      } else if (seen[key] != 1) {
        exit 3
      }
    }
    if (seen["DUSEMA_NETWORK_SOURCE_SHA"] == 0) {
      print "DUSEMA_NETWORK_SOURCE_SHA=" network_sha
    }
  }
' "$CONFIG" >"$temporary"; then
  fail 'Demo configuration does not contain unique release fields or its network identity could not be backfilled.'
fi

chmod 0600 "$temporary"
mv -f -- "$temporary" "$CONFIG"
temporary=
printf 'Demo release configuration prepared for %s (%s migrations).\n' "$SHA" "$MIGRATION_COUNT"
