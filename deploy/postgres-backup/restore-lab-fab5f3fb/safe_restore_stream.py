#!/usr/bin/python3
"""Fixed-path streaming restore for dusema-restore-fab5f3fb.
Writes data members directly to their assigned volumes; no data spool is used.
Only a root-owned fixed launcher that starts from ``env -i`` and invokes
``/usr/bin/python3 -I -S`` may run this module. Python can add exactly
``LC_CTYPE=C.UTF-8`` to ``os.environ`` while coercing the C locale; the helper
allows only that specific startup mutation. In-module startup checks are
post-startup refusal guards; they cannot undo code loaded before this module.
Install the helper atomically under root-only ancestors after digest
verification; argv[0] is not proof of the executing script inode. The Docker
socket is still reached by pathname, and consumer checks are race detectors,
not a lock against privileged Docker API clients. Restoration needs an
administrator-enforced exclusive Docker maintenance window. The preflight
action performs the same identity, dependency, marker, destination, consumer,
emptiness, and capacity checks without reading stdin or creating files; the
stream action repeats them immediately before it accepts archive bytes.
"""
import argparse
import datetime
import fcntl
import hashlib
import json
import os
import posixpath
import re
import stat
import subprocess
import sys
import tarfile
from pathlib import Path

PROJECT = Path("/home/ubuntu/dusema-restore-fab5f3fb")
BASE = Path("/var/lib/dusema-restore-fab5f3fb")
HELPER_PATH = BASE / "safe_restore_stream.py"
RESTORE_ATTEMPT_ID = "attempt-02"
PREVIOUS_ATTEMPT_ID = "attempt-01"
PREVIOUS_FAILED_UTC = "2026-12-14T01:30:33.096619+00:00"
PREVIOUS_FAILURE_REASON = "stream digest header is missing or malformed"
PREVIOUS_HELPER_SHA256 = "9879d03b1dbc629cb43975abdcf592917aa190c7ac3791f2439ebcd1ba33e51f"
PREVIOUS_HELPER_BACKUP = BASE / "versions" / PREVIOUS_ATTEMPT_ID / "safe_restore_stream.py"
PREVIOUS_VOLUME_MARKER = BASE / "volumes-restore-in-progress.json"
PREVIOUS_VOLUME_EVIDENCE = BASE / "evidence" / "volume-archive"
PREVIOUS_CONFIG_EVIDENCE = BASE / "evidence" / "config-archive"
TRANSITION_PATH = BASE / (RESTORE_ATTEMPT_ID + "-transition.json")
RESTORE_LAUNCHERS = {
    "volumes_preflight": Path("/usr/local/sbin/dusema-restore-fab5f3fb-volumes-preflight"),
    "config_preflight": Path("/usr/local/sbin/dusema-restore-fab5f3fb-config-preflight"),
    "volumes_stream": Path("/usr/local/sbin/dusema-restore-fab5f3fb-volumes-stream"),
    "config_stream": Path("/usr/local/sbin/dusema-restore-fab5f3fb-config-stream"),
    "volumes_finalize": Path("/usr/local/sbin/dusema-restore-fab5f3fb-volumes-finalize"),
    "config_finalize": Path("/usr/local/sbin/dusema-restore-fab5f3fb-config-finalize"),
}
PYTHON_PATH = Path("/usr/bin/python3")
DOCKER_PATH = Path("/usr/bin/docker")
DOCKER_SOCKET_PATH = Path("/var/run/docker.sock")
DOCKER_HOST = "unix://" + str(DOCKER_SOCKET_PATH)
TARGET_SHA = "fab5f3fb97ce7f5ace03c2e53ea46b62f3d5e542"
SOURCE_SHA = "44a38999e665bb7212f9e67f51305367a6877579"
# Read-only VPS identity inspection on 2026-12-13 verified ubuntu as 1001:1001
# with home /home/ubuntu. This is a fixed host contract, not a runtime guess.
PROJECT_OWNER_NAME = "ubuntu"
PROJECT_OWNER_UID = 1001
PROJECT_OWNER_GID = 1001
PROJECT_OWNER_HOME = "/home/ubuntu"
VOLUME_ROOT = "/var/lib/docker/volumes"
LOCK_PATH = BASE / ".restore-stream.lock"
EVIDENCE = BASE / "evidence"
VOLUME_EVIDENCE = EVIDENCE / "volume-archive-attempt-02"
CONFIG_EVIDENCE = EVIDENCE / "config-archive-attempt-02"
CONFIG_PAYLOAD = CONFIG_EVIDENCE / "payload"

VOLUMES = {
    "dusema-dev-clean-demo-postgres-data/_data": {
        "name": "dusema-restore-fab5f3fb-postgres-data", "logical": "postgres_data",
        "count": 1975, "root_uid": 999, "root_gid": 999, "root_mode": 0o1777,
    },
    "dusema-dev-clean-demo-uploads/_data": {
        "name": "dusema-restore-fab5f3fb-uploads", "logical": "uploads",
        "count": 14, "root_uid": 1000, "root_gid": 1000, "root_mode": 0o0755,
    },
    "dusema-dev-clean-demo-api-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-api-secrets", "logical": "api_secrets",
        "count": 6, "root_uid": 0, "root_gid": 1000, "root_mode": 0o0550,
    },
    "dusema-dev-clean-demo-audit-provisioner-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-audit-provisioner-secrets", "logical": "audit_provisioner_secrets",
        "count": 3, "root_uid": 0, "root_gid": 1003, "root_mode": 0o0550,
    },
    "dusema-dev-clean-demo-db-bootstrap-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-db-bootstrap-secrets", "logical": "database_bootstrap_secrets",
        "count": 4, "root_uid": 0, "root_gid": 1002, "root_mode": 0o0550,
    },
    "dusema-dev-clean-demo-db-maintenance-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-db-maintenance-secrets", "logical": "database_maintenance_secrets",
        "count": 2, "root_uid": 0, "root_gid": 1007, "root_mode": 0o0550,
    },
    "dusema-dev-clean-demo-migrator-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-migrator-secrets", "logical": "migrator_secrets",
        "count": 2, "root_uid": 0, "root_gid": 1001, "root_mode": 0o0550,
    },
    "dusema-dev-clean-demo-postgres-integration-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-postgres-integration-secrets", "logical": "postgres_integration_secrets",
        "count": 3, "root_uid": 0, "root_gid": 1004, "root_mode": 0o0550,
    },
    "dusema-dev-clean-demo-postgres-secrets/_data": {
        "name": "dusema-restore-fab5f3fb-postgres-secrets", "logical": "postgres_secrets",
        "count": 2, "root_uid": 0, "root_gid": 999, "root_mode": 0o0550,
    },
}
TOTAL_VOLUME_MEMBERS = 2012
TOTAL_VOLUME_ROOT_MEMBERS = 2011
MANIFEST_NAME = "backup-manifest.txt"
MANIFEST_META = (2909, 1001, 1001, 0o0600)
PGDATA_META = (999, 0, 0o0700)
WAL_SIZE = 16 * 1024 * 1024
TAR_BLOCK_BYTES = 512
TAR_END_MARKER_BYTES = 2 * TAR_BLOCK_BYTES
TAR_RECORD_BYTES = 20 * TAR_BLOCK_BYTES
# Match the already-versioned PostgreSQL restore procedure's 64 MiB free-space
# reserve; use f_bavail from each pinned volume filesystem, not ciphertext size
# (GPG compression makes ciphertext length an unsafe plaintext upper bound).
STREAM_SPACE_RESERVE_BYTES = 64 * 1024 * 1024
WAL_NAME = re.compile(r"^[0-9A-F]{24}$")
SHA256_NAME = re.compile(r"^[0-9a-fA-F]{64}$")
CONFIG_FILES = {
    "source/deploy/local-staging/compose.yaml": (23538, 1001, 1001, 0o0664),
    "source/deploy/vps-dev/compose.demo.yaml": (9903, 1001, 1001, 0o0664),
    "config/demo.env": (917, 1001, 1001, 0o0600),
    "config/compose-preserve-resources.yaml": (1333, 1001, 1001, 0o0600),
    "config-manifest.txt": (1169, 1001, 1001, 0o0600),
}


class RestoreError(Exception):
    pass


class HashingReader:
    """Hash every byte read from the decrypted stream without storing it."""

    def __init__(self, source, max_bytes=None):
        self.source = source
        self.max_bytes = max_bytes
        self.digest = hashlib.sha256()
        self.byte_count = 0
        self.eof = False
        self.member_end = None
        self.tail_bytes = 0
        self.tail_is_zero = True

    def mark_member_end(self, end_offset):
        if end_offset < self.byte_count:
            fail("TAR parser read beyond the current member end before it was validated")
        self.member_end = end_offset
        self.tail_bytes = 0
        self.tail_is_zero = True

    def read(self, size=-1):
        chunk = self.source.read(size)
        if chunk:
            if self.max_bytes is not None and self.byte_count + len(chunk) > self.max_bytes:
                fail("decrypted TAR stream exceeds the available-space byte limit")
            start = self.byte_count
            self.digest.update(chunk)
            self.byte_count += len(chunk)
            if self.member_end is not None and self.byte_count > self.member_end:
                tail_start = max(0, self.member_end - start)
                tail = chunk[tail_start:]
                self.tail_bytes += len(tail)
                if tail and any(tail):
                    self.tail_is_zero = False
        else:
            self.eof = True
        return chunk

    def drain(self):
        while self.read(1024 * 1024):
            pass
        return self.digest.hexdigest()


TAR_MAX_OCTAL_SIZE = (1 << (3 * 11)) - 1
TAR_ALLOWED_TYPES = {
    tarfile.REGTYPE,
    tarfile.AREGTYPE,
    tarfile.DIRTYPE,
    tarfile.SYMTYPE,
    tarfile.LNKTYPE,
}
TAR_EXTENSION_TYPES = {
    tarfile.XHDTYPE,
    tarfile.XGLTYPE,
    tarfile.GNUTYPE_LONGNAME,
    tarfile.GNUTYPE_LONGLINK,
}


