#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly ROOT=/home/ubuntu/dusema-dev-clean
readonly SOURCE="$ROOT/source"
readonly CONFIG="$ROOT/config/demo.env"
readonly SHA="${1:-}"

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ "$(id -un)" == ubuntu ]] || fail 'Run this command as ubuntu.'
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'Pass the verified 40-character source SHA.'
[[ -d "$SOURCE/.git" && ! -L "$SOURCE" ]] || fail 'The Dusema source checkout is missing or is a symlink.'
[[ -f "$CONFIG" && ! -L "$CONFIG" ]] || fail 'The demo configuration is missing or is a symlink.'
[[ "$(stat -c '%u:%a' "$CONFIG")" == "$(id -u):600" ]] || fail 'The demo configuration owner or permissions are invalid.'
[[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]] || fail 'The source checkout does not match the requested SHA.'
[[ -z "$(git -C "$SOURCE" status --porcelain)" ]] || fail 'The source checkout is not clean.'

readonly MIGRATION_COUNT="$(find "$SOURCE/apps/api/prisma/migrations" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d '[:space:]')"
[[ "$MIGRATION_COUNT" =~ ^[1-9][0-9]*$ ]] || fail 'The pinned source has no usable migration set.'

temporary="$(mktemp "$ROOT/config/.demo.env.XXXXXX")"
cleanup() {
  [[ -z "${temporary:-}" || ! -e "$temporary" ]] || rm -f -- "$temporary"
}
trap cleanup EXIT

if ! awk -F= -v sha="$SHA" -v migrations="$MIGRATION_COUNT" '
  BEGIN {
    replacement["DUSEMA_SOURCE_SHA"] = sha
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
    for (key in replacement) if (seen[key] != 1) exit 3
  }
' "$CONFIG" >"$temporary"; then
  fail 'Demo configuration does not contain each unique SHA-scoped release field.'
fi

chmod 0600 "$temporary"
mv -f -- "$temporary" "$CONFIG"
temporary=
printf 'Demo release configuration prepared for %s (%s migrations).\n' "$SHA" "$MIGRATION_COUNT"
