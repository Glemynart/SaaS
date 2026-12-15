#!/usr/bin/env bash
set -Eeuo pipefail
set +x

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
source "$SCRIPT_DIR/delivery-preflight-secret-ops.sh"

fail() {
  printf 'Secret permission integration test failed: %s\n' "$1" >&2
  exit 1
}

[[ "$(uname -s)" == Linux ]] || fail 'requires a Linux runner.'
[[ "$(id -u)" == 1001 && "$(id -g)" == 1001 ]] ||
  fail 'operator identity must be UID:GID 1001:1001.'
case " $(id -G) " in
  *' 1000 '*) fail 'operator must not have effective membership in GID 1000.' ;;
esac
sudo -n true || fail 'the disposable runner must provide its existing non-interactive sudo authorization.'

TEMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/dusema-delivery-secret-ops.XXXXXXXX")"
chmod 0700 -- "$TEMP_ROOT"
TEMP_ROOT_ID="$(stat -c '%d:%i' -- "$TEMP_ROOT")"
SECRET_DIR="$TEMP_ROOT/secrets"
SECRET_DIR_ID=''
SECRET_FILE_ID=''
SECRET_NAME=r2-access-key-id
SECRET_FILE="$SECRET_DIR/$SECRET_NAME"
SENTINEL="$TEMP_ROOT/preserved-sentinel"
SENTINEL_ID=''
SYMLINK_ID=''

cleanup_test() {
  local status=$?
  trap - EXIT INT TERM HUP
  if [[ -n "$SECRET_FILE_ID" && -n "$SECRET_DIR_ID" ]]; then
    delivery_secret_remove_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" "$SECRET_FILE_ID" || status=1
  fi
  if [[ -n "$SYMLINK_ID" ]]; then
    local observed_link=''
    observed_link="$(sudo stat -c '%d:%i:%F' -- "$SECRET_DIR/oci-smtp-user" 2>/dev/null)" || observed_link=''
    if [[ "$observed_link" == "$SYMLINK_ID:symbolic link" ]]; then
      sudo rm -- "$SECRET_DIR/oci-smtp-user" || status=1
    else
      printf '%s\n' 'Preserving changed test symlink.' >&2
      status=1
    fi
  fi
  if [[ -n "$SECRET_DIR_ID" ]]; then
    delivery_secret_remove_directory "$SECRET_DIR" "$SECRET_DIR_ID" || status=1
  fi
  if [[ -n "$SENTINEL_ID" ]]; then
    local observed=''
    observed="$(stat -c '%d:%i:%F:%u:%g:%a' -- "$SENTINEL" 2>/dev/null)" || observed=''
    if [[ "$observed" == "$SENTINEL_ID:regular file:$(id -u):$(id -g):600" ]]; then
      rm -- "$SENTINEL" || status=1
    else
      printf '%s\n' 'Preserving changed test sentinel.' >&2
      status=1
    fi
  fi
  if [[ -d "$TEMP_ROOT" && ! -L "$TEMP_ROOT" &&
    "$(stat -c '%d:%i' -- "$TEMP_ROOT" 2>/dev/null)" == "$TEMP_ROOT_ID" ]]; then
    rmdir -- "$TEMP_ROOT" || status=1
  else
    printf '%s\n' 'Preserving changed test directory.' >&2
    status=1
  fi
  exit "$status"
}
trap cleanup_test EXIT
trap 'exit 130' INT
trap 'exit 129' HUP
trap 'exit 143' TERM

printf '%s\n' 'synthetic-only sentinel' >"$SENTINEL"
chmod 0600 -- "$SENTINEL"
SENTINEL_ID="$(stat -c '%d:%i' -- "$SENTINEL")"

SECRET_DIR_ID="$(delivery_secret_create_directory "$SECRET_DIR")" || fail 'could not prepare root:1000 mode 0750 directory.'
delivery_secret_assert_directory "$SECRET_DIR" "$SECRET_DIR_ID" || fail 'protected directory metadata did not validate.'

if (cd -- "$SECRET_DIR" 2>/dev/null); then
  fail 'UID 1001 unexpectedly traversed the root:1000 mode 0750 directory.'
fi