class TarHeaderGuard:
    """Reject unsupported TAR headers before tarfile can consume their body."""

    def __init__(self, source, kind):
        self.source = source
        self.kind = kind
        self.body_remaining = 0
        self.terminal = False

    def _read_header(self):
        chunks = []
        remaining = TAR_BLOCK_BYTES
        while remaining:
            chunk = self.source.read(remaining)
            if not chunk:
                if not chunks:
                    return None
                fail("incomplete TAR header block")
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks)

    def _validate_header(self, block):
        typeflag = block[156:157]
        if typeflag in TAR_EXTENSION_TYPES:
            fail("archive contains unsupported TAR extension header")
        if typeflag not in TAR_ALLOWED_TYPES:
            fail("special archive member type is rejected")
        if self.kind == "config" and typeflag not in (tarfile.REGTYPE, tarfile.AREGTYPE):
            fail("non-regular member is outside the protected config allowlist")
        if block[124] & 0x80:
            fail("GNU base-256 TAR size fields are unsupported")
        try:
            member = tarfile.TarInfo.frombuf(block, tarfile.ENCODING, "surrogateescape")
        except (tarfile.TarError, UnicodeError, ValueError, OverflowError):
            fail("TAR header is malformed")
        if member.size < 0 or member.size > TAR_MAX_OCTAL_SIZE:
            fail("TAR member size exceeds the supported USTAR limit")
        return member.size

    def read(self, size):
        if size is None or size < 0:
            fail("unbounded TAR stream reads are rejected")
        if size == 0 or self.terminal:
            return b""
        if self.body_remaining:
            chunk = self.source.read(min(size, self.body_remaining))
            if not chunk:
                fail("TAR member body is truncated")
            self.body_remaining -= len(chunk)
            return chunk
        if size != TAR_BLOCK_BYTES:
            fail("TAR parser requested a non-block read at a member boundary")
        block = self._read_header()
        if block is None:
            return b""
        if block == bytes(TAR_BLOCK_BYTES):
            self.terminal = True
            return block
        member_size = self._validate_header(block)
        self.body_remaining = ((member_size + TAR_BLOCK_BYTES - 1) // TAR_BLOCK_BYTES) * TAR_BLOCK_BYTES
        return block


def config_stream_byte_limit():
    padded_sizes = [((size + TAR_BLOCK_BYTES - 1) // TAR_BLOCK_BYTES) * TAR_BLOCK_BYTES
                    for size, _uid, _gid, _mode in CONFIG_FILES.values()]
    minimum = sum(TAR_BLOCK_BYTES + size for size in padded_sizes) + TAR_END_MARKER_BYTES
    # GNU tar and Python's tar writer may pad the final record with zero blocks.
    return ((minimum + TAR_RECORD_BYTES - 1) // TAR_RECORD_BYTES) * TAR_RECORD_BYTES


def volume_stream_byte_limit(roots_fds):
    if not roots_fds:
        fail("volume filesystem capacity cannot be established")
    try:
        filesystems = [os.statvfs(fd) for fd in roots_fds.values()]
        available_bytes = min(info.f_bavail * info.f_frsize for info in filesystems)
    except (AttributeError, OSError, ValueError):
        fail("volume filesystem available capacity cannot be measured")
    if available_bytes <= STREAM_SPACE_RESERVE_BYTES:
        fail("volume filesystem lacks space beyond the protected reserve")
    return available_bytes - STREAM_SPACE_RESERVE_BYTES


def ensure_member_fits_stream_limit(ti, reader):
    if not isinstance(ti.size, int) or ti.size < 0 or not isinstance(ti.offset_data, int):
        fail("archive member size or offset is invalid")
    padded_size = ((ti.size + TAR_BLOCK_BYTES - 1) // TAR_BLOCK_BYTES) * TAR_BLOCK_BYTES
    required_minimum = ti.offset_data + padded_size + TAR_END_MARKER_BYTES
    if reader.max_bytes is not None and required_minimum > reader.max_bytes:
        fail("archive member exceeds the remaining stream byte limit")


def read_stream_digest_header(source):
    header = source.readline(74)
    prefix = b"SHA256="
    if header.endswith(b"\r\n"):
        digest_bytes = header[:-2]
    elif header.endswith(b"\n"):
        digest_bytes = header[:-1]
    else:
        fail("stream digest header is missing or malformed")
    if len(digest_bytes) != len(prefix) + 64 or not digest_bytes.startswith(prefix):
        fail("stream digest header is missing or malformed")
    try:
        digest = digest_bytes[len(prefix):].decode("ascii")
    except UnicodeDecodeError:
        fail("stream digest header is not ASCII")
    if not SHA256_NAME.fullmatch(digest):
        fail("stream digest header is not a SHA-256 value")
    return digest.lower()


def fail(message):
    raise RestoreError(message)


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def write_new(path, data, mode=0o0600, uid=0, gid=0):
    fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), mode)
    try:
        with os.fdopen(fd, "wb", closefd=False) as stream:
            stream.write(data)
            stream.flush()
            os.fsync(fd)
        os.fchown(fd, uid, gid)
        os.fchmod(fd, mode)
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic_json(path, value):
    temp = Path(str(path) + ".tmp")
    write_new(temp, json_bytes(value), 0o0600, 0, 0)
    os.replace(temp, path)
    fd = os.open(str(path.parent), os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def close_guard_fds(fds):
    for fd in reversed(fds or []):
        try:
            os.close(fd)
        except OSError:
            pass


def checked_directory_expectations():
    return {
        "/": (0, 0, 0o0755, 0),
        "/home": (0, 0, 0o0755, 0),
        # The ubuntu home may be owner-writable, but group/other must not be.
        PROJECT_OWNER_HOME: (PROJECT_OWNER_UID, PROJECT_OWNER_GID, None, 0o0022),
        str(PROJECT): (PROJECT_OWNER_UID, PROJECT_OWNER_GID, 0o0750, 0),
        "/var": (0, 0, 0o0755, 0),
        "/var/lib": (0, 0, 0o0755, 0),
        "/var/lib/docker": (0, 0, None, 0o0022),
        str(EVIDENCE): (0, 0, 0o0700, 0),
        str(BASE / "versions"): (0, 0, 0o0700, 0),
        str(BASE / "versions" / PREVIOUS_ATTEMPT_ID): (0, 0, 0o0700, 0),
        VOLUME_ROOT: (0, 0, None, 0o0022),
        str(BASE): (0, 0, 0o0700, 0),
        "/usr": (0, 0, 0o0755, 0),
        "/usr/bin": (0, 0, 0o0755, 0),
        "/usr/local": (0, 0, 0o0755, 0),
        "/usr/local/sbin": (0, 0, 0o0755, 0),
        "/etc": (0, 0, 0o0755, 0),
        "/run": (0, 0, 0o0755, 0),
    }


def verify_directory_fd(fd, expected, path="<fixed path>"):
    st = os.fstat(fd)
    expected_uid, expected_gid, expected_mode, forbidden_mode = expected
    mode = stat.S_IMODE(st.st_mode)
    if not stat.S_ISDIR(st.st_mode):
        fail(f"fixed path component {path}: expected directory, observed {stat.filemode(st.st_mode)}")
    if (st.st_uid, st.st_gid) != (expected_uid, expected_gid):
        expected_identity = (
            f"{PROJECT_OWNER_NAME} uid:gid={expected_uid}:{expected_gid}"
            if path in (PROJECT_OWNER_HOME, str(PROJECT)) and
            (expected_uid, expected_gid) == (PROJECT_OWNER_UID, PROJECT_OWNER_GID)
            else f"uid:gid={expected_uid}:{expected_gid}"
        )
        fail(
            f"fixed path component {path}: owner mismatch; expected {expected_identity}, "
            f"observed uid:gid={st.st_uid}:{st.st_gid}"
        )
    if expected_mode is not None and mode != expected_mode:
        fail(f"fixed path component {path}: mode mismatch; expected 0o{expected_mode:04o}, observed 0o{mode:04o}")
    if mode & forbidden_mode:
        fail(
            f"fixed path component {path}: untrusted group/other write bit; "
            f"forbidden mask 0o{forbidden_mode:04o}, observed 0o{mode:04o}"
        )


def open_checked_directory_chain(path, expectations, held_fds):
    """Open every component relative to its already-checked parent, no symlinks."""
    path_text = os.fspath(path)
    if not path_text.startswith("/") or path_text == "/" or "\\" in path_text:
        fail("fixed directory path is not a canonical absolute path")
    parts = path_text[1:].split("/")
    if any(not part or part in (".", "..") for part in parts):
        fail("fixed directory path contains an ambiguous component")
    flags = os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0)
    if not getattr(os, "O_NOFOLLOW", 0) or not getattr(os, "O_DIRECTORY", 0):
        fail("host lacks required no-follow directory-open flags")
    first_new_fd = len(held_fds)
    try:
        fd = os.open("/", flags)
        held_fds.append(fd)
        verify_directory_fd(fd, expectations["/"], "/")
        prefix = ""
        for part in parts:
            prefix += "/" + part
            child_fd = os.open(part, flags, dir_fd=fd)
            held_fds.append(child_fd)
            if prefix not in expectations:
                fail("fixed path component has no owner/mode policy")
            verify_directory_fd(child_fd, expectations[prefix], prefix)
            fd = child_fd
        return fd
    except Exception:
        close_guard_fds(held_fds[first_new_fd:])
        del held_fds[first_new_fd:]
        raise


def verify_regular_fd(fd, expected_uid, expected_gid, expected_mode, error):
    st = os.fstat(fd)
    if not stat.S_ISREG(st.st_mode) or (
        st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)
    ) != (expected_uid, expected_gid, expected_mode):
        fail(error)
    return st


def open_regular_at(parent_fd, name, held_fds, expected_uid, expected_gid, expected_mode, error):
    fd = os.open(name, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0), dir_fd=parent_fd)
    held_fds.append(fd)
    try:
        verify_regular_fd(fd, expected_uid, expected_gid, expected_mode, error)
        return fd
    except Exception:
        held_fds.remove(fd)
        os.close(fd)
        raise


def verify_running_interpreter(interpreter_st):
    try:
        running_st = os.stat("/proc/self/exe")
    except OSError:
        fail("running Python executable identity cannot be verified")
    verify_same_file_identity(interpreter_st, running_st)


