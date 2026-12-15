#!/usr/bin/env bash

# Privileged filesystem operations for the one-shot delivery preflight.
# The operator never needs membership in the container's secret-reading group.

delivery_secret_valid_name() {
  case "$1" in
    r2-access-key-id|r2-secret-access-key|oci-smtp-user|oci-smtp-password) return 0 ;;
    *) return 1 ;;
  esac
}

delivery_secret_stat() {
  sudo stat -c '%d:%i:%F:%u:%g:%a' -- "$1"
}

delivery_secret_assert_absent() {
  sudo sh -eu -c '
    path=$1
    [ ! -e "$path" ] && [ ! -L "$path" ]
  ' sh "$1"
}

delivery_secret_assert_directory() {
  local directory="$1" expected_id="$2" observed=''
  [[ "$expected_id" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  observed="$(delivery_secret_stat "$directory")" || return 1
  [[ "$observed" == "$expected_id:directory:0:1000:750" ]]
}

delivery_secret_create_directory() {
  local directory="$1" identity=''
  identity="$(sudo sh -eu -c '
    path=$1
    [ ! -e "$path" ] && [ ! -L "$path" ]
    mkdir -m 0700 -- "$path"
    created_id=$(stat -c "%d:%i" -- "$path")
    created=1
    cleanup_created() {
      status=$?
      trap - EXIT
      if [ "$created" = 1 ] && [ -n "$created_id" ]; then
        observed=$(stat -c "%d:%i:%F" -- "$path" 2>/dev/null) || observed=
        if [ "$observed" = "$created_id:directory" ]; then rmdir -- "$path" || status=1; fi
      fi
      exit "$status"
    }
    trap cleanup_created EXIT
    chown 0:1000 -- "$path"
    chmod 0750 -- "$path"
    metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$path")
    [ "$metadata" = "$created_id:directory:0:1000:750" ]
    printf "%s\n" "$created_id"
    created=0
    trap - EXIT
  ' sh "$directory")" || return 1
  [[ "$identity" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  printf '%s\n' "$identity"
}

delivery_secret_create_file() {
  local directory="$1" directory_id="$2" name="$3" identity=''
  delivery_secret_valid_name "$name" || return 1
  delivery_secret_assert_directory "$directory" "$directory_id" || return 1
  identity="$(sudo sh -eu -c '
    directory=$1
    expected_directory_id=$2
    name=$3
    case "$name" in
      r2-access-key-id|r2-secret-access-key|oci-smtp-user|oci-smtp-password) ;;
      *) exit 64 ;;
    esac
    directory_metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$directory")
    [ "$directory_metadata" = "$expected_directory_id:directory:0:1000:750" ]
    path=$directory/$name
    [ ! -e "$path" ] && [ ! -L "$path" ]
    umask 077
    set -C
    : >"$path"
    created_id=$(stat -c "%d:%i" -- "$path")
    created=1
    cleanup_created() {
      status=$?
      trap - EXIT
      if [ "$created" = 1 ] && [ -n "$created_id" ]; then
        observed=$(stat -c "%d:%i:%F" -- "$path" 2>/dev/null) || observed=
        if [ "$observed" = "$created_id:regular empty file" ]; then rm -- "$path" || status=1; fi
      fi
      exit "$status"
    }
    trap cleanup_created EXIT
    chown 0:1000 -- "$path"
    chmod 000 -- "$path"
    metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$path")
    [ "$metadata" = "$created_id:regular empty file:0:1000:0" ]
    printf "%s\n" "$created_id"
    created=0
    trap - EXIT
  ' sh "$directory" "$directory_id" "$name")" || return 1
  [[ "$identity" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  printf '%s\n' "$identity"
}

delivery_secret_assert_file() {
  local directory="$1" directory_id="$2" name="$3" file_id="$4" mode="$5" observed=''
  delivery_secret_valid_name "$name" || return 1
  [[ "$file_id" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  [[ "$mode" == 000 || "$mode" == 440 ]] || return 1
  delivery_secret_assert_directory "$directory" "$directory_id" || return 1
  observed="$(delivery_secret_stat "$directory/$name")" || return 1
  case "$mode:$observed" in
    "000:$file_id:regular empty file:0:1000:0"|"000:$file_id:regular file:0:1000:0"|\
    "440:$file_id:regular empty file:0:1000:440"|"440:$file_id:regular file:0:1000:440") return 0 ;;
    *) return 1 ;;
  esac
}

delivery_secret_write_from_stdin() {
  local directory="$1" directory_id="$2" name="$3" file_id="$4"
  delivery_secret_valid_name "$name" || return 1
  [[ "$file_id" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  delivery_secret_assert_directory "$directory" "$directory_id" || return 1
  sudo sh -eu -c '
    directory=$1
    expected_directory_id=$2
    name=$3
    expected_file_id=$4
    case "$name" in
      r2-access-key-id|r2-secret-access-key|oci-smtp-user|oci-smtp-password) ;;
      *) exit 64 ;;
    esac
    directory_metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$directory")
    [ "$directory_metadata" = "$expected_directory_id:directory:0:1000:750" ]
    path=$directory/$name
    metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$path")
    [ "$metadata" = "$expected_file_id:regular empty file:0:1000:0" ]
    cat >"$path"
    chown 0:1000 -- "$path"
    chmod 0440 -- "$path"
    metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$path")
    [ "$metadata" = "$expected_file_id:regular file:0:1000:440" ] ||
      [ "$metadata" = "$expected_file_id:regular empty file:0:1000:440" ]
  ' sh "$directory" "$directory_id" "$name" "$file_id"
}

delivery_secret_remove_file() {
  local directory="$1" directory_id="$2" name="$3" file_id="$4"
  delivery_secret_valid_name "$name" || return 1
  [[ "$file_id" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  sudo sh -eu -c '
    directory=$1
    expected_directory_id=$2
    name=$3
    expected_file_id=$4
    case "$name" in
      r2-access-key-id|r2-secret-access-key|oci-smtp-user|oci-smtp-password) ;;
      *) exit 64 ;;
    esac
    directory_metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$directory")
    [ "$directory_metadata" = "$expected_directory_id:directory:0:1000:750" ]
    path=$directory/$name
    metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$path")
    case "$metadata" in
      "$expected_file_id:regular empty file:0:1000:0"|"$expected_file_id:regular file:0:1000:0"|\
      "$expected_file_id:regular empty file:0:1000:440"|"$expected_file_id:regular file:0:1000:440") ;;
      *) exit 65 ;;
    esac
    rm -- "$path"
    [ ! -e "$path" ] && [ ! -L "$path" ]
  ' sh "$directory" "$directory_id" "$name" "$file_id"
}

delivery_secret_remove_directory() {
  local directory="$1" directory_id="$2"
  [[ "$directory_id" =~ ^[0-9]+:[0-9]+$ ]] || return 1
  sudo sh -eu -c '
    path=$1
    expected_id=$2
    metadata=$(stat -c "%d:%i:%F:%u:%g:%a" -- "$path")
    [ "$metadata" = "$expected_id:directory:0:1000:750" ]
    rmdir -- "$path"
    [ ! -e "$path" ] && [ ! -L "$path" ]
  ' sh "$directory" "$directory_id"
}
