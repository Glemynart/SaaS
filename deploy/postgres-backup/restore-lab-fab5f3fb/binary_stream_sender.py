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
import json
import re
import shlex
import shutil
import subprocess
import sys
from pathlib import Path
from typing import BinaryIO


HOST = "ubuntu@157.137.228.201"
TARGET_SHA = "fab5f3fb97ce7f5ace03c2e53ea46b62f3d5e542"
CHUNK_SIZE = 1024 * 1024
SYNTHETIC_BYTES = 2 * 1024 * 1024 + 137
SHA256_HEX = re.compile(r"[0-9a-f]{64}\Z")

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


def synthetic_receiver_source(expected_sha256: str, expected_size: int) -> str:
    """Receiver verifies exact deterministic bytes and EOF without file writes."""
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
raise SystemExit(0 if result["state"] == "SYNTHETIC_RECEIVE_OK" else 22)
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


def io_bytes(data: bytes) -> BinaryIO:
    # Local synthetic data is kept in memory only and never written to a file.
    import io

    return io.BytesIO(data)


def send_to_remote_stream(
    *,
    ssh_executable: str,
    key_path: Path,
    remote_command: str,
    ciphertext_path: Path,
    expected_ciphertext_sha256: str,
    expected_plaintext_sha256: str,
    gpg_executable: str,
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
                stderr=subprocess.DEVNULL,
                bufsize=0,
            )
        except OSError as exc:
            raise SenderError("SSH stream process could not be started") from exc
        try:
            gpg = subprocess.Popen(
                [gpg_executable, "--output", "-", "--decrypt", "-"],
                stdin=ciphertext,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                bufsize=0,
            )
        except OSError as exc:
            try:
                ssh.terminate()
            except OSError:
                pass
            try:
                ssh.communicate(timeout=15)
            except subprocess.TimeoutExpired:
                ssh.kill()
                ssh.communicate()
            raise SenderError("GPG process could not be started; SSH stream was closed") from exc

        bytes_streamed = 0
        stream_error: Exception | None = None
        try:
            assert ssh.stdin is not None and gpg.stdout is not None
            write_all(ssh.stdin, digest_header(expected_plaintext_sha256))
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

        if stream_error is not None:
            try:
                gpg.terminate()
            except OSError:
                pass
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
                ssh.communicate(timeout=15)
            except subprocess.TimeoutExpired:
                ssh.kill()
                ssh.communicate()
            raise SenderError(
                f"stream outcome uncertain (gpg_exit={gpg_returncode}, ssh_exit={ssh.returncode}, "
                f"bytes_streamed={bytes_streamed}); do not retry or finalize"
            )
        try:
            stdout, _ = ssh.communicate(timeout=300)
        except subprocess.TimeoutExpired:
            ssh.kill()
            ssh.communicate()
            ssh_returncode = ssh.returncode
            raise SenderError(
                f"stream outcome uncertain (gpg_exit={gpg_returncode}, ssh_exit={ssh_returncode}); do not retry or finalize"
            )
        ssh_returncode = ssh.returncode
        if stream_error is not None:
            raise SenderError(
                f"stream failed or is uncertain (gpg_exit={gpg_returncode}, ssh_exit={ssh_returncode}, bytes_streamed={bytes_streamed}); do not retry or finalize"
            ) from stream_error
        result = successful_process_status(gpg_returncode, ssh_returncode, bytes_streamed)
        if b"TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started." not in stdout:
            raise SenderError(
                "remote stream did not confirm its awaiting-owner state; do not retry or finalize"
            )
        result["remote_state"] = "AWAITING_OWNER_GPG_CONFIRMATION"
        return result


def send_restore(kind: str, key_path: Path, gpg_executable: str) -> dict[str, object]:
    config = STREAMS[kind]
    ssh_executable = shutil.which("ssh")
    if not ssh_executable:
        raise SenderError("OpenSSH client was not found")
    run_preflight(ssh_executable, key_path, kind)
    return send_to_remote_stream(
        ssh_executable=ssh_executable,
        key_path=key_path,
        remote_command=f"sudo -n {config['stream']}",
        ciphertext_path=config["ciphertext"],
        expected_ciphertext_sha256=config["ciphertext_sha256"],
        expected_plaintext_sha256=config["plaintext_sha256"],
        gpg_executable=gpg_executable,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("synthetic-ssh-test", "send-volumes", "send-config"))
    parser.add_argument("--ssh-key", required=True, type=Path)
    parser.add_argument("--gpg", default=shutil.which("gpg") or "gpg")
    args = parser.parse_args(argv)
    try:
        if args.action == "synthetic-ssh-test":
            ssh_executable = shutil.which("ssh")
            if not ssh_executable:
                raise SenderError("OpenSSH client was not found")
            result = run_synthetic_ssh_test(ssh_executable, args.ssh_key)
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