def verify_same_file_identity(expected_st, actual_st):
    if (actual_st.st_dev, actual_st.st_ino) != (expected_st.st_dev, expected_st.st_ino):
        fail("running Python executable is not the fixed system interpreter")


def verify_python_startup(flags=None):
    flags = sys.flags if flags is None else flags
    if not getattr(flags, "isolated", 0) or not getattr(flags, "no_site", 0):
        fail("fixed launcher must start Python with isolated mode and site disabled")


def verify_launch_environment(environment=None):
    environment = os.environ if environment is None else environment
    if environment and environment != {"LC_CTYPE": "C.UTF-8"}:
        fail("fixed root launcher environment contains unexpected variables")


def parse_docker_group_gid(contents):
    try:
        records = [line.split(":") for line in contents.decode("ascii").splitlines() if line]
        docker_records = [record for record in records if len(record) == 4 and record[0] == "docker"]
        if len(docker_records) != 1 or not docker_records[0][2].isdigit():
            fail("the fixed Docker socket group cannot be identified")
        return int(docker_records[0][2])
    except UnicodeDecodeError:
        fail("system group database is not valid ASCII")


def docker_group_gid(etc_fd, held_fds):
    group_fd = os.open("group", os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0), dir_fd=etc_fd)
    held_fds.append(group_fd)
    verify_regular_fd(group_fd, 0, 0, 0o0644, "system group database metadata changed")
    contents = bytearray()
    while True:
        chunk = os.read(group_fd, 65536)
        if not chunk:
            break
        contents.extend(chunk)
        if len(contents) > 1024 * 1024:
            fail("system group database exceeds the expected bound")
    return parse_docker_group_gid(bytes(contents))


def verify_fixed_symlink_metadata(st, target, expected_target, expected_uid=0, expected_gid=0):
    if not stat.S_ISLNK(st.st_mode) or (
        st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)
    ) != (expected_uid, expected_gid, 0o0777) or target != expected_target:
        fail("fixed system symlink owner, mode, or target changed")


def python_symlink_target(st, target):
    if not stat.S_ISLNK(st.st_mode) or (
        st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)
    ) != (0, 0, 0o0777) or not re.fullmatch(r"python3(?:\.\d+)*", target):
        fail("fixed Python interpreter symlink owner, mode, or target changed")
    return target


def verify_docker_socket_stat(st, docker_gid):
    if not stat.S_ISSOCK(st.st_mode) or (
        st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)
    ) != (0, docker_gid, 0o0660):
        fail("fixed Docker socket owner, group, type, or mode changed")


def verify_docker_socket(var_fd, run_fd, docker_gid):
    # The retained /run descriptor pins the parent, but Docker CLI later opens
    # the socket by pathname. Only root can replace that path; Docker-group
    # clients can still race daemon state and therefore require an admin window.
    link_st = os.stat("run", dir_fd=var_fd, follow_symlinks=False)
    verify_fixed_symlink_metadata(link_st, os.readlink("run", dir_fd=var_fd), "/run")
    st = os.stat(DOCKER_SOCKET_PATH.name, dir_fd=run_fd, follow_symlinks=False)
    verify_docker_socket_stat(st, docker_gid)


def verify_directory_fd_owner_and_writability(fd, owner_uid, owner_gid, error):
    st = os.fstat(fd)
    if not stat.S_ISDIR(st.st_mode) or (st.st_uid, st.st_gid) != (owner_uid, owner_gid):
        fail(error)
    if stat.S_IMODE(st.st_mode) & 0o0022:
        fail(error)
    return st


def open_runtime_dependency_guards(held_fds, expectations, *, check_python):
    usr_bin_fd = open_checked_directory_chain("/usr/bin", expectations, held_fds)
    var_fd = open_checked_directory_chain("/var", expectations, held_fds)
    run_fd = open_checked_directory_chain("/run", expectations, held_fds)
    etc_fd = open_checked_directory_chain("/etc", expectations, held_fds)

    docker_fd = open_regular_at(
        usr_bin_fd, DOCKER_PATH.name, held_fds, 0, 0, 0o0755, "fixed Docker executable metadata changed"
    )
    docker_gid = docker_group_gid(etc_fd, held_fds)
    verify_docker_socket(var_fd, run_fd, docker_gid)

    if check_python:
        python_link_st = os.stat(PYTHON_PATH.name, dir_fd=usr_bin_fd, follow_symlinks=False)
        if stat.S_ISLNK(python_link_st.st_mode):
            target = python_symlink_target(
                python_link_st, os.readlink(PYTHON_PATH.name, dir_fd=usr_bin_fd)
            )
        else:
            target = PYTHON_PATH.name
        python_fd = open_regular_at(
            usr_bin_fd, target, held_fds, 0, 0, 0o0755, "fixed Python interpreter metadata changed"
        )
        verify_running_interpreter(os.fstat(python_fd))
    return docker_fd


def run_pinned_executable(executable_fd, args, **kwargs):
    if os.name != "posix" or not args:
        fail("fixed descriptor-based execution requires POSIX")
    executable = f"/proc/self/fd/{executable_fd}"
    return subprocess.run(
        args,
        executable=executable,
        pass_fds=(executable_fd,),
        **kwargs,
    )


def safe_project():
    verify_python_startup()
    verify_launch_environment()
    if os.geteuid() != 0:
        fail("root-owned launcher is required")
    if not getattr(os, "O_NOFOLLOW", 0) or not getattr(os, "O_DIRECTORY", 0):
        fail("host lacks required no-follow filesystem support")
    held_fds = []
    try:
        expectations = checked_directory_expectations()
        open_checked_directory_chain(PROJECT, expectations, held_fds)
        base_fd = open_checked_directory_chain(BASE, expectations, held_fds)
        open_regular_at(
            base_fd, HELPER_PATH.name, held_fds, 0, 0, 0o0500,
            "privileged helper owner or mode changed",
        )
        # argv[0] is a path assertion, not an inode proof. The admin launcher and
        # root-only install chain must establish the source identity before exec.
        if os.path.abspath(sys.argv[0]) != str(HELPER_PATH):
            fail("invoked script path is not the fixed privileged helper")
        open_runtime_dependency_guards(held_fds, expectations, check_python=True)
        # Retain descriptors through the operation so validated ancestors remain pinned.
        return held_fds
    except Exception:
        close_guard_fds(held_fds)
        raise


def lock():
    fd = os.open(str(LOCK_PATH), os.O_RDWR | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0), 0o0600)
    os.fchown(fd, 0, 0)
    os.fchmod(fd, 0o0600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        fail("another restore operation is active")
    return fd


def markers(kind):
    return {
        "in_progress": BASE / (RESTORE_ATTEMPT_ID + "-" + kind + "-restore-in-progress.json"),
        "awaiting": BASE / (RESTORE_ATTEMPT_ID + "-" + kind + "-restore-awaiting-owner-gpg-confirmation.json"),
        "complete": BASE / (RESTORE_ATTEMPT_ID + "-" + kind + "-restore-complete.json"),
    }


def refuse_existing_markers(kind):
    if any(os.path.lexists(path) for path in markers(kind).values()):
        fail("marker exists; partial restores cannot be retried or resumed")


def verify_restore_lock_available():
    """Probe an existing lock with a read-only descriptor and no file creation."""
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_CLOEXEC", 0)
    try:
        fd = os.open(str(LOCK_PATH), flags)
    except FileNotFoundError:
        return
    except OSError:
        fail("restore lock cannot be inspected safely")
    try:
        verify_regular_fd(fd, 0, 0, 0o0600, "restore lock owner or mode changed")
        try:
            fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            fail("another restore operation is active")
        finally:
            try:
                fcntl.flock(fd, fcntl.LOCK_UN)
            except OSError:
                pass
    finally:
        os.close(fd)


def verify_protected_directory_if_present(path):
    try:
        st = os.lstat(path)
    except FileNotFoundError:
        return False
    except OSError:
        fail("protected evidence destination cannot be inspected safely")
    if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode) or (
        st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)
    ) != (0, 0, 0o0700):
        fail("protected evidence directory owner or mode changed")
    return True


def read_root_file(path, expected_mode, max_bytes=128 * 1024):
    """Read a fixed root-owned file through checked parent descriptors."""
    held_fds = []
    try:
        parent_fd = open_checked_directory_chain(path.parent, checked_directory_expectations(), held_fds)
        file_fd = open_regular_at(
            parent_fd, path.name, held_fds, 0, 0, expected_mode,
            "protected restore metadata owner or mode changed",
        )
        chunks = []
        byte_count = 0
        while True:
            chunk = os.read(file_fd, min(65536, max_bytes + 1 - byte_count))
            if not chunk:
                return b"".join(chunks)
            chunks.append(chunk)
            byte_count += len(chunk)
            if byte_count > max_bytes:
                fail("protected restore metadata exceeds its fixed size bound")
    finally:
        close_guard_fds(held_fds)


def sha256_root_file(path, expected_mode):
    return hashlib.sha256(read_root_file(path, expected_mode, max_bytes=2 * 1024 * 1024)).hexdigest()


def protected_directory_entries(path):
    held_fds = []
    try:
        parent_fd = open_checked_directory_chain(path.parent, checked_directory_expectations(), held_fds)
        fd = os.open(path.name, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0), dir_fd=parent_fd)
        held_fds.append(fd)
        verify_directory_fd(fd, (0, 0, 0o0700, 0), str(path))
        with os.scandir(fd) as entries:
            return sorted(entry.name for entry in entries)
    except FileNotFoundError:
        fail("previous restore evidence directory is missing")
    finally:
        close_guard_fds(held_fds)


