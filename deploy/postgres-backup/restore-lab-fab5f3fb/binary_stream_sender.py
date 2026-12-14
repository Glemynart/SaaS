#!/usr/bin/env python3
"""Binary-only Windows sender for the fixed Dusema restore target.

Plaintext is streamed between GPG and SSH pipes and is never written to disk.
The sender never invokes a finalize launcher and never retries a transfer.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import itertools
import json
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import BinaryIO


HOST = "ubuntu@157.137.228.201"
TARGET_SHA = "fab5f3fb97ce7f5ace03c2e53ea46b62f3d5e542"
CHUNK_SIZE = 1024 * 1024
SYNTHETIC_BYTES = 2 * 1024 * 1024 + 137
SHA256_HEX = re.compile(r"[0-9a-f]{64}\Z")
MAX_PLAINTEXT_BYTES = 512 * 1024 * 1024
MAX_MEASUREMENT_BYTES = 32 * 1024 * 1024 * 1024

STREAMS = {
    "volumes": {
        "ciphertext": Path(r"E:\Dusema-Backups\VPS\dusema-dev-clean-demo-backup-20261212085612Z-44a38999.tar.gpg"),
        "ciphertext_sha256": "7c0e1d686599163bac3c3ec9d8881217ba88a25a6090ae5b907b02f1da4d3d7d",
        "plaintext_sha256": "9a1c709ba191f5411153780139353a025da4eaef31220a6d9b0cc93340fd9db3",
        "preflight": "/usr/local/sbin/dusema-restore-fab5f3fb-volumes-preflight",
        "stream": "/usr/local/sbin/dusema-restore-fab5f3fb-volumes-stream",
    },
    "config": {
        "ciphertext": Path(r"E:\Dusema-Backups\VPS\dusema-dev-clean-demo-config-20261212090412Z-44a38999.tar.gpg"),
        "ciphertext_sha256": "ead6f2945e4276c4afab6bd07c3edd636e5de5eef0827e6a5e2423d2fcc76ff2",
        "plaintext_sha256": "d7ccbc5462386fcf6567e8a83f151c045e8943315d8b27917175962b4566d499",
        "preflight": "/usr/local/sbin/dusema-restore-fab5f3fb-config-preflight",
        "stream": "/usr/local/sbin/dusema-restore-fab5f3fb-config-stream",
    },
}


class SenderError(RuntimeError):
    """Sanitized failure that never includes stream or credential content."""


class BoundedPipeCapture:
    """Drain a child pipe to EOF while retaining only a small in-memory prefix."""

    def __init__(self, stream: BinaryIO | None, maximum_bytes: int = 16 * 1024) -> None:
        self._stream = stream
        self._maximum_bytes = maximum_bytes
        self._captured = bytearray()
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._stream is None:
            return
        self._thread = threading.Thread(target=self._drain, daemon=True)
        self._thread.start()

    def _drain(self) -> None:
        assert self._stream is not None
        while True:
            try:
                block = self._stream.read(4096)
            except Exception:  # noqa: BLE001 - diagnostics must never escape the drain thread
                return
            if not block:
                return
            with self._lock:
                remaining = self._maximum_bytes - len(self._captured)
                if remaining > 0:
                    self._captured.extend(block[:remaining])

    def finish(self, timeout: float = 10) -> bytes:
        if self._thread is not None:
            self._thread.join(timeout)
            if self._thread.is_alive():
                with self._lock:
                    return bytes(self._captured)
        with self._lock:
            return bytes(self._captured)

    def close_if_idle(self) -> bool:
        """Close only after the reader has exited; closing a busy pipe may block."""
        if self._thread is not None and self._thread.is_alive():
            return False
        if self._stream is not None:
            try:
                self._stream.close()
            except OSError:
                return False
        return True


def classify_diagnostic(process: str, diagnostic: bytes) -> str:
    """Map child diagnostics to a small safe vocabulary without echoing stderr."""
    message = diagnostic.decode("utf-8", "replace").casefold()
    if not message.strip():
        return "unavailable"
    if process == "gpg":
        if "no secret key" in message:
            return "no_secret_key"
        pinentry_failed = "pinentry" in message and any(
            word in message for word in ("not found", "unavailable", "failed", "error")
        )
        if "no pinentry" in message or pinentry_failed:
            return "pinentry_unavailable"
        if any(text in message for text in ("bad passphrase", "bad secret key", "passphrase is incorrect")):
            return "key_unlock_failed"
        if any(
            text in message
            for text in (
                "cannot connect to the agent",
                "can't connect to the agent",
                "agent is not available",
                "no agent running",
            )
        ):
            return "gpg_agent_unavailable"
        if any(text in message for text in ("no valid openpgp data", "invalid packet", "invalid armor")):
            return "invalid_or_unsupported_ciphertext"
        if "decryption failed" in message:
            return "decryption_failed"
        return "unclassified"
    if process == "ssh":
        if "permission denied" in message or "no supported authentication methods" in message:
            return "ssh_authentication_failed"
        if any(text in message for text in ("host key verification failed", "remote host identification has changed")):
            return "ssh_host_identity_verification_failed"
        if any(
            text in message
            for text in (
                "connection timed out",
                "connection refused",
                "no route to host",
                "could not resolve hostname",
                "name or service not known",
            )
        ):
            return "ssh_connection_failed"
        if "a password is required" in message or "not in the sudoers" in message:
            return "remote_authorization_failed"
        if "synthetic_receive_fail" in message:
            return "remote_receiver_rejected_stream"
        if any(text in message for text in ("restore refused", "stream digest", "attempt state", "do not start services")):
            return "remote_restore_refusal"
        return "unclassified"
    return "unclassified"


def child_wait_error(
    gpg_returncode: int,
    ssh_returncode: int,
    header_bytes_sent: int,
    bytes_streamed: int,
    gpg_error: str,
    ssh_error: str,
) -> SenderError:
    return SenderError(
        f"stream failed or is uncertain (gpg_exit={gpg_returncode}, ssh_exit={ssh_returncode}, "
        f"header_bytes_sent={header_bytes_sent}, bytes_streamed={bytes_streamed}, "
        f"gpg_error={gpg_error}, ssh_error={ssh_error}); "
        "do not retry or finalize"
    )


def sha256_file(stream: BinaryIO) -> str:
    """Hash a blocking binary file handle without creating a plaintext copy."""
    return hashlib.file_digest(stream, "sha256").hexdigest()


def digest_header(expected_sha256: str) -> bytes:
    if not SHA256_HEX.fullmatch(expected_sha256):
        raise SenderError("expected stream digest is not a lowercase SHA-256 value")
    return b"SHA256=" + expected_sha256.encode("ascii") + b"\n"


def write_all(destination: BinaryIO, data: bytes) -> None:
    view = memoryview(data)
    while view:
        written = destination.write(view)
        if written is None or written <= 0:
            raise BrokenPipeError("binary pipe closed before the block was sent")
        view = view[written:]


def copy_binary(source: BinaryIO, destination: BinaryIO) -> int:
    """Copy bytes unchanged through pipes; return the byte count."""
    byte_count = 0
    while True:
        chunk = source.read(CHUNK_SIZE)
        if not chunk:
            return byte_count
        write_all(destination, chunk)
        byte_count += len(chunk)


def successful_process_status(gpg_returncode: int, ssh_returncode: int, bytes_streamed: int) -> dict[str, object]:
    """Keep the two process results explicit and reject either failure."""
    if gpg_returncode != 0 or ssh_returncode != 0:
        raise SenderError(
            f"stream failed or is uncertain (gpg_exit={gpg_returncode}, ssh_exit={ssh_returncode}, bytes_streamed={bytes_streamed}); do not retry or finalize"
        )
    return {
        "state": "STREAM_ACCEPTED_AWAITING_OWNER_CONFIRMATION",
        "gpg_exit": gpg_returncode,
        "ssh_exit": ssh_returncode,
        "bytes_streamed": bytes_streamed,
    }


def ssh_base_args(ssh_executable: str, key_path: Path) -> list[str]:
    return [
        ssh_executable,
        "-T",
        "-i",
        str(key_path),
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "ConnectTimeout=20",
        HOST,
    ]


def run_preflight(ssh_executable: str, key_path: Path, kind: str) -> None:
    """Require the remote one-shot preflight to say READY before starting GPG."""
    command = STREAMS[kind]["preflight"]
    try:
        completed = subprocess.run(
            ssh_base_args(ssh_executable, key_path) + [f"sudo -n {command}"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=False,
            timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise SenderError("remote preflight could not be completed; GPG was not started") from exc
    first_line = completed.stdout.splitlines()[0] if completed.stdout else b""
    prefix = b"READY_FOR_RESTORE "
    if completed.returncode != 0 or not first_line.startswith(prefix):
        raise SenderError(
            f"remote preflight did not authorize a new attempt (ssh_exit={completed.returncode}); GPG was not started"
        )
    try:
        state = json.loads(first_line[len(prefix):])
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise SenderError("remote preflight response was malformed; GPG was not started") from exc
    if state.get("state") != "READY_FOR_RESTORE" or state.get("kind") != kind or state.get("target_sha") != TARGET_SHA:
        raise SenderError("remote preflight identity did not match this fixed restore target; GPG was not started")


def remote_python_command(source: str) -> str:
    """Quote a fixed Python receiver for the remote POSIX shell."""
    encoded = base64.b64encode(source.encode("utf-8")).decode("ascii")
    code = f'import base64;exec(base64.b64decode("{encoded}"))'
    return " ".join(shlex.quote(value) for value in ("/usr/bin/python3", "-I", "-S", "-c", code))


def synthetic_receiver_source(expected_sha256: str, expected_size: int, *, emit_sender_confirmation: bool = False) -> str:
    """Receiver verifies exact deterministic bytes and EOF without file writes."""
    confirmation = '''
if result["state"] == "SYNTHETIC_RECEIVE_OK": print("TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started.")
''' if emit_sender_confirmation else ""
    return f'''import hashlib,json,os,sys
expected_sha={expected_sha256!r}
expected_size={expected_size}
nonprivileged=(os.geteuid() != 0)
if not nonprivileged:
    print("SYNTHETIC_RECEIVE_FAIL privilege", file=sys.stdout, flush=True)
    raise SystemExit(20)
header=sys.stdin.buffer.readline(74)
expected_header=("SHA256="+expected_sha+"\\n").encode("ascii")
if header != expected_header:
    print("SYNTHETIC_RECEIVE_FAIL header", file=sys.stdout, flush=True)
    raise SystemExit(21)
digest=hashlib.sha256()
count=0
valid=True
while True:
    block=sys.stdin.buffer.read(65536)
    if not block:
        break
    digest.update(block)
    if block != bytes((index & 255 for index in range(count, count + len(block)))):
        valid=False
    count += len(block)
actual=digest.hexdigest()
result={{"state":"SYNTHETIC_RECEIVE_OK" if valid and count == expected_size and actual == expected_sha else "SYNTHETIC_RECEIVE_FAIL","nonprivileged":nonprivileged,"header_exact_lf":True,"bytewise_match":valid,"byte_count":count,"sha256_matches":actual == expected_sha,"eof":True}}
print(json.dumps(result, sort_keys=True, separators=(",", ":")))
{confirmation}raise SystemExit(0 if result["state"] == "SYNTHETIC_RECEIVE_OK" else 22)
'''


def synthetic_bytes(size: int = SYNTHETIC_BYTES) -> bytes:
    """Return deterministic binary test content including NUL, CR/LF and 0xff."""
    pattern = bytes(range(256))
    return (pattern * (size // len(pattern))) + pattern[:size % len(pattern)]


def run_synthetic_ssh_test(ssh_executable: str, key_path: Path) -> dict[str, object]:
    payload = synthetic_bytes()
    expected_digest = hashlib.sha256(payload).hexdigest()
    receiver = remote_python_command(synthetic_receiver_source(expected_digest, len(payload)))
    args = ssh_base_args(ssh_executable, key_path) + [receiver]
    try:
        process = subprocess.Popen(
            args,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            bufsize=0,
        )
    except OSError as exc:
        raise SenderError("SSH synthetic receiver could not be started") from exc

    byte_count = 0
    stream_error: Exception | None = None
    try:
        assert process.stdin is not None
        write_all(process.stdin, digest_header(expected_digest))
        byte_count = copy_binary(io_bytes(payload), process.stdin)
    except Exception as exc:  # noqa: BLE001 - sanitize transport errors, never include bytes
        stream_error = exc
        try:
            process.terminate()
        except OSError:
            pass
    finally:
        if process.stdin is not None:
            try:
                process.stdin.close()
            except OSError:
                pass
            process.stdin = None
    try:
        stdout, _ = process.communicate(timeout=120)
    except subprocess.TimeoutExpired as exc:
        process.kill()
        process.communicate()
        raise SenderError("synthetic SSH receiver timed out; no remote files were written") from exc

    if stream_error is not None:
        raise SenderError(f"synthetic pipe failed (ssh_exit={process.returncode}); no remote files were written") from stream_error
    if process.returncode != 0:
        raise SenderError(f"synthetic receiver rejected the stream (ssh_exit={process.returncode})")
    try:
        result = json.loads(stdout.decode("utf-8").strip())
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise SenderError("synthetic receiver returned an invalid summary") from exc
    if (
        result.get("state") != "SYNTHETIC_RECEIVE_OK"
        or not result.get("nonprivileged")
        or result.get("byte_count") != len(payload)
        or not result.get("header_exact_lf")
        or not result.get("bytewise_match")
        or not result.get("sha256_matches")
        or not result.get("eof")
        or byte_count != len(payload)
    ):
        raise SenderError("synthetic end-to-end byte/header/EOF verification failed")
    return result


def run_synthetic_gpg_ssh_test(ssh_executable: str, key_path: Path, gpg_executable: str) -> dict[str, object]:
    """Exercise real GPG decryption and SSH framing with disposable synthetic data only."""
    resolved_gpg = shutil.which(gpg_executable)
    if not resolved_gpg:
        raise SenderError("the selected GPG executable could not be resolved")
    gpgconf_name = "gpgconf.exe" if Path(resolved_gpg).suffix.casefold() == ".exe" else "gpgconf"
    gpgconf_path = Path(resolved_gpg).with_name(gpgconf_name)
    if not gpgconf_path.is_file():
        raise SenderError("matching gpgconf was not found beside the selected GPG executable")
    gpgconf = str(gpgconf_path)

    with tempfile.TemporaryDirectory(prefix="dusema-gpg-ssh-synthetic-") as directory:
        root = Path(directory)
        home = root / "gnupg"
        empty_home = root / "empty-gnupg"
        home.mkdir(mode=0o700)
        empty_home.mkdir(mode=0o700)
        summary: dict[str, object] | None = None
        try:
            summary = _run_synthetic_gpg_ssh_case(
                ssh_executable=ssh_executable,
                key_path=key_path,
                gpg_executable=gpg_executable,
                root=root,
                home=home,
                empty_home=empty_home,
            )
        finally:
            cleanup_failed = False
            for isolated_home in (home, empty_home):
                try:
                    cleanup = subprocess.run(
                        [gpgconf, "--homedir", str(isolated_home), "--kill", "gpg-agent"],
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        check=False,
                        timeout=30,
                    )
                    cleanup_failed = cleanup_failed or cleanup.returncode != 0
                except (OSError, subprocess.TimeoutExpired):
                    cleanup_failed = True
            if cleanup_failed and sys.exc_info()[0] is None:
                raise SenderError("isolated synthetic GPG agent did not confirm shutdown")
        assert summary is not None
        return summary


def _run_synthetic_gpg_ssh_case(
    *,
    ssh_executable: str,
    key_path: Path,
    gpg_executable: str,
    root: Path,
    home: Path,
    empty_home: Path,
) -> dict[str, object]:
    payload = synthetic_bytes()
    plaintext_sha256 = hashlib.sha256(payload).hexdigest()
    ciphertext_path = root / "synthetic-ciphertext.gpg"
    base = [gpg_executable, "--homedir", str(home), "--batch", "--pinentry-mode", "loopback"]

    generated = subprocess.run(
        base
        + [
            "--passphrase",
            "",
            "--quick-generate-key",
            "Dusema Synthetic Restore Test <dusema-synthetic-invalid@example.invalid>",
            "rsa2048",
            "encr",
            "1d",
        ],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
        timeout=120,
    )
    if generated.returncode != 0:
        raise SenderError(
            "disposable synthetic GPG identity generation failed "
            f"(gpg_exit={generated.returncode}, gpg_error={classify_diagnostic('gpg', generated.stderr)})"
        )

    listed = subprocess.run(
        base + ["--with-colons", "--list-secret-keys"],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
        timeout=30,
    )
    fingerprints = []
    for record in listed.stdout.decode("ascii", "replace").splitlines():
        fields = record.split(":")
        if fields[0] == "fpr" and len(fields) > 9:
            fingerprints.append(fields[9])
    if listed.returncode != 0 or not fingerprints:
        raise SenderError(
            "disposable synthetic GPG identity could not be verified "
            f"(gpg_exit={listed.returncode}, gpg_error={classify_diagnostic('gpg', listed.stderr)})"
        )

    encrypted = subprocess.run(
        base
        + [
            "--trust-model",
            "always",
            "--recipient",
            fingerprints[0],
            "--output",
            "-",
            "--encrypt",
        ],
        input=payload,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
        timeout=60,
    )
    if encrypted.returncode != 0 or not encrypted.stdout:
        raise SenderError(
            "synthetic GPG ciphertext generation failed "
            f"(gpg_exit={encrypted.returncode}, gpg_error={classify_diagnostic('gpg', encrypted.stderr)})"
        )
    ciphertext_path.write_bytes(encrypted.stdout)
    ciphertext_sha256 = hashlib.sha256(encrypted.stdout).hexdigest()
    receiver = remote_python_command(synthetic_receiver_source(plaintext_sha256, len(payload), emit_sender_confirmation=True))

    success = send_to_remote_stream(
        ssh_executable=ssh_executable,
        key_path=key_path,
        remote_command=receiver,
        ciphertext_path=ciphertext_path,
        expected_ciphertext_sha256=ciphertext_sha256,
        expected_plaintext_sha256=plaintext_sha256,
        gpg_executable=gpg_executable,
        synthetic_gpg_homedir=home,
    )

    try:
        send_to_remote_stream(
            ssh_executable=ssh_executable,
            key_path=key_path,
            remote_command=receiver,
            ciphertext_path=ciphertext_path,
            expected_ciphertext_sha256=ciphertext_sha256,
            expected_plaintext_sha256=plaintext_sha256,
            gpg_executable=gpg_executable,
            synthetic_gpg_homedir=empty_home,
        )
    except SenderError as exc:
        failure = str(exc)
        if "gpg_error=no_secret_key" not in failure or "ssh_error=remote_receiver_rejected_stream" not in failure:
            raise SenderError("synthetic GPG failure-path diagnostics were incomplete") from exc
    else:
        raise SenderError("synthetic missing-key case unexpectedly succeeded")

    return {
        "state": "SYNTHETIC_GPG_SSH_TEST_PASSED",
        "success_gpg_exit": success["gpg_exit"],
        "success_ssh_exit": success["ssh_exit"],
        "header_bytes": success["header_bytes_sent"],
        "plaintext_bytes": success["bytes_streamed"],
        "remote_state": success["remote_state"],
        "failure_gpg_error": "no_secret_key",
        "failure_ssh_error": "remote_receiver_rejected_stream",
        "synthetic_identity_removed": True,
        "isolated_gpg_agent_stopped": True,
        "plaintext_persisted": False,
        "remote_files_written": False,
        "restore_launcher_invoked": False,
    }


def io_bytes(data: bytes) -> BinaryIO:
    # Local synthetic data is kept in memory only and never written to a file.
    import io

    return io.BytesIO(data)


def prepare_backup(ciphertext_path: Path, ciphertext_sha256: str, plaintext_sha256: str,
                   gpg_executable: str, timeout: float = 300) -> list[bytes]:
    """Validate and decrypt locally with a fixed memory limit, before any SSH process."""
    result, _ = _read_local_backup(ciphertext_path, ciphertext_sha256, plaintext_sha256,
                                   gpg_executable, timeout, MAX_PLAINTEXT_BYTES, True)
    return result


def measure_backup(ciphertext_path: Path, ciphertext_sha256: str, plaintext_sha256: str,
                   gpg_executable: str, timeout: float = 300) -> int:
    """Count and authenticate the local stream without retaining the plaintext."""
    _, count = _read_local_backup(ciphertext_path, ciphertext_sha256, plaintext_sha256,
                                  gpg_executable, timeout, MAX_MEASUREMENT_BYTES, False)
    return count


_PREPARED_PROOF = object()


class PreparedBackup:
    """A verified in-memory archive with explicit identity and a one-use buffer."""

    def __init__(self, payload: list[bytes] | bytearray, digest: str, identity: str, *, _proof: object) -> None:
        if (_proof is not _PREPARED_PROOF or identity not in STREAMS or
                digest != STREAMS[identity]["plaintext_sha256"]):
            raise SenderError("prepared archive identity does not match the fixed restore target")
        # The real preparation already yields immutable blocks; do not duplicate the archive.
        self._payload = tuple(payload) if isinstance(payload, list) else tuple(
            bytes(payload[offset:offset + CHUNK_SIZE]) for offset in range(0, len(payload), CHUNK_SIZE)
        )
        payload.clear()
        self._digest = digest
        self._identity = identity
        self._length = sum(map(len, self._payload))
        self._claimed = False
        self._claim_lock = threading.Lock()

    @property
    def digest(self) -> str:
        return self._digest

    @property
    def identity(self) -> str:
        return self._identity

    @property
    def length(self) -> int:
        return self._length

    def claim(self) -> None:
        with self._claim_lock:
            if self._claimed:
                raise SenderError("prepared archive already consumed; SSH was not started")
            self._claimed = True

    def verify(self) -> None:
        hasher = hashlib.sha256()
        for block in self._payload:
            if type(block) is not bytes:
                raise SenderError("prepared archive integrity check failed; SSH was not started")
            hasher.update(block)
        if (not self._payload or sum(map(len, self._payload)) != self.length or
                not hmac.compare_digest(hasher.hexdigest(), self.digest)):
            raise SenderError("prepared archive integrity check failed; SSH was not started")

    def release(self) -> None:
        self._payload = ()


def prepare_restore(kind: str, gpg_executable: str) -> PreparedBackup:
    """Prepare a fixed restore artifact without opening SSH."""
    if kind not in STREAMS:
        raise SenderError("unknown restore identity")
    config = STREAMS[kind]
    payload = prepare_backup(config["ciphertext"], config["ciphertext_sha256"],
                             config["plaintext_sha256"], gpg_executable)
    return PreparedBackup(payload, config["plaintext_sha256"], kind, _proof=_PREPARED_PROOF)


def transfer_prepared_backup(prepared: PreparedBackup, ssh_executable: str, key_path: Path,
                             timeout: float = 300) -> dict[str, object]:
    """Send a validated buffer once; the caller must separately finalize the restore."""
    if type(prepared) is not PreparedBackup:
        raise SenderError("a prepared backup is required; SSH was not started")
    prepared.claim()
    try:
        prepared.verify()
        payload = prepared._payload
        identity, digest, length = prepared.identity, prepared.digest, prepared.length
        run_preflight(ssh_executable, key_path, identity)
        # Verify again after preflight to prevent a modified buffer reaching the stream.
        prepared.verify()
        if (prepared._payload is not payload or prepared.identity != identity or
                prepared.digest != digest or prepared.length != length):
            raise SenderError("prepared archive changed before transfer; SSH was not started")
        command = f"sudo -n {STREAMS[identity]['stream']}"
        ssh = subprocess.Popen(ssh_base_args(ssh_executable, key_path) + [command],
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, bufsize=0)
    except BaseException:
        prepared.release()
        raise
    output = BoundedPipeCapture(ssh.stdout)
    errors = BoundedPipeCapture(ssh.stderr)
    output.start()
    errors.start()
    written = [0, 0]
    failures: list[str] = []

    def write_payload() -> None:
        try:
            assert ssh.stdin is not None
            for index, block in itertools.chain(((0, digest_header(digest)),), ((1, part) for part in payload)):
                view = memoryview(block)
                while view:
                    n = ssh.stdin.write(view[:CHUNK_SIZE])
                    if n is None or n <= 0:
                        raise BrokenPipeError("stream closed")
                    written[index] += n
                    view = view[n:]
        except Exception:
            failures.append("write failed")
        finally:
            if ssh.stdin is not None:
                try:
                    ssh.stdin.close()
                except OSError:
                    pass

    writer = threading.Thread(target=write_payload, daemon=True)
    writer.start()
    try:
        try:
            code = ssh.wait(timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            ssh.kill()
            ssh.wait()
            raise SenderError(f"stream timed out (header_bytes_sent={written[0]}, bytes_streamed={written[1]}); do not retry or finalize") from exc
        writer.join(timeout=10)
        stdout = output.finish()
        category = classify_diagnostic("ssh", errors.finish() + b"\n" + stdout)
        marker = b"TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started."
        if writer.is_alive() or failures or code != 0 or written != [len(digest_header(digest)), length] or marker not in stdout:
            raise SenderError(f"stream failed or is uncertain (ssh_exit={code}, header_bytes_sent={written[0]}, bytes_streamed={written[1]}, ssh_error={category}); do not retry or finalize")
        try:
            prepared.verify()
        except SenderError as exc:
            raise SenderError("prepared archive changed during transfer; outcome uncertain; do not retry or finalize") from exc
        return {"state": "STREAM_ACCEPTED_AWAITING_OWNER_CONFIRMATION", "ssh_exit": code,
                "bytes_streamed": written[1], "remote_state": "AWAITING_OWNER_GPG_CONFIRMATION"}
    finally:
        if writer.is_alive():
            try:
                ssh.kill()
            except OSError:
                pass
            writer.join(timeout=10)
        if ssh.poll() is None:
            try:
                ssh.kill()
                ssh.wait(timeout=10)
            except (OSError, subprocess.TimeoutExpired):
                pass
        output.finish(timeout=10)
        errors.finish(timeout=10)
        output.close_if_idle()
        errors.close_if_idle()
        if not writer.is_alive():
            prepared.release()


def _read_local_backup(ciphertext_path: Path, ciphertext_sha256: str, plaintext_sha256: str,
                       gpg_executable: str, timeout: float, limit: int,
                       retain: bool) -> tuple[list[bytes], int]:
    deadline = time.monotonic() + timeout
    with ciphertext_path.open("rb") as ciphertext:
        cipher_digest = hashlib.sha256()
        while True:
            if time.monotonic() >= deadline:
                raise SenderError("ciphertext hash timed out; GPG and SSH were not started")
            block = ciphertext.read(CHUNK_SIZE)
            if not block:
                break
            cipher_digest.update(block)
        if time.monotonic() >= deadline:
            raise SenderError("ciphertext hash timed out; GPG and SSH were not started")
        if not hmac.compare_digest(cipher_digest.hexdigest(), ciphertext_sha256):
            raise SenderError("ciphertext SHA-256 mismatch; GPG and SSH were not started")
        ciphertext.seek(0)
        try:
            child = subprocess.Popen([gpg_executable, "--output", "-", "--decrypt", "-"],
                                     stdin=ciphertext, stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
        except OSError as exc:
            raise SenderError("GPG could not be started; SSH was not started") from exc
        diagnostics = BoundedPipeCapture(child.stderr)
        diagnostics.start()
        result: list[bytes] = []
        digest = hashlib.sha256()
        errors: list[str] = []
        count = 0

        def read_plaintext() -> None:
            nonlocal count
            try:
                assert child.stdout is not None
                while True:
                    block = child.stdout.read(CHUNK_SIZE)
                    if not block:
                        break
                    if count + len(block) > limit:
                        errors.append("plaintext exceeds configured limit")
                        child.kill()
                        break
                    count += len(block)
                    if retain:
                        result.append(block)
                    digest.update(block)
            except Exception:
                errors.append("plaintext read failed")

        reader = threading.Thread(target=read_plaintext, daemon=True)
        reader.start()
        try:
            try:
                code = child.wait(timeout=max(0, deadline - time.monotonic()))
            except BaseException:
                try:
                    child.kill()
                    child.wait(timeout=10)
                except (OSError, subprocess.TimeoutExpired):
                    pass
                raise
            reader.join(timeout=10)
            if reader.is_alive():
                raise SenderError("GPG output reader did not finish; SSH was not started")
            category = classify_diagnostic("gpg", diagnostics.finish())
            if errors or code != 0 or not count or not hmac.compare_digest(digest.hexdigest(), plaintext_sha256):
                raise SenderError(f"local preparation failed (gpg_exit={code}, gpg_error={category}); SSH was not started")
            return result, count
        finally:
            reader.join(timeout=10)
            diagnostics.finish(timeout=10)
            if not reader.is_alive() and child.stdout is not None and hasattr(child.stdout, "close"):
                try:
                    child.stdout.close()
                except OSError:
                    pass
            diagnostics.close_if_idle()


def send_to_remote_stream(
    *,
    ssh_executable: str,
    key_path: Path,
    remote_command: str,
    ciphertext_path: Path,
    expected_ciphertext_sha256: str,
    expected_plaintext_sha256: str,
    gpg_executable: str,
    synthetic_gpg_homedir: Path | None = None,
) -> dict[str, object]:
    """Run one protected ciphertext -> GPG -> SSH stream; never finalize/retry."""
    with ciphertext_path.open("rb") as ciphertext:
        actual_ciphertext_sha256 = sha256_file(ciphertext)
        if not hmac.compare_digest(actual_ciphertext_sha256, expected_ciphertext_sha256):
            raise SenderError("ciphertext SHA-256 mismatch; GPG and SSH were not started")
        ciphertext.seek(0)
        try:
            ssh = subprocess.Popen(
                ssh_base_args(ssh_executable, key_path) + [remote_command],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                bufsize=0,
            )
        except OSError as exc:
            raise SenderError("SSH stream process could not be started") from exc
        ssh_stdout_capture = BoundedPipeCapture(ssh.stdout)
        ssh_stderr_capture = BoundedPipeCapture(ssh.stderr)
        ssh_stdout_capture.start()
        ssh_stderr_capture.start()
        try:
            gpg_args = [gpg_executable]
            if synthetic_gpg_homedir is not None:
                gpg_args.extend(("--homedir", str(synthetic_gpg_homedir)))
            gpg_args.extend(("--output", "-", "--decrypt", "-"))
            gpg = subprocess.Popen(
                gpg_args,
                stdin=ciphertext,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                bufsize=0,
            )
        except OSError as exc:
            try:
                ssh.terminate()
            except OSError:
                pass
            try:
                ssh.wait(timeout=15)
            except subprocess.TimeoutExpired:
                ssh.kill()
                ssh.wait()
            ssh_output = ssh_stdout_capture.finish()
            ssh_error = classify_diagnostic("ssh", ssh_stderr_capture.finish() + b"\n" + ssh_output)
            raise SenderError(
                f"GPG process could not be started; SSH stream was closed (ssh_error={ssh_error})"
            ) from exc

        gpg_stderr_capture = BoundedPipeCapture(gpg.stderr)
        gpg_stderr_capture.start()

        bytes_streamed = 0
        header_bytes_sent = 0
        stream_error: Exception | None = None
        try:
            assert ssh.stdin is not None and gpg.stdout is not None
            header = digest_header(expected_plaintext_sha256)
            write_all(ssh.stdin, header)
            header_bytes_sent = len(header)
            bytes_streamed = copy_binary(gpg.stdout, ssh.stdin)
        except Exception as exc:  # noqa: BLE001 - do not expose pipe payload or stderr
            stream_error = exc
            for child in (gpg, ssh):
                try:
                    child.terminate()
                except OSError:
                    pass
        finally:
            if ssh.stdin is not None:
                try:
                    ssh.stdin.close()
                except OSError:
                    pass
                ssh.stdin = None
        try:
            gpg_returncode = gpg.wait(timeout=120)
        except subprocess.TimeoutExpired:
            try:
                gpg.kill()
            except OSError:
                pass
            gpg_returncode = gpg.wait()
            try:
                ssh.terminate()
            except OSError:
                pass
            try:
                ssh.wait(timeout=15)
            except subprocess.TimeoutExpired:
                ssh.kill()
                ssh.wait()
            gpg_error = classify_diagnostic("gpg", gpg_stderr_capture.finish())
            ssh_output = ssh_stdout_capture.finish()
            ssh_error = classify_diagnostic("ssh", ssh_stderr_capture.finish() + b"\n" + ssh_output)
            raise child_wait_error(
                gpg_returncode, ssh.returncode, header_bytes_sent, bytes_streamed, gpg_error, ssh_error
            )
        try:
            ssh_returncode = ssh.wait(timeout=300)
        except subprocess.TimeoutExpired:
            ssh.kill()
            ssh_returncode = ssh.wait()
            gpg_error = classify_diagnostic("gpg", gpg_stderr_capture.finish())
            ssh_output = ssh_stdout_capture.finish()
            ssh_error = classify_diagnostic("ssh", ssh_stderr_capture.finish() + b"\n" + ssh_output)
            raise child_wait_error(
                gpg_returncode, ssh_returncode, header_bytes_sent, bytes_streamed, gpg_error, ssh_error
            )
        gpg_error = classify_diagnostic("gpg", gpg_stderr_capture.finish())
        stdout = ssh_stdout_capture.finish()
        ssh_error = classify_diagnostic("ssh", ssh_stderr_capture.finish() + b"\n" + stdout)
        if stream_error is not None or gpg_returncode != 0 or ssh_returncode != 0:
            raise child_wait_error(
                gpg_returncode, ssh_returncode, header_bytes_sent, bytes_streamed, gpg_error, ssh_error
            ) from stream_error
        result = successful_process_status(gpg_returncode, ssh_returncode, bytes_streamed)
        result["header_bytes_sent"] = header_bytes_sent
        if b"TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started." not in stdout:
            raise SenderError(
                "remote stream did not confirm its awaiting-owner state; do not retry or finalize "
                f"(header_bytes_sent={header_bytes_sent}, bytes_streamed={bytes_streamed}, ssh_error={ssh_error})"
            )
        result["remote_state"] = "AWAITING_OWNER_GPG_CONFIRMATION"
        return result


def send_restore(kind: str, key_path: Path, gpg_executable: str) -> dict[str, object]:
    raise SenderError("remote restore disabled pending validated decoupled transfer; do not retry")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "action", choices=("synthetic-ssh-test", "synthetic-gpg-ssh-test", "measure-volumes", "measure-config", "send-volumes", "send-config")
    )
    parser.add_argument("--ssh-key", type=Path)
    parser.add_argument("--gpg", default=shutil.which("gpg") or "gpg")
    args = parser.parse_args(argv)
    try:
        if args.action in ("synthetic-ssh-test", "synthetic-gpg-ssh-test"):
            if args.ssh_key is None:
                raise SenderError("SSH key is required for synthetic SSH tests")
            ssh_executable = shutil.which("ssh")
            if not ssh_executable:
                raise SenderError("OpenSSH client was not found")
            if args.action == "synthetic-gpg-ssh-test":
                result = run_synthetic_gpg_ssh_test(ssh_executable, args.ssh_key, args.gpg)
            else:
                result = run_synthetic_ssh_test(ssh_executable, args.ssh_key)
        elif args.action.startswith("measure-"):
            kind = args.action.removeprefix("measure-")
            config = STREAMS[kind]
            count = measure_backup(config["ciphertext"], config["ciphertext_sha256"], config["plaintext_sha256"], args.gpg)
            result = {"state": "LOCAL_MEASUREMENT_VERIFIED", "plaintext_bytes": count, "sha256_verified": True}
        else:
            kind = "volumes" if args.action == "send-volumes" else "config"
            result = send_restore(kind, args.ssh_key, args.gpg)
    except SenderError as exc:
        print(f"BINARY_STREAM_ERROR: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, sort_keys=True, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