# A symlink collision must be observed as root and preserved, never followed or overwritten.
sudo ln -s -- "$SENTINEL" "$SECRET_DIR/oci-smtp-user"
SYMLINK_ID="$(sudo stat -c '%d:%i' -- "$SECRET_DIR/oci-smtp-user")"
if delivery_secret_create_file "$SECRET_DIR" "$SECRET_DIR_ID" oci-smtp-user >/dev/null 2>&1; then
  fail 'secret creation accepted a symlink collision.'
fi
[[ "$(sudo stat -c '%d:%i:%F' -- "$SECRET_DIR/oci-smtp-user")" == "$SYMLINK_ID:symbolic link" ]] ||
  fail 'symlink collision identity changed.'
[[ "$(cat -- "$SENTINEL")" == 'synthetic-only sentinel' ]] || fail 'symlink validation changed the outside sentinel.'
sudo rm -- "$SECRET_DIR/oci-smtp-user"
SYMLINK_ID=''

SECRET_FILE_ID="$(delivery_secret_create_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME")" ||
  fail 'could not create the synthetic protected file.'
delivery_secret_assert_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" "$SECRET_FILE_ID" 000 ||
  fail 'new file identity, type, owner, group, or mode did not validate.'
if stat -c '%d:%i' -- "$SECRET_FILE" >/dev/null 2>&1; then
  fail 'UID 1001 unexpectedly inspected a file inside the protected directory.'
fi

printf '%s' 'synthetic-only-r2-key' | delivery_secret_write_from_stdin \
  "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" "$SECRET_FILE_ID" || fail 'synthetic secret write failed.'
delivery_secret_assert_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" "$SECRET_FILE_ID" 440 ||
  fail 'written file identity, type, owner, group, or mode did not validate.'
[[ "$(sudo cat -- "$SECRET_FILE")" == 'synthetic-only-r2-key' ]] || fail 'synthetic write content did not round-trip.'
if cat -- "$SECRET_FILE" >/dev/null 2>&1; then
  fail 'UID 1001 unexpectedly read the protected file.'
fi

if delivery_secret_remove_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" 999999999:999999999; then
  fail 'cleanup accepted a mismatched file identity.'
fi
delivery_secret_assert_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" "$SECRET_FILE_ID" 440 ||
  fail 'identity-mismatch cleanup did not preserve the file.'

if delivery_secret_remove_directory "$SECRET_DIR" 999999999:999999999; then
  fail 'cleanup accepted a mismatched directory identity.'
fi
delivery_secret_assert_directory "$SECRET_DIR" "$SECRET_DIR_ID" ||
  fail 'identity-mismatch cleanup did not preserve the directory.'

delivery_secret_remove_file "$SECRET_DIR" "$SECRET_DIR_ID" "$SECRET_NAME" "$SECRET_FILE_ID" ||
  fail 'owned synthetic secret cleanup failed.'
SECRET_FILE_ID=''
delivery_secret_assert_absent "$SECRET_FILE" || fail 'owned secret file remains after cleanup.'
delivery_secret_remove_directory "$SECRET_DIR" "$SECRET_DIR_ID" || fail 'owned directory cleanup failed.'
SECRET_DIR_ID=''
[[ "$(cat -- "$SENTINEL")" == 'synthetic-only sentinel' ]] || fail 'cleanup affected a sibling path.'
[[ "$(stat -c '%d:%i:%F:%u:%g:%a' -- "$SENTINEL")" == "$SENTINEL_ID:regular file:$(id -u):$(id -g):600" ]] ||
  fail 'test sentinel metadata changed.'
rm -- "$SENTINEL"
SENTINEL_ID=''
[[ -d "$TEMP_ROOT" && ! -L "$TEMP_ROOT" && "$(stat -c '%d:%i' -- "$TEMP_ROOT")" == "$TEMP_ROOT_ID" ]] ||
  fail 'test directory identity changed.'
rmdir -- "$TEMP_ROOT"
trap - EXIT INT TERM HUP

printf '%s\n' 'PASS: UID:GID 1001:1001 without GID 1000 prepared, validated, and cleaned root:1000 mode 0750/0440 synthetic secrets.'