def inspect_previous_attempt():
    marker_bytes = read_root_file(PREVIOUS_VOLUME_MARKER, 0o0600)
    try:
        marker = json.loads(marker_bytes)
    except (json.JSONDecodeError, UnicodeDecodeError):
        fail("previous failed-attempt marker is malformed")
    if (
        marker.get("kind") != "volumes"
        or marker.get("state") != "FAILED_INCOMPLETE"
        or marker.get("source_sha") != SOURCE_SHA
        or marker.get("target_sha") != TARGET_SHA
        or marker.get("failed_utc") != PREVIOUS_FAILED_UTC
    ):
        fail("previous failed-attempt identity differs from the fixed record")
    for path in (
        BASE / "volumes-restore-awaiting-owner-gpg-confirmation.json",
        BASE / "volumes-restore-complete.json",
        BASE / "config-restore-in-progress.json",
        BASE / "config-restore-awaiting-owner-gpg-confirmation.json",
        BASE / "config-restore-complete.json",
    ):
        if os.path.lexists(path):
            fail("unexpected marker exists outside the fixed failed attempt")
    if os.path.lexists(PREVIOUS_CONFIG_EVIDENCE):
        fail("unexpected configuration evidence exists outside the fixed failed attempt")
    evidence_entries = protected_directory_entries(PREVIOUS_VOLUME_EVIDENCE)
    if evidence_entries:
        fail("previous volume evidence is not empty; a new attempt cannot reuse these targets")
    previous_helper_sha256 = sha256_root_file(PREVIOUS_HELPER_BACKUP, 0o0500)
    if previous_helper_sha256 != PREVIOUS_HELPER_SHA256:
        fail("preserved previous helper hash differs from the failed attempt")
    return {
        "marker_sha256": hashlib.sha256(marker_bytes).hexdigest(),
        "marker": marker,
        "evidence_entries": evidence_entries,
        "previous_helper_sha256": previous_helper_sha256,
    }


def installed_restore_code_sha256():
    return {
        "helper": sha256_root_file(HELPER_PATH, 0o0500),
        **{
            name: sha256_root_file(path, 0o0500)
            for name, path in RESTORE_LAUNCHERS.items()
        },
    }


def validate_attempt_transition_record(record, previous, new_code_sha256):
    expected_code_names = {"helper", *RESTORE_LAUNCHERS}
    if (
        not isinstance(new_code_sha256, dict)
        or set(new_code_sha256) != expected_code_names
        or any(not isinstance(value, str) or not SHA256_NAME.fullmatch(value) for value in new_code_sha256.values())
    ):
        fail("attempt transition code hash set is incomplete or malformed")
    expected = {
        "schema": 1,
        "previous_attempt_id": PREVIOUS_ATTEMPT_ID,
        "new_attempt_id": RESTORE_ATTEMPT_ID,
        "source_sha": SOURCE_SHA,
        "target_sha": TARGET_SHA,
        "previous_failure_state": "FAILED_INCOMPLETE",
        "previous_failure_utc": PREVIOUS_FAILED_UTC,
        "previous_failure_reason": PREVIOUS_FAILURE_REASON,
        "previous_helper_sha256": PREVIOUS_HELPER_SHA256,
        "previous_helper_backup": str(PREVIOUS_HELPER_BACKUP),
        "previous_marker_path": str(PREVIOUS_VOLUME_MARKER),
        "previous_marker_sha256": previous["marker_sha256"],
        "previous_evidence_path": str(PREVIOUS_VOLUME_EVIDENCE),
        "previous_evidence_entry_count": 0,
        "tar_member_write_count": 0,
        "pristine_volume_roots_verified": True,
        "volume_names": sorted(spec["name"] for spec in VOLUMES.values()),
        "new_code_sha256": new_code_sha256,
        "actor": PROJECT_OWNER_NAME,
        "actor_basis": "configured SSH principal; not independently attested by helper",
        "administrator_euid": 0,
    }
    if (
        not isinstance(record, dict)
        or set(record) != set(expected) | {"transition_utc"}
        or any(record.get(key) != value for key, value in expected.items())
    ):
        fail("attempt transition record does not match the fixed previous and new identities")
    if previous["evidence_entries"] or previous["previous_helper_sha256"] != PREVIOUS_HELPER_SHA256:
        fail("previous attempt evidence or helper preservation is not verified")
    transition_utc = record.get("transition_utc")
    try:
        parsed = datetime.datetime.fromisoformat(transition_utc)
    except (TypeError, ValueError):
        fail("attempt transition timestamp is invalid")
    if parsed.utcoffset() != datetime.timedelta(0):
        fail("attempt transition timestamp is not UTC")
    return record


def create_attempt_transition_record(previous, new_code_sha256):
    return {
        "schema": 1,
        "previous_attempt_id": PREVIOUS_ATTEMPT_ID,
        "new_attempt_id": RESTORE_ATTEMPT_ID,
        "source_sha": SOURCE_SHA,
        "target_sha": TARGET_SHA,
        "previous_failure_state": "FAILED_INCOMPLETE",
        "previous_failure_utc": PREVIOUS_FAILED_UTC,
        "previous_failure_reason": PREVIOUS_FAILURE_REASON,
        "previous_helper_sha256": PREVIOUS_HELPER_SHA256,
        "previous_helper_backup": str(PREVIOUS_HELPER_BACKUP),
        "previous_marker_path": str(PREVIOUS_VOLUME_MARKER),
        "previous_marker_sha256": previous["marker_sha256"],
        "previous_evidence_path": str(PREVIOUS_VOLUME_EVIDENCE),
        "previous_evidence_entry_count": 0,
        "tar_member_write_count": 0,
        "pristine_volume_roots_verified": True,
        "volume_names": sorted(spec["name"] for spec in VOLUMES.values()),
        "new_code_sha256": new_code_sha256,
        "actor": PROJECT_OWNER_NAME,
        "actor_basis": "configured SSH principal; not independently attested by helper",
        "administrator_euid": os.geteuid(),
        "transition_utc": utc_now(),
    }


def verify_attempt_transition():
    record_bytes = read_root_file(TRANSITION_PATH, 0o0600)
    try:
        record = json.loads(record_bytes)
    except (json.JSONDecodeError, UnicodeDecodeError):
        fail("new attempt transition record is malformed")
    previous = inspect_previous_attempt()
    validate_attempt_transition_record(record, previous, installed_restore_code_sha256())


def prepare_attempt_02():
    """Create one fixed transition record without modifying volumes or old evidence."""
    guard_fds = safe_project()
    lock_fd = None
    try:
        lock_fd = lock()
        if os.path.lexists(TRANSITION_PATH):
            fail("attempt-02 transition already exists; no reset or replay is available")
        refuse_existing_markers("volumes")
        refuse_existing_markers("config")
        if os.path.lexists(VOLUME_EVIDENCE) or os.path.lexists(CONFIG_EVIDENCE) or os.path.lexists(CONFIG_PAYLOAD):
            fail("attempt-02 evidence destination already exists")
        before = inspect_previous_attempt()
        verify_volume_set(True)
        after = inspect_previous_attempt()
        if before != after:
            fail("previous attempt evidence changed during transition preflight")
        code_sha256 = installed_restore_code_sha256()
        record = create_attempt_transition_record(after, code_sha256)
        validate_attempt_transition_record(record, after, code_sha256)
        write_new(TRANSITION_PATH, json_bytes(record), 0o0600, 0, 0)
        verify_attempt_transition()
        return record
    finally:
        if lock_fd is not None:
            os.close(lock_fd)
        close_guard_fds(guard_fds)


def preflight(kind):
    """Check a restore operation without consuming stdin or changing the filesystem."""
    if kind not in ("volumes", "config"):
        fail("unknown restore kind")
    guard_fds = safe_project()
    volume_guard_fds = []
    try:
        verify_restore_lock_available()
        refuse_existing_markers(kind)
        verify_attempt_transition()
        verify_protected_directory_if_present(EVIDENCE)
        if kind == "volumes":
            mountpoints = verify_volume_set(True)
            roots_fds, volume_guard_fds = pin_volume_roots(mountpoints, require_pristine=True)
            stream_limit = volume_stream_byte_limit(roots_fds)
            if verify_volume_set(True) != mountpoints:
                fail("target volume identity changed during preflight")
            verify_pinned_volume_roots(mountpoints, roots_fds, True)
            if os.path.lexists(VOLUME_EVIDENCE):
                fail("protected volume evidence destination already exists")
            summary = {
                "state": "READY_FOR_RESTORE",
                "kind": kind,
                "target_sha": TARGET_SHA,
                "volume_count": len(VOLUMES),
                "maximum_stream_bytes": stream_limit,
            }
        else:
            verify_volume_set(False)
            if os.path.lexists(CONFIG_EVIDENCE) or os.path.lexists(CONFIG_PAYLOAD):
                fail("protected config archive destination already exists")
            summary = {
                "state": "READY_FOR_RESTORE",
                "kind": kind,
                "target_sha": TARGET_SHA,
                "config_member_count": len(CONFIG_FILES),
                "maximum_stream_bytes": config_stream_byte_limit(),
            }
        return summary
    finally:
        close_guard_fds(volume_guard_fds)
        close_guard_fds(guard_fds)


def ensure_protected_dir(path):
    if os.path.lexists(path):
        st = os.lstat(path)
        if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode):
            fail("protected destination is not a real directory")
        if (st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)) != (0, 0, 0o0700):
            fail("protected directory owner or mode changed")
    else:
        os.mkdir(path, 0o0700)
        os.chown(path, 0, 0)
        os.chmod(path, 0o0700)


def run_text(args):
    if not args or args[0] != str(DOCKER_PATH):
        fail("only the fixed Docker executable is permitted")
    if os.name != "posix":
        fail("fixed descriptor-based Docker execution requires POSIX")
    guard_fds = []
    try:
        docker_fd = open_runtime_dependency_guards(
            guard_fds, checked_directory_expectations(), check_python=False
        )
        env = {"PATH": "/usr/bin", "DOCKER_HOST": DOCKER_HOST}
        result = run_pinned_executable(
            docker_fd,
            args,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            check=False,
        )
    finally:
        close_guard_fds(guard_fds)
    if result.returncode != 0:
        fail("Docker metadata query on the fixed local socket failed")
    return result.stdout.strip()


