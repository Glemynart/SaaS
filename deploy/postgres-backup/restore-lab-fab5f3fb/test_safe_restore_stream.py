#!/usr/bin/env python3
"""Adversarial synthetic TAR tests for the fixed-path restore helper."""

import io
import hashlib
import json
import os
import stat
import sys
import subprocess
import tarfile
import tempfile
import types
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest import mock

if os.name == "nt":
    # The restore entrypoint imports fcntl for its Linux-only lock. These unit
    # tests do not call that lock except where it is patched below.
    sys.modules.setdefault("fcntl", types.ModuleType("fcntl"))

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import safe_restore_stream as restore  # noqa: E402


ROOT = "dusema-dev-clean-demo-uploads/_data"
SAFE_MEMBER = ROOT + "/sample.bin"


def octal_field(value, width):
    encoded = (f"{value:0{width - 1}o}".encode("ascii") + b"\0")
    if len(encoded) > width:
        raise ValueError("tar octal field does not fit")
    return encoded.ljust(width, b"\0")


def tar_header(name, size, *, mode=0o640, uid=1000, gid=1000, kind=b"0", linkname=""):
    name_bytes = name.encode("utf-8")
    link_bytes = linkname.encode("utf-8")
    if len(name_bytes) > 100 or len(link_bytes) > 100:
        raise ValueError("synthetic header name exceeds fixed tar field")
    header = bytearray(512)
    header[0:len(name_bytes)] = name_bytes
    header[100:108] = octal_field(mode, 8)
    header[108:116] = octal_field(uid, 8)
    header[116:124] = octal_field(gid, 8)
    header[124:136] = octal_field(size, 12)
    header[136:148] = octal_field(0, 12)
    header[148:156] = b" " * 8
    header[156:157] = kind
    header[157:157 + len(link_bytes)] = link_bytes
    header[257:263] = b"ustar\0"
    header[263:265] = b"00"
    checksum = sum(header)
    header[148:156] = f"{checksum:06o}\0 ".encode("ascii")
    return bytes(header)


def with_recomputed_tar_checksum(header):
    updated = bytearray(header)
    updated[148:156] = b" " * 8
    checksum = sum(updated)
    updated[148:156] = f"{checksum:06o}\0 ".encode("ascii")
    return bytes(updated)


def pax_record(key, value):
    body = f"{key}={value}\n".encode("utf-8")
    length = len(body) + 2
    while True:
        record = f"{length} ".encode("ascii") + body
        if len(record) == length:
            return record
        length = len(record)


def padded(data):
    remainder = len(data) % 512
    return data if remainder == 0 else data + b"\0" * (512 - remainder)


def synthetic_tar(
    *,
    name=SAFE_MEMBER,
    payload=b"synthetic",
    local_pax=None,
    global_pax=None,
    kind=b"0",
    linkname="",
    header_size=None,
    truncate_body=False,
    terminate=True,
    extra_members=(),
):
    blocks = []
    for marker, headers in ((b"g", global_pax), (b"x", local_pax)):
        if headers:
            extension = b"".join(pax_record(key, value) for key, value in headers.items())
            blocks.append(tar_header("PaxHeaders/extension", len(extension), kind=marker))
            blocks.append(padded(extension))

    declared_size = len(payload) if header_size is None else header_size
    blocks.append(tar_header(name, declared_size, kind=kind, linkname=linkname))
    if kind in (b"0", b"\0"):
        blocks.append(payload if truncate_body else padded(payload))
    for member_name, member_payload in extra_members:
        blocks.append(tar_header(member_name, len(member_payload)))
        blocks.append(padded(member_payload))
    if terminate:
        blocks.append(b"\0" * 1024)
    return b"".join(blocks)


def read_members(archive_bytes):
    archive = tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r|")
    members = []
    try:
        for member in archive:
            members.append(member)
        return members
    finally:
        archive.close()


def tar_from_entries(entries):
    """Build a USTAR stream from synthetic (name, data, metadata, kind) rows."""
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for name, data, uid, gid, mode, kind in entries:
            member = tarfile.TarInfo(name)
            member.uid = uid
            member.gid = gid
            member.mode = mode
            member.mtime = 0
            if kind == "directory":
                member.type = tarfile.DIRTYPE
                member.size = 0
                archive.addfile(member)
            else:
                member.type = tarfile.REGTYPE
                member.size = len(data)
                archive.addfile(member, io.BytesIO(data))
    return output.getvalue()


