#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly ROOT=/home/ubuntu/dusema-dev-clean
readonly SOURCE="$ROOT/source"
readonly SHA="${1:-}"
readonly MIGRATION_COUNT="$(find "$SOURCE/apps/api/prisma/migrations" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d '[:space:]')"

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ "$(id -un)" == ubuntu ]] || fail 'Run this initializer as the existing ubuntu account.'
[[ "$(uname -m)" == aarch64 ]] || fail 'Native ARM64 host is required.'
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'Pass the verified 40-character main SHA.'
[[ "$MIGRATION_COUNT" =~ ^[1-9][0-9]*$ ]] || fail 'The pinned source has no usable migration set.'
[[ -d "$ROOT" && ! -L "$ROOT" ]] || fail 'The authorized Dusema root must already exist and must not be a symlink.'
[[ -d "$SOURCE/.git" && ! -L "$SOURCE" ]] || fail 'The read-only source checkout is missing or is a symlink.'
[[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]] || fail 'The source checkout does not match the requested SHA.'
[[ -z "$(git -C "$SOURCE" status --porcelain)" ]] || fail 'The source checkout is not clean.'
git -C "$SOURCE" cat-file -e "$SHA:deploy/vps-dev/compose.demo.yaml" 2>/dev/null || fail 'The pinned SHA does not contain the authorized Dusema Compose files.'

readonly CONFIG="$ROOT/config"
readonly SECRETS="$ROOT/secrets"
for path in "$CONFIG" "$SECRETS" "$SECRETS/demo" "$SECRETS/validation"; do
  [[ ! -e "$path" && ! -L "$path" ]] || fail 'A target configuration or secret path already exists; refusing to overwrite it.'
done

install -d -m 0700 "$CONFIG" "$SECRETS" "$SECRETS/demo" "$SECRETS/validation"

write_secret_set() {
  local directory="$1"
  local name
  for name in db-bootstrap-password db-migrator-password db-runtime-password db-maintenance-password smtp-user smtp-password; do
    openssl rand -hex 32 >"$directory/$name"
    chmod 0400 "$directory/$name"
  done
  openssl rand -base64 48 >"$directory/jwt-secret"
  chmod 0400 "$directory/jwt-secret"
  openssl rand -base64 48 >"$directory/audit-signing-key"
  chmod 0400 "$directory/audit-signing-key"
}

write_secret_set "$SECRETS/demo"
write_secret_set "$SECRETS/validation"
openssl rand -hex 32 >"$SECRETS/validation/db-e2e-fixture-password"
chmod 0400 "$SECRETS/validation/db-e2e-fixture-password"

cat >"$CONFIG/demo.env" <<EOF
DUSEMA_SOURCE_SHA=$SHA
DUSEMA_NETWORK_SOURCE_SHA=$SHA
DUSEMA_STAGING_RESOURCE_PREFIX=dusema-dev-clean-demo
DUSEMA_STAGING_OWNER_PATH=$SOURCE/deploy/vps-dev
DUSEMA_STAGING_SECRETS_DIR=$SECRETS/demo
DUSEMA_API_IMAGE=dusema-dev-clean-api:$SHA
DUSEMA_WEB_IMAGE=dusema-dev-clean-web:$SHA
DUSEMA_E2E_IMAGE=dusema-dev-clean-e2e:$SHA
DUSEMA_EXPECTED_MIGRATIONS=$MIGRATION_COUNT
DUSEMA_STAGING_FRONTEND_SUBNET=172.22.10.0/24
DUSEMA_STAGING_DATABASE_SUBNET=172.22.11.0/24
DUSEMA_STAGING_MAIL_SUBNET=172.22.12.0/24
DUSEMA_API_HOST_PORT=4000
DUSEMA_WEB_HOST_PORT=3310
DUSEMA_MAIL_SINK_PORT=8025
DUSEMA_FRONTEND_URL=http://127.0.0.1:3310
DUSEMA_ALLOWED_ORIGINS=http://127.0.0.1:3310,http://localhost:3310
EOF

cat >"$CONFIG/validation.env" <<EOF
DUSEMA_SOURCE_SHA=$SHA
DUSEMA_NETWORK_SOURCE_SHA=$SHA
DUSEMA_STAGING_RESOURCE_PREFIX=dusema-dev-clean-validation
DUSEMA_STAGING_OWNER_PATH=$SOURCE/deploy/local-staging
DUSEMA_STAGING_SECRETS_DIR=$SECRETS/validation
DUSEMA_API_IMAGE=dusema-dev-clean-validation-api:$SHA
DUSEMA_WEB_IMAGE=dusema-dev-clean-validation-web:$SHA
DUSEMA_E2E_IMAGE=dusema-dev-clean-validation-e2e:$SHA
DUSEMA_STAGING_FRONTEND_SUBNET=172.22.20.0/24
DUSEMA_STAGING_DATABASE_SUBNET=172.22.21.0/24
DUSEMA_STAGING_MAIL_SUBNET=172.22.22.0/24
DUSEMA_API_HOST_PORT=4010
DUSEMA_WEB_HOST_PORT=3311
DUSEMA_MAIL_SINK_PORT=8026
EOF

chmod 0600 "$CONFIG/demo.env" "$CONFIG/validation.env"
printf '%s\n' 'Dusema demo and validation configuration created. Secret values were not displayed.'