def volume_mountpoint(spec):
    output = run_text([
        str(DOCKER_PATH), "--host", DOCKER_HOST, "volume", "inspect", "--format",
        "{{json .Labels}}|{{.Mountpoint}}", spec["name"]
    ])
    if "|" not in output:
        fail("volume metadata is incomplete")
    raw_labels, mountpoint = output.split("|", 1)
    try:
        labels = json.loads(raw_labels)
    except Exception:
        fail("volume labels are unreadable")
    expected = {
        "com.dusema.owner": "dusema-restore-fab5f3fb",
        "com.dusema.project": "dusema-restore-fab5f3fb",
        "com.dusema.restore.owner-path": str(PROJECT),
        "com.dusema.restore.source-sha": SOURCE_SHA,
        "com.dusema.restore.target-sha": TARGET_SHA,
        "com.dusema.restore.state": "empty-destination",
        "com.dusema.volume": spec["logical"],
    }
    if any(labels.get(key) != value for key, value in expected.items()):
        fail("target volume owner, logical name, or SHA labels changed")
    if mountpoint != os.path.join(VOLUME_ROOT, spec["name"], "_data"):
        fail("target volume mountpoint differs from its fixed destination")
    st = os.lstat(mountpoint)
    if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode):
        fail("target volume mountpoint is not a real directory")
    if run_text([str(DOCKER_PATH), "--host", DOCKER_HOST, "ps", "-a", "-q", "--filter", "volume=" + spec["name"]]):
        fail("target volume has a container consumer")
    return mountpoint


def verify_volume_set(expect_empty):
    roots = {}
    for archive_root, spec in VOLUMES.items():
        roots[archive_root] = volume_mountpoint(spec)
    roots_fds, guard_fds = pin_volume_roots(roots, require_pristine=expect_empty)
    try:
        verify_pinned_volume_roots(roots, roots_fds, expect_empty)
    finally:
        close_guard_fds(guard_fds)
    return roots


def pin_volume_roots(mountpoints, *, require_pristine=False):
    # Keep the root-owned path chain and each _data directory open through all
    # writes. This prevents pathname replacement from redirecting our writes,
    # but does not prevent a concurrent container from using the same inode.
    held_fds = []
    try:
        volumes_fd = open_checked_directory_chain(
            VOLUME_ROOT, checked_directory_expectations(), held_fds
        )
        roots_fds = {}
        flags = os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0)
        for archive_root, spec in VOLUMES.items():
            volume_fd = os.open(spec["name"], flags, dir_fd=volumes_fd)
            held_fds.append(volume_fd)
            verify_directory_fd_owner_and_writability(
                volume_fd, 0, 0, "Docker volume parent identity or permissions changed"
            )
            data_fd = os.open("_data", flags, dir_fd=volume_fd)
            held_fds.append(data_fd)
            if require_pristine:
                verify_directory_fd_owner_and_writability(
                    data_fd, 0, 0, "empty Docker volume root owner or permissions changed"
                )
            path_st = os.stat(mountpoints[archive_root], follow_symlinks=False)
            fd_st = os.fstat(data_fd)
            if not stat.S_ISDIR(fd_st.st_mode) or not stat.S_ISDIR(path_st.st_mode) or (
                fd_st.st_dev, fd_st.st_ino
            ) != (path_st.st_dev, path_st.st_ino):
                fail("pinned Docker volume root differs from its fixed mountpoint")
            roots_fds[archive_root] = data_fd
        return roots_fds, held_fds
    except Exception:
        close_guard_fds(held_fds)
        raise


def verify_pinned_volume_roots(mountpoints, roots_fds, expect_empty):
    for archive_root, root_fd in roots_fds.items():
        path_st = os.stat(mountpoints[archive_root], follow_symlinks=False)
        fd_st = os.fstat(root_fd)
        if not stat.S_ISDIR(path_st.st_mode) or not stat.S_ISDIR(fd_st.st_mode) or (
            fd_st.st_dev, fd_st.st_ino
        ) != (path_st.st_dev, path_st.st_ino):
            fail("Docker volume mountpoint changed after its root was pinned")
        if expect_empty:
            verify_directory_fd_owner_and_writability(
                root_fd, 0, 0, "empty Docker volume root owner or permissions changed"
            )
            scan_fd = os.dup(root_fd)
            with os.scandir(scan_fd) as entries:
                if next(entries, None) is not None:
                    fail("target volume is not empty")


def safe_path(raw):
    if not isinstance(raw, str) or not raw or "\x00" in raw or "\\" in raw or raw.startswith("/"):
        fail("absolute or malformed archive path is rejected")
    value = raw[:-1] if raw.endswith("/") else raw
    parts = value.split("/")
    if not value or any(part in ("", ".", "..") for part in parts) or ":" in parts[0]:
        fail("traversal or ambiguous archive path is rejected")
    return value, parts


def classify_volume_name(raw):
    normalized, _ = safe_path(raw)
    if normalized == MANIFEST_NAME:
        return ("manifest", None, MANIFEST_NAME)
    for root in VOLUMES:
        if normalized == root:
            return ("volume", root, "")
        if normalized.startswith(root + "/"):
            relative = normalized[len(root) + 1:]
            if not relative:
                fail("empty volume-relative path is rejected")
            return ("volume", root, relative)
    fail("archive path is outside the nine fixed volume roots")


def config_name(raw):
    normalized, _ = safe_path(raw)
    if normalized not in CONFIG_FILES:
        fail("config path is outside the five-file allowlist")
    return normalized


def link_target(root, rel, kind, raw_target):
    if not raw_target or "\x00" in raw_target or "\\" in raw_target or raw_target.startswith("/"):
        fail("absolute or malformed link target is rejected")
    if kind == "symlink":
        normalized = posixpath.normpath(posixpath.join(posixpath.dirname(rel), raw_target))
        if normalized in ("", ".", "..") or normalized.startswith("../"):
            fail("symlink target escapes its assigned volume")
        return normalized
    target, _ = safe_path(raw_target)
    prefix = root + "/"
    if not target.startswith(prefix):
        fail("hardlink target is outside its assigned volume")
    relative = target[len(prefix):]
    if not relative:
        fail("hardlink cannot target a volume root")
    return relative


def reject_unpreserved_pax(ti):
    # The fixed restore contract does not require PAX. These fields can
    # override effective paths, sizes, ownership, permissions, and link names
    # used below, so reject every effective PAX extension instead of keeping a
    # partial denylist of extension namespaces.
    if ti.pax_headers:
        fail("archive contains unsupported PAX extension metadata")


def reject_global_pax(tf):
    # TarFile.pax_headers is the persistent global-header state. Inspect it
    # independently of TarInfo.pax_headers, which describes member extensions.
    headers = getattr(tf, "pax_headers", None)
    if not isinstance(headers, dict) or headers:
        fail("archive contains unsupported global PAX extension metadata")


def ensure_supported_member_type(ti, kind):
    if ti.isdir() or ti.isreg():
        return
    if kind == "volumes" and (ti.issym() or ti.islnk()):
        return
    fail("special archive member type is rejected")


def mark_seen(seen, normalized, message="duplicate archive member"):
    if normalized in seen:
        fail(message)
    seen.add(normalized)


def make_dir(root_fd, parts, created, root_key):
    if not parts:
        return
    fd = os.dup(root_fd)
    try:
        for index, component in enumerate(parts, 1):
            rel = "/".join(parts[:index])
            try:
                os.mkdir(component, 0o0700, dir_fd=fd)
                created.add((root_key, rel))
            except FileExistsError:
                pass
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0), dir_fd=fd)
            os.close(fd)
            fd = child
    finally:
        os.close(fd)


def open_parent(root_fd, parts, created=None, root_key=None):
    if not parts:
        fail("member path has no leaf")
    if created is not None:
        make_dir(root_fd, parts[:-1], created, root_key)
    fd = os.dup(root_fd)
    try:
        for component in parts[:-1]:
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0), dir_fd=fd)
            os.close(fd)
            fd = child
        return fd, parts[-1]
    except Exception:
        os.close(fd)
        raise


def stream_file(tf, ti, fd, digest=None):
    source = tf.extractfile(ti)
    if source is None:
        fail("regular archive member has no data stream")
    remaining = ti.size
    try:
        while remaining:
            chunk = source.read(min(1024 * 1024, remaining))
            if not chunk:
                fail("archive member ended before declared size")
            view = memoryview(chunk)
            while view:
                written = os.write(fd, view)
                view = view[written:]
            if digest is not None:
                digest.update(chunk)
            remaining -= len(chunk)
        if source.read(1):
            fail("archive member exceeds declared size")
    finally:
        source.close()


def write_regular(tf, ti, root_fd, parts, created, root_key, digest=None):
    parent_fd, leaf = open_parent(root_fd, parts, created, root_key)
    fd = None
    try:
        fd = os.open(
            leaf,
            os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0),
            0o0600,
            dir_fd=parent_fd,
        )
        stream_file(tf, ti, fd, digest)
        os.fchown(fd, ti.uid, ti.gid)
        os.fchmod(fd, ti.mode & 0o7777)
        os.fsync(fd)
    finally:
        if fd is not None:
            os.close(fd)
        os.close(parent_fd)


def write_protected_regular(tf, ti, root_fd, parts, digest=None):
    make_dir(root_fd, parts[:-1], set(), "protected")
    parent_fd, leaf = open_parent(root_fd, parts)
    fd = None
    try:
        fd = os.open(
            leaf,
            os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0),
            0o0600,
            dir_fd=parent_fd,
        )
        stream_file(tf, ti, fd, digest)
        os.fchown(fd, ti.uid, ti.gid)
        os.fchmod(fd, ti.mode & 0o7777)
        os.fsync(fd)
    finally:
        if fd is not None:
            os.close(fd)
        os.close(parent_fd)


def add_row(inventory, archive_name, kind, uid, gid, mode, size, root=None, rel=None, link=None, resolved=None, sha256=None):
    inventory.append({
        "archive_name": archive_name,
        "kind": kind,
        "uid": uid,
        "gid": gid,
        "mode": mode & 0o7777,
        "size": size,
        "root": root,
        "rel": rel,
        "link": link,
        "resolved_link": resolved,
        "sha256": sha256,
    })


