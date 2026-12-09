#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly ROOT=/home/ubuntu/dusema-dev-clean
readonly SECRET_DIR="$ROOT/secrets/validation"
readonly SECRET_FILE="$SECRET_DIR/db-e2e-fixture-password"

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ "$(id -un)" == ubuntu ]] || fail 'Run this helper as the existing ubuntu account.'
[[ -d "$ROOT" && ! -L "$ROOT" ]] || fail 'The Dusema Dev root is missing or is a symlink.'
[[ -d "$ROOT/secrets" && ! -L "$ROOT/secrets" ]] || fail 'The Dusema secrets directory is missing or is a symlink.'
[[ -d "$SECRET_DIR" && ! -L "$SECRET_DIR" ]] || fail 'The validation secret directory is missing or is a symlink.'
[[ "$(stat -c '%u:%a' "$SECRET_DIR")" == "$(id -u):700" ]] || fail 'The validation secret directory owner or permissions are invalid.'
[[ ! -e "$SECRET_FILE" && ! -L "$SECRET_FILE" ]] || fail 'The validation fixture secret already exists; refusing to overwrite it.'

set -o noclobber
openssl rand -hex 32 >"$SECRET_FILE"
chmod 0400 "$SECRET_FILE"
[[ "$(stat -c '%u:%a:%s' "$SECRET_FILE")" == "$(id -u):400:65" ]] || fail 'The validation fixture secret metadata is invalid.'
printf '%s\n' 'Disposable validation fixture credential created with restricted permissions; value was not displayed.'
