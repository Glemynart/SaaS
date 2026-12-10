#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly ROOT=/home/ubuntu/dusema-dev-clean
readonly SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
readonly SHA="${1:-}"
readonly IMAGE_SHA="${2:-$SHA}"
readonly SHORT_SHA="${SHA:0:8}"
readonly PREFIX="dusema-dev-clean-validation-e2e-${SHORT_SHA}"
readonly ENV_FILE="$ROOT/config/validation-e2e-${SHORT_SHA}.env"
readonly SECRET_DIR="$ROOT/secrets/validation-e2e-${SHORT_SHA}"
readonly MIGRATION_COUNT="$(find "$SOURCE/apps/api/prisma/migrations" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d '[:space:]')"

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ "$(id -un)" == ubuntu ]] || fail 'Run this initializer as the existing ubuntu account.'
[[ "$(uname -m)" == aarch64 ]] || fail 'A native ARM64 host is required.'
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'Pass the verified 40-character candidate SHA.'
[[ "$IMAGE_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'Pass a verified 40-character ARM64 image SHA.'
[[ "$MIGRATION_COUNT" =~ ^[1-9][0-9]*$ ]] || fail 'The pinned source has no usable migration set.'
[[ -d "$ROOT" && ! -L "$ROOT" ]] || fail 'The Dusema Dev root is missing or is a symlink.'
[[ -d "$ROOT/config" && ! -L "$ROOT/config" ]] || fail 'The Dusema config directory is missing or is a symlink.'
[[ -d "$ROOT/secrets" && ! -L "$ROOT/secrets" ]] || fail 'The Dusema secrets directory is missing or is a symlink.'
[[ -d "$SOURCE/.git" && ! -L "$SOURCE" ]] || fail 'The pinned candidate source checkout is missing or is a symlink.'
[[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]] || fail 'The candidate source checkout does not match the requested SHA.'
[[ -z "$(git -C "$SOURCE" status --porcelain)" ]] || fail 'The candidate source checkout is not clean.'
git -C "$SOURCE" cat-file -e "$SHA:deploy/local-staging/compose.yaml" 2>/dev/null || fail 'The candidate source is missing the isolated staging Compose file.'
git -C "$SOURCE" cat-file -e "$SHA:deploy/vps-dev/compose.validation.yaml" 2>/dev/null || fail 'The candidate source is missing the validation Compose override.'
for image in \
  "dusema-dev-clean-validation-api:$IMAGE_SHA" \
  "dusema-dev-clean-validation-web:$IMAGE_SHA" \
  "dusema-dev-clean-validation-e2e:$IMAGE_SHA"; do
  architecture="$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image" 2>/dev/null)" || \
    fail 'A required local validation image is missing; do not pull or build until resource capacity has been rechecked.'
  [[ "$architecture" == linux/arm64 ]] || fail 'A required validation image is not linux/arm64.'
done
[[ ! -e "$ENV_FILE" && ! -L "$ENV_FILE" ]] || fail 'The candidate validation environment already exists; refusing to overwrite it.'
[[ ! -e "$SECRET_DIR" && ! -L "$SECRET_DIR" ]] || fail 'The candidate validation secret directory already exists; refusing to overwrite it.'

install -d -m 0700 "$SECRET_DIR"
for name in db-bootstrap-password db-migrator-password db-runtime-password db-maintenance-password smtp-user smtp-password; do
  openssl rand -hex 32 >"$SECRET_DIR/$name"
  chmod 0400 "$SECRET_DIR/$name"
done
openssl rand -base64 48 >"$SECRET_DIR/jwt-secret"
chmod 0400 "$SECRET_DIR/jwt-secret"
openssl rand -base64 48 >"$SECRET_DIR/audit-signing-key"
chmod 0400 "$SECRET_DIR/audit-signing-key"
openssl rand -hex 32 >"$SECRET_DIR/db-e2e-fixture-password"
chmod 0400 "$SECRET_DIR/db-e2e-fixture-password"

set -o noclobber
cat >"$ENV_FILE" <<EOF
DUSEMA_SOURCE_SHA=$SHA
DUSEMA_NETWORK_SOURCE_SHA=$SHA
DUSEMA_STAGING_RESOURCE_PREFIX=$PREFIX
DUSEMA_STAGING_OWNER_PATH=$SOURCE/deploy/local-staging
DUSEMA_STAGING_SECRETS_DIR=$SECRET_DIR
DUSEMA_API_IMAGE=dusema-dev-clean-validation-api:$IMAGE_SHA
DUSEMA_WEB_IMAGE=dusema-dev-clean-validation-web:$IMAGE_SHA
DUSEMA_E2E_IMAGE=dusema-dev-clean-validation-e2e:$IMAGE_SHA
DUSEMA_EXPECTED_MIGRATIONS=$MIGRATION_COUNT
DUSEMA_STAGING_FRONTEND_SUBNET=172.22.30.0/24
DUSEMA_STAGING_DATABASE_SUBNET=172.22.31.0/24
DUSEMA_STAGING_MAIL_SUBNET=172.22.32.0/24
DUSEMA_API_HOST_PORT=4020
DUSEMA_WEB_HOST_PORT=3321
DUSEMA_MAIL_SINK_PORT=8027
EOF
chmod 0600 "$ENV_FILE"

printf '%s\n' 'Fresh isolated E2E validation configuration and synthetic secrets created; no secret values were displayed.'