def apply_directory_metadata(root_fd, rows):
    for rel, uid, gid, mode in sorted(rows, key=lambda item: item[0].count("/"), reverse=True):
        parts = [] if rel == "" else rel.split("/")
        fd = os.dup(root_fd)
        try:
            for part in parts:
                child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0), dir_fd=fd)
                os.close(fd)
                fd = child
            os.fchown(fd, uid, gid)
            os.fchmod(fd, mode & 0o7777)
            os.fsync(fd)
        finally:
            os.close(fd)


def create_links(root_fd, deferred, all_types, created):
    for root, rel, resolved, kind, uid, gid, mode, raw_link in deferred:
        target_type = all_types.get((root, resolved))
        if kind == "hardlink" and target_type != "regular":
            fail("hardlink target is not a regular member in the same volume")
        if kind == "symlink" and target_type not in ("regular", "directory"):
            fail("symlink target is not a regular member or directory in the same volume")
        if any(other_root == root and other_rel.startswith(rel + "/") for other_root, other_rel in all_types):
            fail("link path is also an archive parent")
        dest_parts = rel.split("/")
        parent_fd, leaf = open_parent(root_fd, dest_parts, created, root)
        try:
            if kind == "symlink":
                os.symlink(raw_link, leaf, dir_fd=parent_fd)
                os.chown(leaf, uid, gid, dir_fd=parent_fd, follow_symlinks=False)
            else:
                target_parts = resolved.split("/")
                target_parent, target_leaf = open_parent(root_fd, target_parts)
                try:
                    target_st = os.stat(target_leaf, dir_fd=target_parent, follow_symlinks=False)
                    if not stat.S_ISREG(target_st.st_mode):
                        fail("hardlink target is not a regular file")
                    os.link(target_leaf, leaf, src_dir_fd=target_parent, dst_dir_fd=parent_fd, follow_symlinks=False)
                finally:
                    os.close(target_parent)
        finally:
            os.close(parent_fd)


def expected_parents(rows):
    result = {""}
    for row in rows:
        rel = row.get("rel")
        if not rel:
            continue
        parts = rel.split("/")
        for index in range(1, len(parts) + 1):
            result.add("/".join(parts[:index]))
    return result


def scan_tree(root_path):
    st = os.lstat(root_path)
    if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode):
        fail("restore tree root is not a real directory")
    found = {""}
    stack = [(root_path, "")]
    while stack:
        path, parent = stack.pop()
        with os.scandir(path) as entries:
            for entry in entries:
                rel = entry.name if not parent else parent + "/" + entry.name
                if entry.name in (".", "..") or "\\" in entry.name or "/" in entry.name:
                    fail("unexpected filesystem entry name")
                found.add(rel)
                if entry.is_dir(follow_symlinks=False):
                    stack.append((os.path.join(path, entry.name), rel))
    return found


def scan_tree_fd(root_fd):
    """Enumerate a pinned tree without reopening its root through a pathname."""
    if not stat.S_ISDIR(os.fstat(root_fd).st_mode):
        fail("restore tree root descriptor is not a directory")
    found = {""}
    stack = [(os.dup(root_fd), "")]
    try:
        while stack:
            directory_fd, parent = stack.pop()
            try:
                scan_fd = os.dup(directory_fd)
                with os.scandir(scan_fd) as entries:
                    names = [entry.name for entry in entries]
                for name in names:
                    if name in (".", "..") or "\\" in name or "/" in name or "\x00" in name:
                        fail("unexpected filesystem entry name")
                    relative = name if not parent else parent + "/" + name
                    found.add(relative)
                    before = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
                    if stat.S_ISDIR(before.st_mode):
                        child_fd = os.open(
                            name,
                            os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0),
                            dir_fd=directory_fd,
                        )
                        after = os.fstat(child_fd)
                        if (before.st_dev, before.st_ino) != (after.st_dev, after.st_ino):
                            os.close(child_fd)
                            fail("restore tree changed during descriptor-based scan")
                        stack.append((child_fd, relative))
            finally:
                os.close(directory_fd)
        return found
    except Exception:
        for directory_fd, _relative in stack:
            try:
                os.close(directory_fd)
            except OSError:
                pass
        raise


def open_member(root_fd, rel):
    parts = [] if not rel else rel.split("/")
    fd = os.dup(root_fd)
    try:
        if not parts:
            return fd, None
        for component in parts[:-1]:
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0), dir_fd=fd)
            os.close(fd)
            fd = child
        name = parts[-1]
        st = os.stat(name, dir_fd=fd, follow_symlinks=False)
        return fd, (name, st)
    except Exception:
        os.close(fd)
        raise


def actual_kind(st):
    if stat.S_ISDIR(st.st_mode):
        return "directory"
    if stat.S_ISREG(st.st_mode):
        return "regular"
    if stat.S_ISLNK(st.st_mode):
        return "symlink"
    return "special"