class RestoreStreamHardeningTests(unittest.TestCase):
    def test_raw_tar_guard_rejects_extensions_before_consuming_body(self):
        huge_size = restore.TAR_MAX_OCTAL_SIZE
        for typeflag in restore.TAR_EXTENSION_TYPES:
            with self.subTest(typeflag=typeflag):
                header = tar_header("PaxHeaders/extension", huge_size, kind=typeflag)
                stream = io.BytesIO(header + b"x" * 1024)
                guard = restore.TarHeaderGuard(restore.HashingReader(stream), "volumes")
                with self.assertRaises(restore.RestoreError):
                    guard.read(restore.TAR_BLOCK_BYTES)
                self.assertEqual(stream.tell(), restore.TAR_BLOCK_BYTES)

    def test_raw_tar_guard_rejects_base256_size_without_body_read(self):
        header = bytearray(tar_header(SAFE_MEMBER, 0))
        header[124:136] = b"\x80" + bytes(11)
        stream = io.BytesIO(with_recomputed_tar_checksum(header) + b"x" * 1024)
        guard = restore.TarHeaderGuard(restore.HashingReader(stream), "volumes")
        with self.assertRaisesRegex(restore.RestoreError, "base-256"):
            guard.read(restore.TAR_BLOCK_BYTES)
        self.assertEqual(stream.tell(), restore.TAR_BLOCK_BYTES)

    def test_raw_tar_guard_rejects_unsupported_type_before_body_read(self):
        for typeflag in (b"3", b"4", b"6", b"S", b"Z"):
            with self.subTest(typeflag=typeflag):
                stream = io.BytesIO(tar_header(SAFE_MEMBER, 4096, kind=typeflag) + b"x" * 1024)
                guard = restore.TarHeaderGuard(restore.HashingReader(stream), "volumes")
                with self.assertRaises(restore.RestoreError):
                    guard.read(restore.TAR_BLOCK_BYTES)
                self.assertEqual(stream.tell(), restore.TAR_BLOCK_BYTES)

    def test_raw_tar_guard_does_not_echo_parser_error_details(self):
        stream = io.BytesIO(tar_header(SAFE_MEMBER, 0))
        guard = restore.TarHeaderGuard(restore.HashingReader(stream), "volumes")
        with mock.patch.object(
            restore.tarfile.TarInfo,
            "frombuf",
            side_effect=ValueError("synthetic parser detail"),
        ):
            with self.assertRaisesRegex(restore.RestoreError, "TAR header is malformed") as raised:
                guard.read(restore.TAR_BLOCK_BYTES)
        self.assertNotIn("synthetic parser detail", str(raised.exception))
        self.assertEqual(stream.tell(), restore.TAR_BLOCK_BYTES)

    def run_synthetic_success(
        self, kind, archive_bytes, volume_specs=None, expected_stream_sha256=None, header_newline=b"\n",
        volume_set_responses=None, volume_byte_limit=1 << 30, header_bytes=None,
    ):
        """Exercise the stream parser/orchestrator while replacing filesystem writes."""
        base = Path(tempfile.gettempdir()) / "dusema-restore-synthetic-test-state"
        evidence = base / "evidence"
        volume_evidence = evidence / "volume-archive-attempt-02"
        config_evidence = evidence / "config-archive-attempt-02"
        config_payload = config_evidence / "payload"
        mountpoints = {
            root: f"synthetic-target:{spec['name']}"
            for root, spec in (volume_specs or {}).items()
        }
        descriptors = iter(range(100, 120))
        opened_paths = {}
        open_calls = []
        state = {}
        writes = []
        inventories = {}
        volume_set_calls = []

        def fake_write_new(path, data, *_args):
            text = data.decode("utf-8") if isinstance(data, bytes) else str(data)
            state[Path(path)] = json.loads(text) if str(path).endswith(".json") else data
            if str(path).endswith("metadata-inventory.json"):
                inventories[Path(path)] = json.loads(text)

        def fake_atomic_json(path, value):
            state[Path(path)] = value

        def fake_replace(source, destination):
            state[Path(destination)] = state.pop(Path(source))

        def fake_open(_path, *_args, **_kwargs):
            fd = next(descriptors)
            opened_paths[fd] = os.fspath(_path)
            open_calls.append(os.fspath(_path))
            return fd

        def fake_verify_volume_set(expect_empty):
            volume_set_calls.append(expect_empty)
            if volume_set_responses is not None:
                response = volume_set_responses[len(volume_set_calls) - 1]
                if isinstance(response, Exception):
                    raise response
                return response
            return mountpoints

        def fake_pin_volume_roots(targets, *, require_pristine=False):
            pinned = {
                root: fake_open(path, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
                for root, path in targets.items()
            }
            return pinned, list(pinned.values())

        def fake_write_regular(tf, ti, root_fd, parts, _created, root_key, digest=None):
            self.assertIn(marker_paths["in_progress"], state)
            self.assertEqual(state[marker_paths["in_progress"]]["state"], "IN_PROGRESS")
            source = tf.extractfile(ti)
            if source is None:
                raise AssertionError("synthetic regular member has no body")
            content = source.read()
            source.close()
            if len(content) != ti.size:
                raise AssertionError("synthetic body size differs from its header")
            if digest is not None:
                digest.update(content)
            if root_key in mountpoints:
                self.assertEqual(opened_paths[root_fd], mountpoints[root_key])
            elif root_key == "config":
                self.assertEqual(opened_paths[root_fd], str(config_payload))
            writes.append((root_key, ti.name, tuple(parts), content, root_fd))

        def fake_make_dir(_root_fd, parts, created, root_key):
            for index in range(1, len(parts) + 1):
                created.add((root_key, "/".join(parts[:index])))

        marker_paths = {
            "in_progress": base / f"{kind}-restore-in-progress.json",
            "awaiting": base / f"{kind}-restore-awaiting-owner-gpg-confirmation.json",
            "complete": base / f"{kind}-restore-complete.json",
        }
        expected_stream_sha256 = expected_stream_sha256 or hashlib.sha256(archive_bytes).hexdigest()
        header = header_bytes if header_bytes is not None else (
            b"SHA256=" + expected_stream_sha256.encode("ascii") + header_newline
        )
        stdin = types.SimpleNamespace(buffer=io.BytesIO(header + archive_bytes))
        overrides = [
            mock.patch.object(restore, "BASE", base),
            mock.patch.object(restore, "EVIDENCE", evidence),
            mock.patch.object(restore, "VOLUME_EVIDENCE", volume_evidence),
            mock.patch.object(restore, "CONFIG_EVIDENCE", config_evidence),
            mock.patch.object(restore, "CONFIG_PAYLOAD", config_payload),
            mock.patch.object(restore, "safe_project", return_value=None),
            mock.patch.object(restore, "lock", return_value=99),
            mock.patch.object(restore, "markers", return_value=marker_paths),
            mock.patch.object(restore, "verify_attempt_transition", return_value=None),
            mock.patch.object(restore, "verify_volume_set", side_effect=fake_verify_volume_set),
            mock.patch.object(restore, "pin_volume_roots", side_effect=fake_pin_volume_roots),
            mock.patch.object(restore, "verify_pinned_volume_roots", return_value=None),
            mock.patch.object(restore, "volume_stream_byte_limit", return_value=volume_byte_limit),
            mock.patch.object(restore, "write_new", side_effect=fake_write_new),
            mock.patch.object(restore, "atomic_json", side_effect=fake_atomic_json),
            mock.patch.object(restore, "write_regular", side_effect=fake_write_regular),
            mock.patch.object(restore, "make_dir", side_effect=fake_make_dir),
            mock.patch.object(restore, "apply_directory_metadata", return_value=None),
            mock.patch.object(restore, "ensure_protected_dir", return_value=None),
            mock.patch.object(restore.os.path, "lexists", return_value=False),
            mock.patch.object(restore.os, "O_DIRECTORY", 0, create=True),
            mock.patch.object(restore.os, "open", side_effect=fake_open),
            mock.patch.object(restore.os, "close", return_value=None),
            mock.patch.object(restore.os, "mkdir", return_value=None),
            mock.patch.object(restore.os, "chown", return_value=None, create=True),
            mock.patch.object(restore.os, "chmod", return_value=None),
            mock.patch.object(restore.os, "replace", side_effect=fake_replace),
            mock.patch.object(restore.sys, "stdin", stdin),
            mock.patch("builtins.print", return_value=None),
        ]
        error = None
        try:
            with ExitStack() as stack:
                for override in overrides:
                    stack.enter_context(override)
                restore.stream_restore(kind)
        except Exception as exc:
            error = exc
        self.last_volume_set_calls = volume_set_calls
        return marker_paths, state, writes, inventories, mountpoints, opened_paths, open_calls, error

    def test_malformed_transport_header_leaves_no_attempt_marker_or_evidence(self):
        with (
            mock.patch.object(restore, "VOLUMES", {}),
            mock.patch.object(restore, "TOTAL_VOLUME_MEMBERS", 0),
            mock.patch.object(restore, "TOTAL_VOLUME_ROOT_MEMBERS", 0),
        ):
            marker_paths, state, writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
                "volumes", b"", {}, header_bytes=b"SHA256=malformed\n"
            )
        self.assertIsInstance(error, restore.RestoreError)
        self.assertEqual(writes, [])
        self.assertEqual(state, {})
        self.assertNotIn(marker_paths["in_progress"], state)
        self.assertNotIn(marker_paths["awaiting"], state)

    def test_attempt_02_transition_record_binds_failed_attempt_and_new_code(self):
        previous = {
            "marker_sha256": "a" * 64,
            "evidence_entries": [],
            "previous_helper_sha256": restore.PREVIOUS_HELPER_SHA256,
        }
        code_names = ("helper", *restore.RESTORE_LAUNCHERS)
        code_sha256 = {
            name: format(index, "x") * 64
            for index, name in enumerate(code_names)
        }
        with mock.patch.object(restore.os, "geteuid", return_value=0, create=True):
            record = restore.create_attempt_transition_record(previous, code_sha256)
        self.assertIs(restore.validate_attempt_transition_record(record, previous, code_sha256), record)
        for key, value in (
            ("previous_attempt_id", "attempt-00"),
            ("new_attempt_id", "attempt-03"),
            ("previous_failure_state", "COMPLETE"),
            ("previous_helper_sha256", "0" * 64),
            ("tar_member_write_count", 1),
            ("pristine_volume_roots_verified", False),
            ("new_code_sha256", {"helper": "d" * 64}),
            ("actor_basis", "owner attested by helper"),
        ):
            with self.subTest(field=key):
                invalid = dict(record)
                invalid[key] = value
                with self.assertRaises(restore.RestoreError):
                    restore.validate_attempt_transition_record(invalid, previous, code_sha256)

        extra_field = dict(record, unverified_claim="must not be accepted")
        with self.assertRaises(restore.RestoreError):
            restore.validate_attempt_transition_record(extra_field, previous, code_sha256)

    def test_attempt_02_transition_refuses_replay_without_touching_state(self):
        with (
            mock.patch.object(restore, "safe_project", return_value=[]),
            mock.patch.object(restore, "lock", return_value=99),
            mock.patch.object(restore.os.path, "lexists", return_value=True),
            mock.patch.object(restore, "write_new") as write_new,
            mock.patch.object(restore.os, "close") as close_fd,
        ):
            with self.assertRaisesRegex(restore.RestoreError, "transition already exists"):
                restore.prepare_attempt_02()
        write_new.assert_not_called()
        close_fd.assert_called_once_with(99)

    def test_successful_volume_stream_maps_all_nine_roots(self):
        original_specs = restore.VOLUMES
        roots = list(original_specs)
        synthetic_specs = {
            root: {**spec, "count": 9 if root == roots[0] else 1}
            for root, spec in original_specs.items()
        }
        entries = []

        def add_dir(name, uid, gid, mode):
            entries.append((name, b"", uid, gid, mode, "directory"))

        def add_file(name, data, uid, gid, mode):
            entries.append((name, data, uid, gid, mode, "regular"))

        for root, spec in synthetic_specs.items():
            add_dir(root + "/", spec["root_uid"], spec["root_gid"], spec["root_mode"])
        pg_root = roots[0]
        add_dir(pg_root + "/pgdata/", 999, 0, 0o700)
        add_file(pg_root + "/pgdata/PG_VERSION", b"17\n", 999, 0, 0o600)
        add_dir(pg_root + "/pgdata/global/", 999, 0, 0o700)
        add_file(pg_root + "/pgdata/global/pg_control", b"synthetic-control", 999, 0, 0o600)
        add_dir(pg_root + "/pgdata/base/", 999, 0, 0o700)
        add_dir(pg_root + "/pgdata/pg_wal/", 999, 0, 0o700)
        add_file(pg_root + "/pgdata/pg_wal/000000010000000000000001", b"A", 999, 0, 0o600)
        add_file(pg_root + "/pgdata/pg_wal/000000010000000000000002", b"B", 999, 0, 0o600)
        add_file(restore.MANIFEST_NAME, b"m" * restore.MANIFEST_META[0], *restore.MANIFEST_META[1:])

        archive_bytes = tar_from_entries(entries)
        with (
            mock.patch.object(restore, "VOLUMES", synthetic_specs),
            mock.patch.object(restore, "TOTAL_VOLUME_MEMBERS", len(entries)),
            mock.patch.object(restore, "TOTAL_VOLUME_ROOT_MEMBERS", len(entries) - 1),
            mock.patch.object(restore, "WAL_SIZE", 1),
        ):
            marker_paths, state, writes, inventories, mountpoints, opened_paths, open_calls, error = self.run_synthetic_success(
                "volumes", archive_bytes, synthetic_specs
            )

        self.assertIsNone(error)
        self.assertEqual(self.last_volume_set_calls, [True, True, True, False, False])
        self.assertEqual(len(inventories), 1)
        rows = next(iter(inventories.values()))
        self.assertEqual(set(mountpoints), set(synthetic_specs))
        self.assertEqual(
            open_calls[:len(synthetic_specs)],
            list(mountpoints.values()),
        )
        self.assertEqual(
            set(opened_paths.values()) & set(mountpoints.values()),
            set(mountpoints.values()),
        )
        row_roots = {row["root"] for row in rows if row["root"] is not None}
        self.assertEqual(row_roots, set(synthetic_specs))
        for root in synthetic_specs:
            self.assertEqual(
                sum(row["root"] == root and row["rel"] == "" for row in rows),
                1,
            )
        self.assertEqual({write[0] for write in writes if write[0] != "evidence"}, {pg_root})
        self.assertEqual(sum(write[0] == "evidence" for write in writes), 1)
        self.assertEqual(state[marker_paths["awaiting"]]["state"], "AWAITING_OWNER_GPG_CONFIRMATION")
        self.assertEqual(state[marker_paths["awaiting"]]["member_count"], len(entries))
        self.assertEqual(state[marker_paths["awaiting"]]["stream_sha256"], hashlib.sha256(archive_bytes).hexdigest())
        self.assertEqual(state[marker_paths["awaiting"]]["stream_bytes"], len(archive_bytes))
        self.assertEqual(state[marker_paths["awaiting"]]["max_stream_bytes"], 1 << 30)
        self.assertNotIn(marker_paths["in_progress"], state)

    def test_volume_stream_fails_before_writes_if_consumer_appears_at_prewrite_check(self):
        failure = restore.RestoreError("synthetic consumer appeared")
        with (
            mock.patch.object(restore, "VOLUMES", {}),
            mock.patch.object(restore, "TOTAL_VOLUME_MEMBERS", 0),
            mock.patch.object(restore, "TOTAL_VOLUME_ROOT_MEMBERS", 0),
        ):
            marker_paths, state, writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
                "volumes", b"", {}, volume_set_responses=[{}, {}, failure]
            )
        self.assertIs(error, failure)
        self.assertEqual(writes, [])
        self.assertEqual(self.last_volume_set_calls, [True, True, True])
        self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
        self.assertNotIn(marker_paths["awaiting"], state)

    def test_volume_stream_fails_incomplete_if_consumer_remains_after_stream(self):
        failure = restore.RestoreError("synthetic consumer remained attached")
        manifest = (restore.MANIFEST_NAME, b"m" * restore.MANIFEST_META[0], *restore.MANIFEST_META[1:], "regular")
        archive_bytes = tar_from_entries([manifest])
        with (
            mock.patch.object(restore, "VOLUMES", {}),
            mock.patch.object(restore, "TOTAL_VOLUME_MEMBERS", 1),
            mock.patch.object(restore, "TOTAL_VOLUME_ROOT_MEMBERS", 0),
        ):
            marker_paths, state, _writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
                "volumes", archive_bytes, {}, volume_set_responses=[{}, {}, {}, failure]
            )
        self.assertIs(error, failure)
        self.assertEqual(self.last_volume_set_calls, [True, True, True, False])
        self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
        self.assertNotIn(marker_paths["awaiting"], state)

    def test_successful_config_stream_extracts_exact_five_file_allowlist(self):
        entries = []
        expected_content = {}
        for name, (size, uid, gid, mode) in restore.CONFIG_FILES.items():
            pattern = (name.encode("utf-8") + b"|")
            content = (pattern * ((size // len(pattern)) + 1))[:size]
            expected_content[name] = content
            entries.append((name, content, uid, gid, mode, "regular"))

        archive_bytes = tar_from_entries(entries)
        self.assertEqual(len(archive_bytes), 51_200)
        self.assertEqual(restore.config_stream_byte_limit(), 51_200)
        marker_paths, state, writes, inventories, _mountpoints, _opened_paths, _open_calls, error = self.run_synthetic_success(
            "config", archive_bytes, header_newline=b"\r\n"
        )
        self.assertIsNone(error)
        self.assertEqual(len(inventories), 1)
        rows = next(iter(inventories.values()))

        self.assertEqual({row["archive_name"] for row in rows}, set(restore.CONFIG_FILES))
        self.assertEqual({(write[0], write[1]) for write in writes}, {("config", name) for name in restore.CONFIG_FILES})
        self.assertEqual({write[1]: write[3] for write in writes}, expected_content)
        self.assertEqual(state[marker_paths["awaiting"]]["state"], "AWAITING_OWNER_GPG_CONFIRMATION")
        self.assertEqual(state[marker_paths["awaiting"]]["member_count"], len(restore.CONFIG_FILES))
        self.assertEqual(state[marker_paths["awaiting"]]["stream_sha256"], hashlib.sha256(archive_bytes).hexdigest())
        self.assertEqual(state[marker_paths["awaiting"]]["stream_bytes"], len(archive_bytes))
        self.assertEqual(state[marker_paths["awaiting"]]["max_stream_bytes"], restore.config_stream_byte_limit())
        self.assertNotIn(marker_paths["in_progress"], state)

    def test_config_stream_rejects_zero_padding_beyond_51200_byte_bound(self):
        entries = [
            (name, b"x" * size, uid, gid, mode, "regular")
            for name, (size, uid, gid, mode) in restore.CONFIG_FILES.items()
        ]
        archive_bytes = tar_from_entries(entries)
        self.assertEqual(len(archive_bytes), 51_200)
        oversized_archive = archive_bytes + bytes(512)
        marker_paths, state, _writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
            "config",
            oversized_archive,
            expected_stream_sha256=hashlib.sha256(oversized_archive).hexdigest(),
        )
        self.assertIsInstance(error, restore.RestoreError)
        self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
        self.assertNotIn(marker_paths["awaiting"], state)

    def test_complete_stream_digest_rejects_truncated_eof_and_appended_data(self):
        entries = []
        for name, (size, uid, gid, mode) in restore.CONFIG_FILES.items():
            entries.append((name, b"x" * size, uid, gid, mode, "regular"))
        archive_bytes = tar_from_entries(entries)
        last_member = read_members(archive_bytes)[-1]
        data_end = last_member.offset_data + ((last_member.size + 511) // 512) * 512
        expected = hashlib.sha256(archive_bytes).hexdigest()
        appended_stream = archive_bytes + b"unexpected-trailer"
        cases = (
            ("missing_tar_end_and_eof", archive_bytes[:data_end], expected),
            ("single_tar_end_block", archive_bytes[:data_end] + bytes(512), expected),
            ("bytes_after_tar_end_mismatch", appended_stream, expected),
            ("extra_zero_padding_exceeds_archive_size_bound", archive_bytes + bytes(512),
             hashlib.sha256(archive_bytes + bytes(512)).hexdigest()),
            # Even an expected digest over the maliciously extended stream
            # must not bless bytes ignored by TarFile after its end marker.
            ("bytes_after_tar_end_matching_digest", appended_stream, hashlib.sha256(appended_stream).hexdigest()),
        )

        for label, candidate, expected_digest in cases:
            with self.subTest(stream_case=label):
                marker_paths, state, _writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
                    "config", candidate, expected_stream_sha256=expected_digest
                )
                self.assertIsInstance(error, restore.RestoreError)
                self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
                self.assertNotIn(marker_paths["awaiting"], state)

    def test_valid_tar_with_wrong_expected_digest_never_becomes_awaiting(self):
        entries = []
        for name, (size, uid, gid, mode) in restore.CONFIG_FILES.items():
            entries.append((name, b"x" * size, uid, gid, mode, "regular"))
        archive_bytes = tar_from_entries(entries)
        wrong_digest = "0" * 64
        self.assertNotEqual(hashlib.sha256(archive_bytes).hexdigest(), wrong_digest)

        marker_paths, state, _writes, inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
            "config", archive_bytes, expected_stream_sha256=wrong_digest
        )
        self.assertIsInstance(error, restore.RestoreError)
        self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
        self.assertNotIn(marker_paths["awaiting"], state)
        self.assertEqual(inventories, {})

    def test_volume_stream_limit_uses_lowest_available_filesystem_minus_reserve(self):
        stats = iter((
            types.SimpleNamespace(f_bavail=24000, f_frsize=4096),
            types.SimpleNamespace(f_bavail=18000, f_frsize=4096),
        ))
        with mock.patch.object(restore.os, "statvfs", side_effect=lambda _fd: next(stats), create=True):
            limit = restore.volume_stream_byte_limit({"alpha": 1, "beta": 2})
        self.assertEqual(limit, 18000 * 4096 - restore.STREAM_SPACE_RESERVE_BYTES)

    def test_volume_stream_limit_fails_closed_without_space_after_reserve(self):
        stats = types.SimpleNamespace(f_bavail=1, f_frsize=4096)
        with mock.patch.object(restore.os, "statvfs", return_value=stats, create=True):
            with self.assertRaises(restore.RestoreError):
                restore.volume_stream_byte_limit({"alpha": 1})

    def test_volume_member_exceeding_stream_limit_fails_before_any_write(self):
        root = "synthetic/_data"
        spec = {"name": "synthetic-volume", "logical": "synthetic", "count": 1}
        archive_bytes = synthetic_tar(name=root + "/oversized.bin", payload=b"x" * 8192)
        with (
            mock.patch.object(restore, "VOLUMES", {root: spec}),
            mock.patch.object(restore, "TOTAL_VOLUME_MEMBERS", 1),
            mock.patch.object(restore, "TOTAL_VOLUME_ROOT_MEMBERS", 1),
        ):
            marker_paths, state, writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
                "volumes", archive_bytes, {root: spec}, volume_byte_limit=4096
            )
        self.assertIsInstance(error, restore.RestoreError)
        self.assertEqual(writes, [])
        self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
        self.assertNotIn(marker_paths["awaiting"], state)

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux dir_fd and O_NOFOLLOW semantics")
    def test_linux_dirfd_nofollow_regular_extract_and_verify(self):
        uid, gid = os.getuid(), os.getgid()
        root = Path(tempfile.mkdtemp(prefix="dusema-restore-posix-root-"))
        root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        archive_bytes = synthetic_tar(name="synthetic/_data/nested/file.bin", payload=b"posix-content")
        digest = hashlib.sha256()
        created = set()
        try:
            with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r|", bufsize=512) as archive:
                member = archive.next()
                self.assertIsNotNone(member)
                member.uid = uid
                member.gid = gid
                with mock.patch.object(restore, "VOLUMES", {"synthetic/_data": {"name": "v", "logical": "v"}}):
                    restore.write_regular(
                        archive,
                        member,
                        root_fd,
                        ["nested", "file.bin"],
                        created,
                        "synthetic/_data",
                        digest,
                    )
            path = root / "nested" / "file.bin"
            self.assertEqual(path.read_bytes(), b"posix-content")
            row = {
                "kind": "regular",
                "rel": "nested/file.bin",
                "uid": uid,
                "gid": gid,
                "mode": 0o640,
                "size": len(b"posix-content"),
                "sha256": hashlib.sha256(b"posix-content").hexdigest(),
            }
            restore.verify_row(root_fd, row)
            self.assertEqual(restore.scan_tree(root), {"", "nested", "nested/file.bin"})
            self.assertEqual(digest.hexdigest(), hashlib.sha256(b"posix-content").hexdigest())
        finally:
            os.close(root_fd)
            for path in sorted(root.rglob("*"), reverse=True):
                if path.is_symlink() or path.is_file():
                    path.unlink()
                else:
                    path.rmdir()
            root.rmdir()

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux dir_fd, O_NOFOLLOW, and rename semantics")
    def test_linux_pinned_volume_root_detects_path_swap_and_scans_only_pinned_tree(self):
        with tempfile.TemporaryDirectory(prefix="dusema-restore-pinned-volume-") as parent_text:
            parent = Path(parent_text)
            root = parent / "_data"
            root.mkdir()
            (root / "kept.bin").write_bytes(b"original")
            outside = parent / "outside"
            outside.mkdir()
            (outside / "secret.bin").write_bytes(b"not in root")
            (root / "external").symlink_to(outside, target_is_directory=True)
            root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                self.assertEqual(restore.scan_tree_fd(root_fd), {"", "kept.bin", "external"})
                moved = parent / "pinned-original"
                root.rename(moved)
                root.mkdir()
                (root / "replacement.bin").write_bytes(b"replacement")
                with self.assertRaises(restore.RestoreError):
                    restore.verify_pinned_volume_roots({"synthetic": str(root)}, {"synthetic": root_fd}, False)
                # The retained descriptor still identifies the original tree;
                # pathname replacement cannot redirect descriptor-relative use.
                self.assertEqual(restore.scan_tree_fd(root_fd), {"", "kept.bin", "external"})
            finally:
                os.close(root_fd)

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux dir_fd and O_NOFOLLOW semantics")
    def test_linux_dirfd_nofollow_rejects_symlink_parent_and_leaf(self):
        root = Path(tempfile.mkdtemp(prefix="dusema-restore-posix-root-"))
        outside = Path(tempfile.mkdtemp(prefix="dusema-restore-posix-outside-"))
        root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            protected = outside / "protected.bin"
            protected.write_bytes(b"preserve")
            (root / "escape").symlink_to(outside, target_is_directory=True)
            with self.assertRaises(OSError):
                restore.open_parent(root_fd, ["escape", "new.bin"], set(), "synthetic")

            (root / "nested").mkdir()
            (root / "nested" / "leaf.bin").symlink_to(protected)
            archive_bytes = synthetic_tar(name="synthetic/_data/nested/leaf.bin", payload=b"overwrite")
            with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r|", bufsize=512) as archive:
                member = archive.next()
                with self.assertRaises(OSError):
                    restore.write_regular(archive, member, root_fd, ["nested", "leaf.bin"], set(), "synthetic")
            self.assertEqual(protected.read_bytes(), b"preserve")
            self.assertTrue((root / "nested" / "leaf.bin").is_symlink())
        finally:
            os.close(root_fd)
            (root / "nested" / "leaf.bin").unlink(missing_ok=True)
            (root / "nested").rmdir()
            (root / "escape").unlink(missing_ok=True)
            root.rmdir()
            (outside / "protected.bin").unlink(missing_ok=True)
            outside.rmdir()

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux dir_fd and O_NOFOLLOW semantics")
    def test_linux_fixed_path_walk_pins_descriptors_and_rejects_replaced_ancestor(self):
        root = Path(tempfile.mkdtemp(prefix="dusema-fixed-path-root-"))
        parent = root / "parent"
        project = parent / "project"
        outside = root / "outside"
        parent.mkdir()
        project.mkdir()
        outside.mkdir()
        for path in (root, parent, project, outside):
            path.chmod(0o700)

        def expectations(path):
            result = {}
            current = Path("/")
            result["/"] = (0, 0, 0o755, 0)
            for component in path.parts[1:]:
                current = current / component
                st = os.stat(current, follow_symlinks=False)
                result[str(current)] = (
                    st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode), 0
                )
            return result

        held = []
        try:
            pinned_fd = restore.open_checked_directory_chain(str(project), expectations(project), held)
            pinned_st = os.fstat(pinned_fd)
            project.rename(parent / "project-original")
            project.symlink_to(outside, target_is_directory=True)
            self.assertEqual((os.fstat(pinned_fd).st_dev, os.fstat(pinned_fd).st_ino), (pinned_st.st_dev, pinned_st.st_ino))
            with self.assertRaises(OSError):
                restore.open_checked_directory_chain(str(project), expectations(project), [])
        finally:
            restore.close_guard_fds(held)
            project.unlink(missing_ok=True)
            (parent / "project-original").rmdir()
            parent.rmdir()
            outside.rmdir()
            root.rmdir()

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux dir_fd and O_NOFOLLOW semantics")
    def test_linux_directory_chain_enforces_owner_mode_and_no_symlink_components(self):
        tmp_st = os.stat("/tmp", follow_symlinks=False)
        self.assertTrue(stat.S_ISDIR(tmp_st.st_mode))
        self.assertEqual((tmp_st.st_uid, tmp_st.st_gid, stat.S_IMODE(tmp_st.st_mode)), (0, 0, 0o1777))
        with tempfile.TemporaryDirectory(prefix="dusema-fixed-path-policy-") as root_text:
            root = Path(root_text)
            branch = root / "branch"
            leaf = branch / "leaf"
            branch.mkdir()
            leaf.mkdir()
            root.chmod(0o700)
            branch.chmod(0o0777)
            leaf.chmod(0o700)
            actual_root = os.stat(root, follow_symlinks=False)
            actual_branch = os.stat(branch, follow_symlinks=False)
            actual_leaf = os.stat(leaf, follow_symlinks=False)
            expected = {
                "/": (0, 0, 0o755, 0),
                "/tmp": (0, 0, 0o1777, 0),
                str(root): (actual_root.st_uid, actual_root.st_gid, 0o700, 0),
                str(branch): (actual_branch.st_uid, actual_branch.st_gid, 0o0755, 0),
                str(leaf): (actual_leaf.st_uid, actual_leaf.st_gid, 0o0700, 0),
            }
            held = []
            try:
                with self.assertRaises(restore.RestoreError):
                    restore.open_checked_directory_chain(str(leaf), expected, [])
                branch.chmod(0o0755)
                restore.open_checked_directory_chain(str(leaf), expected, held)
                restore.close_guard_fds(held)
                held.clear()
                branch.rename(root / "branch-original")
                branch.symlink_to(root / "branch-original", target_is_directory=True)
                with self.assertRaises(OSError):
                    restore.open_checked_directory_chain(str(leaf), expected, [])
            finally:
                restore.close_guard_fds(held)

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux no-follow file opens")
    def test_linux_fixed_executable_open_rejects_symlink_and_mode_changes(self):
        with tempfile.TemporaryDirectory(prefix="dusema-fixed-executable-") as directory:
            root = Path(directory)
            target = root / "target"
            executable = root / "docker"
            target.write_bytes(b"synthetic executable")
            target.chmod(0o755)
            executable.symlink_to(target)
            parent_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                with self.assertRaises(OSError):
                    restore.open_regular_at(
                        parent_fd, "docker", [], os.geteuid(), os.getegid(), 0o0755,
                        "synthetic executable metadata changed",
                    )
                executable.unlink()
                executable.write_bytes(b"synthetic executable")
                executable.chmod(0o0755)
                fd = os.open("docker", os.O_RDONLY | os.O_NOFOLLOW, dir_fd=parent_fd)
                try:
                    restore.verify_regular_fd(
                        fd, os.geteuid(), os.getegid(), 0o0755, "synthetic executable metadata changed"
                    )
                    executable.chmod(0o0777)
                    with self.assertRaises(restore.RestoreError):
                        restore.verify_regular_fd(
                            fd, os.geteuid(), os.getegid(), 0o0755, "synthetic executable metadata changed"
                        )
                finally:
                    os.close(fd)
            finally:
                os.close(parent_fd)

    @unittest.skipUnless(sys.platform.startswith("linux"), "requires Linux /proc/self/fd execution")
    def test_linux_descriptor_execution_uses_the_already_open_binary(self):
        executable_path = os.path.realpath(sys.executable)
        fd = os.open(executable_path, os.O_RDONLY | os.O_NOFOLLOW)
        try:
            result = restore.run_pinned_executable(
                fd,
                [sys.executable, "-c", "print('pinned-executable-ok')"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.strip(), "pinned-executable-ok")
        finally:
            os.close(fd)

    def test_runtime_dependency_identity_checks_fail_closed(self):
        expected = types.SimpleNamespace(st_dev=1, st_ino=2)
        matching = types.SimpleNamespace(st_dev=1, st_ino=2)
        changed = types.SimpleNamespace(st_dev=1, st_ino=3)
        restore.verify_same_file_identity(expected, matching)
        with self.assertRaises(restore.RestoreError):
            restore.verify_same_file_identity(expected, changed)

        restore.verify_python_startup(types.SimpleNamespace(isolated=1, no_site=1))
        for flags in (
            types.SimpleNamespace(isolated=0, no_site=1),
            types.SimpleNamespace(isolated=1, no_site=0),
        ):
            with self.subTest(flags=flags), self.assertRaises(restore.RestoreError):
                restore.verify_python_startup(flags)
        restore.verify_launch_environment({})
        restore.verify_launch_environment({"LC_CTYPE": "C.UTF-8"})
        with self.assertRaises(restore.RestoreError):
            restore.verify_launch_environment({"LD_PRELOAD": "/tmp/unsafe.so"})
        for unexpected in (
            {"LC_CTYPE": "C.utf8"},
            {"LC_CTYPE": "C.UTF-8", "PATH": "/tmp"},
            {"LC_ALL": "C.UTF-8"},
        ):
            with self.subTest(environment=unexpected), self.assertRaises(restore.RestoreError):
                restore.verify_launch_environment(unexpected)

        self.assertEqual(restore.parse_docker_group_gid(b"root:x:0:\ndocker:x:998:\n"), 998)
        for invalid in (
            b"root:x:0:\n",
            b"docker:x:998:\ndocker:x:999:\n",
            b"docker:x:bad:\n",
            b"docker:x:998:\xff\n",
        ):
            with self.subTest(invalid=invalid), self.assertRaises(restore.RestoreError):
                restore.parse_docker_group_gid(invalid)

        symlink_st = types.SimpleNamespace(st_mode=0o120777, st_uid=0, st_gid=0)
        restore.verify_fixed_symlink_metadata(symlink_st, "/run", "/run")
        for bad_link, target in (
            (symlink_st, "/tmp"),
            (types.SimpleNamespace(st_mode=0o120777, st_uid=1000, st_gid=0), "/run"),
            (types.SimpleNamespace(st_mode=0o120755, st_uid=0, st_gid=0), "/run"),
        ):
            with self.subTest(link=bad_link, target=target), self.assertRaises(restore.RestoreError):
                restore.verify_fixed_symlink_metadata(bad_link, target, "/run")

        self.assertEqual(restore.python_symlink_target(symlink_st, "python3.12"), "python3.12")
        for bad_python_link, target in (
            (symlink_st, "../python3.12"),
            (symlink_st, "/tmp/python3"),
            (types.SimpleNamespace(st_mode=0o120777, st_uid=1000, st_gid=0), "python3.12"),
            (types.SimpleNamespace(st_mode=0o120755, st_uid=0, st_gid=0), "python3.12"),
        ):
            with self.subTest(python_link=bad_python_link, target=target), self.assertRaises(restore.RestoreError):
                restore.python_symlink_target(bad_python_link, target)

        socket_st = types.SimpleNamespace(st_mode=0o140660, st_uid=0, st_gid=998)
        restore.verify_docker_socket_stat(socket_st, 998)
        for bad_socket in (
            types.SimpleNamespace(st_mode=0o100660, st_uid=0, st_gid=998),
            types.SimpleNamespace(st_mode=0o140660, st_uid=1000, st_gid=998),
            types.SimpleNamespace(st_mode=0o140666, st_uid=0, st_gid=998),
            types.SimpleNamespace(st_mode=0o140660, st_uid=0, st_gid=999),
        ):
            with self.subTest(socket=bad_socket), self.assertRaises(restore.RestoreError):
                restore.verify_docker_socket_stat(bad_socket, 998)

    def test_project_owner_contract_pins_verified_name_uid_gid_and_home(self):
        self.assertEqual(restore.PROJECT_OWNER_NAME, "ubuntu")
        self.assertEqual(restore.PROJECT_OWNER_UID, 1001)
        self.assertEqual(restore.PROJECT_OWNER_GID, 1001)
        self.assertEqual(restore.PROJECT_OWNER_HOME, "/home/ubuntu")
        expectations = restore.checked_directory_expectations()
        self.assertEqual(expectations["/home/ubuntu"], (1001, 1001, None, 0o0022))
        self.assertEqual(expectations[str(restore.PROJECT)], (1001, 1001, 0o0750, 0))

    def test_directory_diagnostic_identifies_component_and_expected_observed_metadata(self):
        observed = types.SimpleNamespace(
            st_mode=stat.S_IFDIR | 0o0750,
            st_uid=1000,
            st_gid=1000,
        )
        with mock.patch.object(restore.os, "fstat", return_value=observed):
            with self.assertRaisesRegex(
                restore.RestoreError,
                r"/home/ubuntu: owner mismatch; expected ubuntu uid:gid=1001:1001, "
                r"observed uid:gid=1000:1000",
            ):
                restore.verify_directory_fd(
                    12,
                    (restore.PROJECT_OWNER_UID, restore.PROJECT_OWNER_GID, None, 0o0022),
                    "/home/ubuntu",
                )

    def test_volume_preflight_is_read_only_and_returns_fixed_target(self):
        mountpoints = {"synthetic/_data": "/synthetic-volume/_data"}
        summary = None
        with (
            mock.patch.object(restore, "safe_project", return_value=[]),
            mock.patch.object(restore, "close_guard_fds"),
            mock.patch.object(restore, "verify_restore_lock_available"),
            mock.patch.object(restore, "refuse_existing_markers"),
            mock.patch.object(restore, "verify_attempt_transition"),
            mock.patch.object(restore, "verify_protected_directory_if_present"),
            mock.patch.object(restore, "verify_volume_set", return_value=mountpoints) as verify_set,
            mock.patch.object(restore, "pin_volume_roots", return_value=({"synthetic/_data": 71}, [71])),
            mock.patch.object(restore, "volume_stream_byte_limit", return_value=123456),
            mock.patch.object(restore, "verify_pinned_volume_roots") as verify_pinned,
            mock.patch.object(restore.os.path, "lexists", return_value=False),
            mock.patch.object(restore, "write_new") as write_new,
            mock.patch.object(restore, "atomic_json") as atomic_json,
        ):
            summary = restore.preflight("volumes")

        self.assertEqual(summary["state"], "READY_FOR_RESTORE")
        self.assertEqual(summary["kind"], "volumes")
        self.assertEqual(summary["target_sha"], restore.TARGET_SHA)
        self.assertEqual(summary["volume_count"], len(restore.VOLUMES))
        self.assertEqual(summary["maximum_stream_bytes"], 123456)
        self.assertEqual(verify_set.call_count, 2)
        verify_pinned.assert_called_once_with(mountpoints, {"synthetic/_data": 71}, True)
        write_new.assert_not_called()
        atomic_json.assert_not_called()

    def test_preflight_stops_on_existing_marker_before_volume_inspection(self):
        with (
            mock.patch.object(restore, "safe_project", return_value=[]),
            mock.patch.object(restore, "close_guard_fds"),
            mock.patch.object(restore, "verify_restore_lock_available"),
            mock.patch.object(
                restore,
                "refuse_existing_markers",
                side_effect=restore.RestoreError("marker exists; partial restores cannot be retried or resumed"),
            ),
            mock.patch.object(restore, "verify_volume_set") as verify_set,
            mock.patch.object(restore, "write_new") as write_new,
            mock.patch.object(restore, "atomic_json") as atomic_json,
        ):
            with self.assertRaisesRegex(restore.RestoreError, "marker exists"):
                restore.preflight("volumes")
        verify_set.assert_not_called()
        write_new.assert_not_called()
        atomic_json.assert_not_called()

    def test_config_preflight_checks_destinations_without_creating_them(self):
        with (
            mock.patch.object(restore, "safe_project", return_value=[]),
            mock.patch.object(restore, "close_guard_fds"),
            mock.patch.object(restore, "verify_restore_lock_available"),
            mock.patch.object(restore, "refuse_existing_markers"),
            mock.patch.object(restore, "verify_attempt_transition"),
            mock.patch.object(restore, "verify_protected_directory_if_present"),
            mock.patch.object(restore, "verify_volume_set", return_value={"volume": "/volume"}) as verify_set,
            mock.patch.object(restore.os.path, "lexists", return_value=False),
            mock.patch.object(restore, "write_new") as write_new,
            mock.patch.object(restore, "atomic_json") as atomic_json,
        ):
            summary = restore.preflight("config")

        self.assertEqual(summary["state"], "READY_FOR_RESTORE")
        self.assertEqual(summary["kind"], "config")
        self.assertEqual(summary["target_sha"], restore.TARGET_SHA)
        self.assertEqual(summary["config_member_count"], len(restore.CONFIG_FILES))
        self.assertEqual(summary["maximum_stream_bytes"], restore.config_stream_byte_limit())
        verify_set.assert_called_once_with(False)
        write_new.assert_not_called()
        atomic_json.assert_not_called()

    def test_lock_preflight_never_creates_or_truncates_lock_file(self):
        with mock.patch.object(restore.os, "open", side_effect=FileNotFoundError()) as open_path:
            restore.verify_restore_lock_available()
        self.assertEqual(open_path.call_count, 1)
        flags = open_path.call_args.args[1]
        self.assertFalse(flags & os.O_CREAT)
        self.assertFalse(flags & os.O_TRUNC)
        self.assertFalse(flags & os.O_WRONLY)
        self.assertFalse(flags & os.O_RDWR)

    def test_lock_preflight_refuses_active_restore_using_shared_read_only_probe(self):
        flock_calls = []

        def flock(_fd, operation):
            flock_calls.append(operation)
            if operation == (1 | 4):
                raise BlockingIOError()

        fake_fcntl = types.SimpleNamespace(LOCK_SH=1, LOCK_NB=4, LOCK_UN=8, flock=flock)
        with (
            mock.patch.object(restore.os, "open", return_value=73) as open_path,
            mock.patch.object(restore.os, "close") as close_fd,
            mock.patch.object(restore, "verify_regular_fd"),
            mock.patch.object(restore, "fcntl", fake_fcntl),
        ):
            with self.assertRaisesRegex(restore.RestoreError, "another restore operation is active"):
                restore.verify_restore_lock_available()

        self.assertFalse(open_path.call_args.args[1] & os.O_WRONLY)
        self.assertFalse(open_path.call_args.args[1] & os.O_RDWR)
        self.assertEqual(flock_calls, [1 | 4, 8])
        close_fd.assert_called_once_with(73)

    def test_preflight_launchers_are_fixed_no_argument_commands(self):
        directory = Path(__file__).resolve().parent
        cases = {
            "dusema-restore-fab5f3fb-volumes-preflight.sh": "volumes",
            "dusema-restore-fab5f3fb-config-preflight.sh": "config",
        }
        for filename, kind in cases.items():
            with self.subTest(filename=filename):
                text = (directory / filename).read_text(encoding="utf-8")
                self.assertIn('if [ "$#" -ne 0 ]; then', text)
                self.assertIn(
                    f"exec /usr/bin/env -i /usr/bin/python3 -I -S "
                    f"/var/lib/dusema-restore-fab5f3fb/safe_restore_stream.py {kind} preflight",
                    text,
                )
                self.assertNotIn("$@", text)

    @unittest.skipUnless(os.name == "posix", "the fixed restore launcher targets POSIX")
    def test_real_isolated_python_startup_allows_only_locale_coercion(self):
        helper_path = str(Path(restore.__file__).resolve())
        code = (
            "import json, os, runpy, sys; "
            "helper = runpy.run_path(sys.argv[1]); "
            "helper['verify_launch_environment'](); "
            "print(json.dumps(dict(os.environ), sort_keys=True))"
        )
        result = subprocess.run(
            [
                "/usr/bin/env",
                "-i",
                "/usr/bin/python3",
                "-I",
                "-S",
                "-c",
                code,
                helper_path,
            ],
            capture_output=True,
            check=False,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {"LC_CTYPE": "C.UTF-8"})

    def test_docker_metadata_runner_rejects_any_non_fixed_executable(self):
        with self.assertRaises(restore.RestoreError):
            restore.run_text(["docker", "ps"])

    def test_digest_header_lf_and_crlf_preserve_tar_bytes_exactly(self):
        digest = "a" * 64
        tar_bytes = b"synthetic-tar-bytes\x00\xff"
        for newline in (b"\n", b"\n"):
            with self.subTest(newline=repr(newline)):
                stream = io.BytesIO(b"SHA256=" + digest.encode("ascii") + newline + tar_bytes)
                self.assertEqual(restore.read_stream_digest_header(stream), digest)
                self.assertEqual(stream.read(), tar_bytes)

    def test_digest_header_rejects_short_long_invalid_and_ambiguous_forms(self):
        valid = b"SHA256=" + b"a" * 64
        cases = (
            valid[:-1] + b"\n",
            valid + b"a\n",
            b"SHA256=" + b"g" * 64 + b"\n",
            valid,
            b"\xef\xbb\xbf" + valid + b"\n",
            valid + b" \n",
            b"DIGEST=" + b"a" * 64 + b"\n",
        )
        for header in cases:
            with self.subTest(header_length=len(header)), self.assertRaises(restore.RestoreError):
                restore.read_stream_digest_header(io.BytesIO(header + b"tar-data"))

    def test_plain_member_without_pax_is_accepted(self):
        member = read_members(synthetic_tar())[0]
        self.assertEqual(member.name, SAFE_MEMBER)
        self.assertEqual(member.pax_headers, {})
        restore.reject_unpreserved_pax(member)

    def test_local_pax_overrides_are_all_rejected(self):
        cases = (
            ("path", "../outside", b"0", "", {"name": "../outside"}),
            ("size", "123", b"0", "", {"size": 123}),
            ("uid", "0", b"0", "", {"uid": 0}),
            ("gid", "0", b"0", "", {"gid": 0}),
            ("mode", str(0o777), b"0", "", {}),
            ("comment", "unsupported", b"0", "", {}),
            ("linkpath", "../../outside", b"2", "safe-target", {"linkname": "../../outside"}),
        )
        for key, value, kind, linkname, expected in cases:
            with self.subTest(pax_key=key):
                raw = synthetic_tar(
                    payload=b"synthetic" if kind == b"0" else b"",
                    local_pax={key: value},
                    kind=kind,
                    linkname=linkname,
                )
                member = read_members(raw)[0]
                for attribute, wanted in expected.items():
                    self.assertEqual(getattr(member, attribute), wanted)
                self.assertIn(key, member.pax_headers)
                with self.assertRaises(restore.RestoreError):
                    restore.reject_unpreserved_pax(member)

    def test_global_pax_override_is_rejected(self):
        cases = (
            ("path", "../global-escape"),
            ("size", "1"),
            ("uid", "0"),
            ("gid", "0"),
            ("mode", "0777"),
            ("linkpath", "../global-target"),
        )
        for key, value in cases:
            with self.subTest(global_pax_key=key):
                raw = synthetic_tar(global_pax={key: value})
                archive = tarfile.open(fileobj=io.BytesIO(raw), mode="r|")
                try:
                    member = archive.next()
                    self.assertIsNotNone(member)
                    self.assertEqual(archive.pax_headers.get(key), value)
                    with self.assertRaises(restore.RestoreError):
                        restore.reject_global_pax(archive)
                finally:
                    archive.close()

        first_config = next(iter(restore.CONFIG_FILES))
        raw = synthetic_tar(name=first_config, payload=b"x", global_pax={"path": "../escape"})
        marker_paths, state, writes, _inventories, _mountpoints, _opened, _calls, error = self.run_synthetic_success(
            "config", raw
        )
        self.assertIsInstance(error, restore.RestoreError)
        self.assertEqual(writes, [])
        self.assertEqual(state[marker_paths["in_progress"]]["state"], "FAILED_INCOMPLETE")
        self.assertNotIn(marker_paths["awaiting"], state)

    def test_paths_reject_absolute_traversal_and_ambiguous_components(self):
        for value in (
            "/etc/passwd",
            "../escape",
            ROOT + "/../escape",
            ROOT + r"\escape",
            ROOT + "//escape",
            ROOT + "/./escape",
            "",
            "root/\x00bad",
        ):
            with self.subTest(path=value), self.assertRaises(restore.RestoreError):
                restore.safe_path(value)

    def test_member_roots_are_allowlisted(self):
        with self.assertRaises(restore.RestoreError):
            restore.classify_volume_name("unowned/_data/file")
        self.assertEqual(restore.classify_volume_name(SAFE_MEMBER)[0], "volume")

    def test_special_and_unknown_member_types_are_rejected(self):
        for kind in (b"3", b"4", b"6", b"Z"):
            with self.subTest(typeflag=kind):
                member = read_members(synthetic_tar(kind=kind, payload=b""))[0]
                with self.assertRaises(restore.RestoreError):
                    restore.ensure_supported_member_type(member, "volumes")
        symlink = read_members(synthetic_tar(kind=b"2", payload=b"", linkname="sample.bin"))[0]
        restore.ensure_supported_member_type(symlink, "volumes")
        with self.assertRaises(restore.RestoreError):
            restore.ensure_supported_member_type(symlink, "config")

    def test_duplicate_effective_members_are_rejected(self):
        members = read_members(synthetic_tar(extra_members=((SAFE_MEMBER, b"second"),)))
        self.assertEqual([member.name for member in members], [SAFE_MEMBER, SAFE_MEMBER])
        seen = set()
        with self.assertRaises(restore.RestoreError):
            restore.mark_seen(seen, members[0].name)
            restore.mark_seen(seen, members[1].name)
        with self.assertRaises(restore.RestoreError):
            restore.mark_seen(seen, SAFE_MEMBER)

    def test_links_must_remain_in_their_assigned_volume(self):
        self.assertEqual(restore.link_target(ROOT, "dir/link", "symlink", "../file"), "file")
        for kind, target in (
            ("symlink", "../../outside"),
            ("symlink", "/absolute"),
            ("hardlink", "other-volume/_data/file"),
            ("hardlink", ROOT + "/../outside"),
        ):
            with self.subTest(kind=kind, target=target), self.assertRaises(restore.RestoreError):
                restore.link_target(ROOT, "dir/link", kind, target)

    def test_truncated_member_stream_fails_closed(self):
        archive = tarfile.open(
            fileobj=io.BytesIO(synthetic_tar(payload=b"abc", header_size=8, truncate_body=True, terminate=False)),
            mode="r|",
        )
        try:
            member = archive.next()
            with tempfile.TemporaryFile("w+b") as destination:
                with self.assertRaises((restore.RestoreError, tarfile.TarError)):
                    restore.stream_file(archive, member, destination.fileno())
        finally:
            archive.close()

    def test_incomplete_tar_header_fails_closed(self):
        with self.assertRaises(tarfile.TarError):
            archive = tarfile.open(fileobj=io.BytesIO(b"partial-header"), mode="r|")
            try:
                archive.next()
            finally:
                archive.close()

    def test_nonempty_destination_is_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "preexisting").write_bytes(b"must remain")
            spec = {"name": "synthetic", "logical": "synthetic"}
            with mock.patch.object(restore, "VOLUMES", {"archive/_data": spec}), mock.patch.object(
                restore, "volume_mountpoint", return_value=str(root)
            ), mock.patch.object(
                restore,
                "pin_volume_roots",
                return_value=({"archive/_data": 1}, []),
            ), mock.patch.object(
                restore,
                "verify_pinned_volume_roots",
                side_effect=lambda _mountpoints, _fds, expect_empty: (
                    restore.fail("target volume is not empty")
                    if expect_empty and any(root.iterdir()) else None
                ),
            ):
                with self.assertRaises(restore.RestoreError):
                    restore.verify_volume_set(True)
            self.assertEqual((root / "preexisting").read_bytes(), b"must remain")

    def test_partial_failure_marker_prevents_replay(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)

            def fake_write_new(path, data, *_args):
                Path(path).write_bytes(data)

            def fake_atomic_json(path, value):
                temp = Path(str(path) + ".tmp")
                temp.write_bytes(restore.json_bytes(value))
                os.replace(temp, path)

            def fake_lock():
                return os.open(os.devnull, os.O_RDONLY)

            with (
                mock.patch.object(restore, "BASE", base),
                mock.patch.object(restore, "EVIDENCE", base / "evidence"),
                mock.patch.object(restore, "VOLUME_EVIDENCE", base / "evidence" / "volume-archive-attempt-02"),
                mock.patch.object(restore, "safe_project", return_value=None),
                mock.patch.object(restore, "lock", side_effect=fake_lock),
                mock.patch.object(restore, "verify_attempt_transition", return_value=None),
                mock.patch.object(restore, "verify_volume_set", return_value={}),
                mock.patch.object(restore, "pin_volume_roots", return_value=({}, [])),
                mock.patch.object(restore, "verify_pinned_volume_roots", return_value=None),
                mock.patch.object(restore, "volume_stream_byte_limit", return_value=1 << 30),
                mock.patch.object(restore, "write_new", side_effect=fake_write_new),
                mock.patch.object(restore, "atomic_json", side_effect=fake_atomic_json),
                mock.patch.object(restore, "ensure_protected_dir", side_effect=OSError("synthetic failure")),
                mock.patch.object(
                    restore.sys,
                    "stdin",
                    types.SimpleNamespace(buffer=io.BytesIO(b"SHA256=" + b"0" * 64 + b"\n")),
                ),
            ):
                with self.assertRaises(OSError):
                    restore.stream_restore("volumes")
                marker = restore.markers("volumes")["in_progress"]
                self.assertEqual(json.loads(marker.read_text("utf-8"))["state"], "FAILED_INCOMPLETE")
                with self.assertRaises(restore.RestoreError):
                    restore.stream_restore("volumes")

    def test_in_progress_marker_blocks_parallel_stream_without_rewrite(self):
        with tempfile.TemporaryDirectory() as directory:
            with mock.patch.object(restore, "BASE", Path(directory)):
                marker = restore.markers("volumes")["in_progress"]
                marker.write_text('{"state":"IN_PROGRESS"}\n', encoding="utf-8")
                original = marker.read_bytes()
                with self.assertRaises(restore.RestoreError):
                    restore.refuse_existing_markers("volumes")
                self.assertEqual(marker.read_bytes(), original)

    def test_stream_failure_marks_incomplete_and_blocks_replay(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            evidence = base / "evidence"
            volume_evidence = evidence / "volume-archive-attempt-02"
            real_os_open = os.open

            def fake_write_new(path, data, *_args):
                Path(path).write_bytes(data)

            def fake_atomic_json(path, value):
                temp = Path(str(path) + ".tmp")
                temp.write_bytes(restore.json_bytes(value))
                os.replace(temp, path)

            def fake_lock():
                return real_os_open(os.devnull, os.O_RDONLY)

            def fake_ensure(path):
                Path(path).mkdir(parents=True, exist_ok=True)

            def fake_os_open(path, flags, *args, **kwargs):
                if os.fspath(path) == os.fspath(volume_evidence):
                    return real_os_open(os.devnull, os.O_RDONLY)
                return real_os_open(path, flags, *args, **kwargs)

            with ExitStack() as stack:
                patches = (
                    mock.patch.object(restore, "BASE", base),
                    mock.patch.object(restore, "EVIDENCE", evidence),
                    mock.patch.object(restore, "VOLUME_EVIDENCE", volume_evidence),
                    mock.patch.object(restore, "safe_project", return_value=None),
                    mock.patch.object(restore, "lock", side_effect=fake_lock),
                    mock.patch.object(restore, "verify_attempt_transition", return_value=None),
                    mock.patch.object(restore, "verify_volume_set", return_value={}),
                    mock.patch.object(restore, "pin_volume_roots", return_value=({}, [])),
                    mock.patch.object(restore, "verify_pinned_volume_roots", return_value=None),
                    mock.patch.object(restore, "volume_stream_byte_limit", return_value=1 << 30),
                    mock.patch.object(restore, "write_new", side_effect=fake_write_new),
                    mock.patch.object(restore, "atomic_json", side_effect=fake_atomic_json),
                    mock.patch.object(restore, "ensure_protected_dir", side_effect=fake_ensure),
                    mock.patch.object(restore.tarfile, "open", side_effect=tarfile.ReadError("synthetic")),
                    mock.patch.object(
                        restore.sys,
                        "stdin",
                        types.SimpleNamespace(buffer=io.BytesIO(b"SHA256=" + b"0" * 64 + b"\n")),
                    ),
                    mock.patch.object(restore.os, "open", side_effect=fake_os_open),
                    mock.patch.object(restore.os, "O_DIRECTORY", 0, create=True),
                    mock.patch.object(restore.os, "chown", return_value=None, create=True),
                    mock.patch.object(restore.os, "chmod", return_value=None),
                )
                for patch_context in patches:
                    stack.enter_context(patch_context)
                with self.assertRaises(tarfile.TarError):
                    restore.stream_restore("volumes")
                marker = restore.markers("volumes")["in_progress"]
                self.assertEqual(json.loads(marker.read_text("utf-8"))["state"], "FAILED_INCOMPLETE")
                with self.assertRaises(restore.RestoreError):
                    restore.stream_restore("volumes")

    def test_finalization_requires_explicit_owner_confirmation(self):
        with mock.patch.object(restore, "safe_project", return_value=None):
            with self.assertRaises(restore.RestoreError):
                restore.finalize("volumes", False)


if __name__ == "__main__":
    unittest.main()