def verify_member(root_fd, row):
    parent_fd, leaf_data = open_member(root_fd, row["rel"])
    try:
        if leaf_data is None:
            st = os.fstat(parent_fd)
            kind = "directory"
            link_value = None
        else:
            leaf, st = leaf_data
            kind = actual_kind(st)
            link_value = os.readlink(leaf, dir_fd=parent_fd) if kind == "symlink" else None
        expected_kind = "regular" if row["kind"] == "hardlink" else row["kind"]
        if kind != expected_kind:
            fail("restored member type differs from its metadata inventory")
        if (st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)) != (row["uid"], row["gid"], row["mode"]):
            fail("restored member owner or mode differs from its metadata inventory")
        if row["kind"] == "regular" and st.st_size != row["size"]:
            fail("restored file size differs from its metadata inventory")
        if row["kind"] == "symlink" and link_value != row["link"]:
            fail("restored symlink differs from its metadata inventory")
        if row["kind"] == "hardlink":
            target_fd, target_data = open_member(root_fd, row["resolved_link"])
            try:
                if target_data is None:
                    fail("hardlink target is missing")
                target_st = target_data[1]
                if not stat.S_ISREG(target_st.st_mode) or (st.st_dev, st.st_ino) != (target_st.st_dev, target_st.st_ino):
                    fail("hardlink escaped or differs from its in-volume target")
            finally:
                os.close(target_fd)
    finally:
        os.close(parent_fd)


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _stream_restore(kind):
    lock_fd = lock()
    marker = markers(kind)["in_progress"]
    marker_written = False
    roots_fds = {}
    volume_guard_fds = []
    evidence_fd = None
    try:
        refuse_existing_markers(kind)
        verify_attempt_transition()
        if kind == "volumes":
            mountpoints = verify_volume_set(True)
            roots_fds, volume_guard_fds = pin_volume_roots(
                mountpoints, require_pristine=True
            )
            stream_limit = volume_stream_byte_limit(roots_fds)
            pinned_preflight = verify_volume_set(True)
            if pinned_preflight != mountpoints:
                fail("target volume identity changed during pinned preflight")
            verify_pinned_volume_roots(mountpoints, roots_fds, True)
            if os.path.lexists(VOLUME_EVIDENCE):
                fail("protected volume evidence destination already exists")
        else:
            verify_volume_set(False)
            mountpoints = {}
            stream_limit = config_stream_byte_limit()
            if os.path.lexists(CONFIG_EVIDENCE) or os.path.lexists(CONFIG_PAYLOAD):
                fail("protected config archive destination already exists")
        # The digest header is framing, not archive data. Validate it while the
        # exclusive lock is held but before committing the one-shot marker or
        # creating evidence directories. A malformed transport header therefore
        # leaves no false restore attempt behind. Once accepted, the marker is
        # written before the TAR body is read, preserving the one-shot boundary.
        expected_stream_sha256 = read_stream_digest_header(sys.stdin.buffer)
        start = {
            "kind": kind,
            "state": "IN_PROGRESS",
            "source_sha": SOURCE_SHA,
            "target_sha": TARGET_SHA,
            "started_utc": utc_now(),
        }
        write_new(marker, json_bytes(start), 0o0600, 0, 0)
        marker_written = True
        ensure_protected_dir(EVIDENCE)
        if kind == "volumes":
            os.mkdir(VOLUME_EVIDENCE, 0o0700)
            os.chown(VOLUME_EVIDENCE, 0, 0)
            os.chmod(VOLUME_EVIDENCE, 0o0700)
            # The daemon has no attach/write transaction. Recheck consumers and
            # the already-pinned roots immediately before consuming the stream.
            prewrite_mountpoints = verify_volume_set(True)
            if prewrite_mountpoints != mountpoints:
                fail("target volume identity changed between preflight and stream setup")
            verify_pinned_volume_roots(mountpoints, roots_fds, True)
            evidence_fd = os.open(VOLUME_EVIDENCE, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0))
        else:
            ensure_protected_dir(CONFIG_EVIDENCE)
            os.mkdir(CONFIG_PAYLOAD, 0o0700)
            os.chown(CONFIG_PAYLOAD, 0, 0)
            os.chmod(CONFIG_PAYLOAD, 0o0700)
            roots_fds = {"config": os.open(CONFIG_PAYLOAD, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0))}
            evidence_fd = os.open(CONFIG_EVIDENCE, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0))
        inventory = []
        counts = {root: 0 for root in VOLUMES} if kind == "volumes" else {}
        seen = set()
        created_dirs = set()
        directories = {root: [] for root in roots_fds}
        deferred = []
        types = {}
        wal_segments = []
        manifest_hash = None
        stream_sha256 = None
        stream_reader = HashingReader(sys.stdin.buffer, max_bytes=stream_limit)
        guarded_tar_reader = TarHeaderGuard(stream_reader, kind)
        try:
            with tarfile.open(fileobj=guarded_tar_reader, mode="r|", bufsize=TAR_BLOCK_BYTES) as tf:
                for ti in tf:
                    reject_global_pax(tf)
                    reject_unpreserved_pax(ti)
                    ensure_supported_member_type(ti, kind)
                    ensure_member_fits_stream_limit(ti, stream_reader)
                    stream_reader.mark_member_end(ti.offset_data + ((ti.size + 511) // 512) * 512)
                    if ti.mode & 0o6000:
                        fail("setuid/setgid archive modes are rejected")
                    content_hash = None
                    if kind == "volumes":
                        category, root, rel = classify_volume_name(ti.name)
                        if category == "manifest":
                            mark_seen(seen, MANIFEST_NAME, "duplicate backup manifest member")
                            if not ti.isreg() or (ti.size, ti.uid, ti.gid, ti.mode & 0o7777) != MANIFEST_META:
                                fail("backup manifest metadata differs from the authorized listing")
                            digest = hashlib.sha256()
                            write_regular(tf, ti, evidence_fd, [MANIFEST_NAME], set(), "evidence", digest)
                            manifest_hash = digest.hexdigest()
                            add_row(inventory, MANIFEST_NAME, "regular", ti.uid, ti.gid, ti.mode, ti.size, sha256=digest.hexdigest())
                            continue
                        counts[root] += 1
                        normalized = root if rel == "" else root + "/" + rel
                        key = (root, rel)
                    else:
                        normalized = config_name(ti.name)
                        root = "config"
                        rel = normalized
                        key = (root, rel)
                    mark_seen(seen, normalized)
                    if kind == "volumes":
                        spec = VOLUMES[root]
                        if rel == "" and (
                            not ti.isdir()
                            or (ti.uid, ti.gid, ti.mode & 0o7777)
                            != (spec["root_uid"], spec["root_gid"], spec["root_mode"])
                        ):
                            fail("volume root metadata differs from the authorized listing")
                        if root == "dusema-dev-clean-demo-postgres-data/_data" and rel == "pgdata":
                            if not ti.isdir() or (ti.uid, ti.gid, ti.mode & 0o7777) != PGDATA_META:
                                fail("PGDATA owner or mode differs from the authorized listing")
                        if root == "dusema-dev-clean-demo-postgres-data/_data" and rel.startswith("pgdata/pg_wal/"):
                            leaf = rel.rsplit("/", 1)[-1]
                            if "/" not in rel[len("pgdata/pg_wal/"):] and ti.isreg() and WAL_NAME.fullmatch(leaf):
                                wal_segments.append((ti.size, rel))
                    else:
                        expected = CONFIG_FILES[normalized]
                        if not ti.isreg() or (ti.size, ti.uid, ti.gid, ti.mode & 0o7777) != expected:
                            fail("config member metadata differs from the authorized listing")
                    if ti.isdir():
                        if ti.size != 0:
                            fail("directory member unexpectedly contains data")
                        member_kind = "directory"
                        if kind == "volumes":
                            parts = [] if rel == "" else rel.split("/")
                            if parts:
                                make_dir(roots_fds[root], parts, created_dirs, root)
                            created_dirs.add((root, rel))
                            directories[root].append((rel, ti.uid, ti.gid, ti.mode))
                        else:
                            fail("directory is outside the exact five-file config allowlist")
                    elif ti.isreg():
                        member_kind = "regular"
                        digest = hashlib.sha256()
                        if kind == "volumes":
                            write_regular(tf, ti, roots_fds[root], rel.split("/"), created_dirs, root, digest)
                        else:
                            write_regular(tf, ti, roots_fds["config"], rel.split("/"), created_dirs, "config", digest)
                        content_hash = digest.hexdigest()
                        if normalized == "config-manifest.txt":
                            manifest_hash = content_hash
                    elif ti.issym() or ti.islnk():
                        if kind != "volumes":
                            fail("links are not allowed in protected config evidence")
                        member_kind = "symlink" if ti.issym() else "hardlink"
                        resolved = link_target(root, rel, member_kind, ti.linkname)
                        deferred.append((root, rel, resolved, member_kind, ti.uid, ti.gid, ti.mode, ti.linkname))
                    else:
                        fail("special archive member type is rejected")
                    types[key] = member_kind
                    add_row(
                        inventory, normalized, member_kind, ti.uid, ti.gid, ti.mode, ti.size,
                        root, rel,
                        ti.linkname if member_kind in ("symlink", "hardlink") else None,
                        resolved if member_kind in ("symlink", "hardlink") else None,
                        content_hash,
                    )
            stream_sha256 = stream_reader.drain()
            if (
                not stream_reader.eof
                or stream_reader.tail_bytes < 1024
                or not stream_reader.tail_is_zero
                or stream_sha256 != expected_stream_sha256
            ):
                fail("TAR end padding or complete decrypted stream SHA-256 validation failed")
            if kind == "volumes":
                # Detect a consumer that remained attached during the stream; the
                # host must still provide exclusive Docker access for this window.
                # A Docker API attach can race between checks: only an enforced
                # host maintenance window closes that operational gap.
                postwrite_mountpoints = verify_volume_set(False)
                if postwrite_mountpoints != mountpoints:
                    fail("target volume identity or consumer state changed during restore stream")
                verify_pinned_volume_roots(mountpoints, roots_fds, False)
            if kind == "volumes":
                if len(inventory) != TOTAL_VOLUME_MEMBERS or sum(counts.values()) != TOTAL_VOLUME_ROOT_MEMBERS:
                    fail("volume archive total differs from the authorized listing")
                for root, spec in VOLUMES.items():
                    if counts[root] != spec["count"] or types.get((root, "")) != "directory":
                        fail("volume root count or root directory differs from the allowlist")
                explicit_dirs = {key for key, kind_value in types.items() if kind_value == "directory"}
                if created_dirs - explicit_dirs:
                    fail("volume archive omitted a parent directory member")
                pg_root = "dusema-dev-clean-demo-postgres-data/_data"
                for required, required_kind in {
                    "pgdata": "directory",
                    "pgdata/PG_VERSION": "regular",
                    "pgdata/global/pg_control": "regular",
                    "pgdata/base": "directory",
                    "pgdata/pg_wal": "directory",
                }.items():
                    if types.get((pg_root, required)) != required_kind:
                        fail("required PostgreSQL data path is missing or has the wrong type")
                if len(wal_segments) != 2 or any(size != WAL_SIZE for size, _ in wal_segments):
                    fail("WAL segment count or size differs from the authorized listing")
                for root, rel, target, link_kind, uid, gid, mode, raw_link in deferred:
                    target_kind = types.get((root, target))
                    if link_kind == "hardlink":
                        if target_kind != "regular":
                            fail("hardlink target is not a regular member in the same volume")
                        target_row = next(row for row in inventory if row.get("root") == root and row.get("rel") == target)
                        if (uid, gid, mode & 0o7777) != (target_row["uid"], target_row["gid"], target_row["mode"]):
                            fail("hardlink metadata differs from its target")
                        hardlink_row = next(row for row in inventory if row.get("root") == root and row.get("rel") == rel)
                        hardlink_row["sha256"] = target_row.get("sha256")
                        if not hardlink_row["sha256"]:
                            fail("hardlink target content hash is unavailable")
                    elif target_kind not in ("regular", "directory"):
                        fail("symlink target is not an archived file or directory in the same volume")
                    if any(other_root == root and other_rel.startswith(rel + "/") for other_root, other_rel in types):
                        fail("a link is also used as an archive parent")
                    create_links(
                        roots_fds[root],
                        [(root, rel, target, link_kind, uid, gid, mode, raw_link)],
                        types,
                        created_dirs,
                    )
                for root, root_fd in roots_fds.items():
                    apply_directory_metadata(root_fd, directories[root])
                if manifest_hash is None or sum(1 for row in inventory if row["archive_name"] == MANIFEST_NAME) != 1:
                    fail("backup manifest was not stored outside Docker volumes")
            else:
                if len(inventory) != len(CONFIG_FILES) or set(seen) != set(CONFIG_FILES):
                    fail("config archive member set differs from the exact allowlist")
                if manifest_hash is None:
                    fail("config manifest was not stored in protected evidence")
            inventory_path = (
                VOLUME_EVIDENCE / "metadata-inventory.json"
                if kind == "volumes"
                else CONFIG_EVIDENCE / "metadata-inventory.json"
            )
            inventory_data = json_bytes(inventory)
            write_new(inventory_path, inventory_data, 0o0600, 0, 0)
            marker_value = {
                "kind": kind,
                "state": "AWAITING_OWNER_GPG_CONFIRMATION",
                "source_sha": SOURCE_SHA,
                "target_sha": TARGET_SHA,
                "finished_stream_utc": utc_now(),
                "member_count": len(inventory),
                "inventory_sha256": hashlib.sha256(inventory_data).hexdigest(),
                "manifest_sha256": manifest_hash,
                "stream_sha256": stream_sha256,
                "stream_bytes": stream_reader.byte_count,
                "max_stream_bytes": stream_limit,
                "counts_by_root": counts if kind == "volumes" else {"config": len(inventory)},
            }
            if kind == "volumes":
                # Final consumer and path-identity check immediately before the
                # success-state transition. This detects persistent races but is
                # not an atomic lock against privileged Docker API clients.
                final_mountpoints = verify_volume_set(False)
                if final_mountpoints != mountpoints:
                    fail("target volume identity or consumer state changed before readiness")
                verify_pinned_volume_roots(mountpoints, roots_fds, False)
            atomic_json(marker, marker_value)
            os.replace(marker, markers(kind)["awaiting"])
            print("TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started.")
        finally:
            if kind == "volumes":
                close_guard_fds(volume_guard_fds)
                volume_guard_fds = []
                roots_fds = {}
            else:
                for fd in roots_fds.values():
                    os.close(fd)
                roots_fds = {}
            os.close(evidence_fd)
            evidence_fd = None
    except Exception:
        # Setup can fail after the one-shot marker is written but before the
        # archive-processing try block starts. Preserve that as incomplete so
        # operators never mistake setup failure for an active restore.
        if marker_written:
            try:
                atomic_json(marker, {
                    "kind": kind,
                    "state": "FAILED_INCOMPLETE",
                    "source_sha": SOURCE_SHA,
                    "target_sha": TARGET_SHA,
                    "failed_utc": utc_now(),
                })
            except Exception:
                pass
        raise
    finally:
        if volume_guard_fds:
            close_guard_fds(volume_guard_fds)
        elif roots_fds:
            for fd in roots_fds.values():
                try:
                    os.close(fd)
                except OSError:
                    pass
        if evidence_fd is not None:
            try:
                os.close(evidence_fd)
            except OSError:
                pass
        os.close(lock_fd)


def stream_restore(kind):
    guard_fds = safe_project()
    try:
        return _stream_restore(kind)
    finally:
        close_guard_fds(guard_fds)


def lstat_relative(root_fd, rel):
    parts = [] if not rel else rel.split("/")
    fd = os.dup(root_fd)
    try:
        if not parts:
            return fd, None, os.fstat(fd)
        for component in parts[:-1]:
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0), dir_fd=fd)
            os.close(fd)
            fd = child
        name = parts[-1]
        st = os.stat(name, dir_fd=fd, follow_symlinks=False)
        return fd, name, st
    except Exception:
        os.close(fd)
        raise


def verify_row(root_fd, row):
    parent_fd, leaf, st = lstat_relative(root_fd, row["rel"])
    try:
        actual = "directory" if leaf is None else (
            "directory" if stat.S_ISDIR(st.st_mode) else
            "regular" if stat.S_ISREG(st.st_mode) else
            "symlink" if stat.S_ISLNK(st.st_mode) else "special"
        )
        expected = "regular" if row["kind"] == "hardlink" else row["kind"]
        if actual != expected:
            fail("restored member type differs from inventory")
        if (st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)) != (row["uid"], row["gid"], row["mode"]):
            fail("restored member owner or mode differs from inventory")
        if row["kind"] == "regular" and st.st_size != row["size"]:
            fail("restored member size differs from inventory")
        if row["kind"] in ("regular", "hardlink"):
            expected_hash = row.get("sha256")
            if not expected_hash:
                fail("restored file content hash is absent from inventory")
            fd = os.open(leaf, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0), dir_fd=parent_fd)
            try:
                digest = hashlib.sha256()
                while True:
                    chunk = os.read(fd, 1024 * 1024)
                    if not chunk:
                        break
                    digest.update(chunk)
                if digest.hexdigest() != expected_hash:
                    fail("restored file content differs from the stream inventory")
            finally:
                os.close(fd)
        if row["kind"] == "symlink":
            if os.readlink(leaf, dir_fd=parent_fd) != row["link"]:
                fail("restored symlink differs from inventory")
            target = posixpath.normpath(posixpath.join(posixpath.dirname(row["rel"]), row["link"]))
            if target in ("", ".", "..") or target.startswith("../"):
                fail("restored symlink target escapes its volume")
        if row["kind"] == "hardlink":
            target_fd, target_leaf, target_st = lstat_relative(root_fd, row["resolved_link"])
            try:
                if target_leaf is None or not stat.S_ISREG(target_st.st_mode):
                    fail("restored hardlink target is not a regular file")
                if (st.st_dev, st.st_ino) != (target_st.st_dev, target_st.st_ino):
                    fail("restored hardlink target differs from its same-volume member")
            finally:
                os.close(target_fd)
    finally:
        os.close(parent_fd)


def read_json(path):
    with open(path, "rb") as stream:
        return json.load(stream)


def verify_volume_final(kind, marker, inventory):
    roots = {}
    for root, spec in VOLUMES.items():
        roots[root] = volume_mountpoint(spec)
    roots_fds, guard_fds = pin_volume_roots(roots)
    try:
        verify_pinned_volume_roots(roots, roots_fds, False)
        rows_by_root = {root: [] for root in VOLUMES}
        for row in inventory:
            if row.get("root") in rows_by_root:
                rows_by_root[row["root"]].append(row)
        counts = {}
        for root, spec in VOLUMES.items():
            rows = rows_by_root[root]
            if len(rows) != spec["count"]:
                fail("volume metadata inventory count changed")
            expected = {row["rel"] for row in rows}
            for row in rows:
                if row["rel"]:
                    pieces = row["rel"].split("/")
                    for index in range(1, len(pieces)):
                        expected.add("/".join(pieces[:index]))
            expected.add("")
            root_fd = roots_fds[root]
            if scan_tree_fd(root_fd) != expected:
                fail("restored volume path set differs from the validated inventory")
            for row in rows:
                verify_row(root_fd, row)
            counts[spec["logical"]] = len(rows)
        manifest = next((row for row in inventory if row["archive_name"] == MANIFEST_NAME), None)
        if manifest is None:
            fail("backup manifest inventory record is absent")
        path = VOLUME_EVIDENCE / MANIFEST_NAME
        st = os.lstat(path)
        if not stat.S_ISREG(st.st_mode) or (st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode), st.st_size) != MANIFEST_META:
            fail("protected backup manifest metadata changed")
        if sha256_file(path) != marker.get("manifest_sha256"):
            fail("protected backup manifest hash changed")
        final_roots = verify_volume_set(False)
        if final_roots != roots:
            fail("target volume identity or consumer state changed during final verification")
        verify_pinned_volume_roots(roots, roots_fds, False)
        return counts
    finally:
        close_guard_fds(guard_fds)


def verify_config_final(inventory, marker):
    root = CONFIG_PAYLOAD
    st = os.lstat(root)
    if not stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode) or (
        st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode)
    ) != (0, 0, 0o0700):
        fail("protected config archive directory owner or mode changed")
    if len(inventory) != len(CONFIG_FILES) or {row["archive_name"] for row in inventory} != set(CONFIG_FILES):
        fail("config inventory differs from exact allowlist")
    expected = expected_parents(inventory)
    if scan_tree(root) != expected:
        fail("protected config archive path set differs from inventory")
    root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0))
    try:
        for row in inventory:
            verify_row(root_fd, row)
    finally:
        os.close(root_fd)
    if sha256_file(root / "config-manifest.txt") != marker.get("manifest_sha256"):
        fail("protected config manifest hash changed")
    return {"config": len(inventory)}


def _finalize(kind, confirmed):
    if not confirmed:
        fail("explicit owner GPG_OK confirmation is required")
    lock_fd = lock()
    try:
        verify_attempt_transition()
        paths = markers(kind)
        if os.path.lexists(paths["complete"]):
            fail("restore is already complete")
        if os.path.lexists(paths["in_progress"]):
            fail("in-progress marker remains; finalization is forbidden")
        if not os.path.isfile(paths["awaiting"]):
            fail("awaiting-owner-confirmation marker is missing")
        marker = read_json(paths["awaiting"])
        if (
            marker.get("kind") != kind
            or marker.get("state") != "AWAITING_OWNER_GPG_CONFIRMATION"
            or marker.get("source_sha") != SOURCE_SHA
            or marker.get("target_sha") != TARGET_SHA
        ):
            fail("awaiting marker identity differs from the fixed source/target")
        inventory_path = (
            VOLUME_EVIDENCE / "metadata-inventory.json"
            if kind == "volumes"
            else CONFIG_EVIDENCE / "metadata-inventory.json"
        )
        inventory_bytes = inventory_path.read_bytes()
        if hashlib.sha256(inventory_bytes).hexdigest() != marker.get("inventory_sha256"):
            fail("metadata inventory hash changed")
        inventory = json.loads(inventory_bytes)
        if kind == "volumes":
            expected_counts = {root: spec["count"] for root, spec in VOLUMES.items()}
            if marker.get("member_count") != TOTAL_VOLUME_MEMBERS:
                fail("volume marker member count differs from the authorized archive")
            if marker.get("counts_by_root") != expected_counts:
                fail("volume marker per-root counts differ from the authorized archive")
            if len(inventory) != TOTAL_VOLUME_MEMBERS:
                fail("volume metadata inventory count differs from the authorized archive")
            if sum(1 for row in inventory if row.get("archive_name") == MANIFEST_NAME) != 1:
                fail("volume metadata inventory must contain exactly one protected manifest")
        else:
            if marker.get("member_count") != len(CONFIG_FILES):
                fail("config marker member count differs from the exact allowlist")
            if marker.get("counts_by_root") != {"config": len(CONFIG_FILES)}:
                fail("config marker count differs from the exact allowlist")
            if len(inventory) != len(CONFIG_FILES):
                fail("config metadata inventory count differs from the exact allowlist")
        counts = verify_volume_final(kind, marker, inventory) if kind == "volumes" else verify_config_final(inventory, marker)
        complete = dict(marker)
        complete.update({
            "state": "COMPLETE",
            "owner_confirmed_gpg_ok": True,
            "finalized_utc": utc_now(),
            "verified_counts": counts,
        })
        atomic_json(paths["complete"], complete)
        os.unlink(paths["awaiting"])
        print("Owner-confirmed restore finalization passed; complete marker written. No services started.")
    finally:
        os.close(lock_fd)


def finalize(kind, confirmed):
    guard_fds = safe_project()
    try:
        return _finalize(kind, confirmed)
    finally:
        close_guard_fds(guard_fds)


def main():
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("kind", choices=("volumes", "config"))
    parser.add_argument("action", choices=("preflight", "stream", "finalize", "prepare-attempt-02"))
    parser.add_argument("--confirm-gpg-ok", action="store_true")
    args = parser.parse_args()
    try:
        if args.action == "prepare-attempt-02":
            if args.kind != "volumes" or args.confirm_gpg_ok:
                fail("attempt-02 preparation accepts only the fixed volumes action")
            result = prepare_attempt_02()
            print("ATTEMPT_TRANSITION_READY " + json.dumps(result, sort_keys=True, separators=(",", ":")))
        elif args.action == "preflight":
            if args.confirm_gpg_ok:
                fail("GPG confirmation flag is valid only for finalization")
            result = preflight(args.kind)
            print("READY_FOR_RESTORE " + json.dumps(result, sort_keys=True, separators=(",", ":")))
        elif args.action == "stream":
            if args.confirm_gpg_ok:
                fail("GPG confirmation flag is valid only for finalization")
            stream_restore(args.kind)
        else:
            finalize(args.kind, args.confirm_gpg_ok)
    except Exception as exc:
        text = str(exc) if isinstance(exc, RestoreError) else "unexpected validation or filesystem failure"
        sys.stderr.write("Restore refused or incomplete: " + text + ". No automatic retry; do not start services.\n")
        return 1
    return 0


if __name__ == "__main__":
    try:
        verify_python_startup()
        verify_launch_environment()
    except Exception:
        sys.stderr.write("Restore refused: an approved isolated root launcher is required.\n")
        sys.exit(1)
    sys.exit(main())
