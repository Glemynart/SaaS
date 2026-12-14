"""Local unit tests for binary framing and sender failure handling."""

import hashlib
import io
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
if os.name == "nt":
    sys.modules.setdefault("fcntl", types.ModuleType("fcntl"))
sys.dont_write_bytecode = True
import safe_restore_stream as restore  # noqa: E402
import binary_stream_sender as sender  # noqa: E402


class BinaryStreamSenderTests(unittest.TestCase):
    def test_digest_header_is_exact_ascii_lf_frame(self):
        digest = "0123456789abcdef" * 4
        self.assertEqual(sender.digest_header(digest), b"SHA256=" + digest.encode("ascii") + b"\n")

    def test_digest_header_rejects_noncanonical_values(self):
        for candidate in ("A" * 64, "0" * 63, "g" * 64, "0" * 64 + "\n"):
            with self.subTest(candidate=candidate), self.assertRaises(sender.SenderError):
                sender.digest_header(candidate)

    def test_write_all_handles_partial_binary_pipe_writes(self):
        class PartialSink:
            def __init__(self):
                self.data = bytearray()

            def write(self, value):
                part = bytes(value[:7])
                self.data.extend(part)
                return len(part)

        payload = bytes(range(256)) + b"\0\r\n\xff"
        sink = PartialSink()
        sender.write_all(sink, payload)
        self.assertEqual(bytes(sink.data), payload)

    def test_copy_binary_preserves_bytes_and_counts_through_eof(self):
        payload = bytes(range(256)) * 37 + b"\0\r\n\xff"
        destination = io.BytesIO()
        count = sender.copy_binary(io.BytesIO(payload), destination)
        self.assertEqual(count, len(payload))
        self.assertEqual(destination.getvalue(), payload)
        self.assertEqual(hashlib.sha256(destination.getvalue()).digest(), hashlib.sha256(payload).digest())

    def test_synthetic_payload_covers_full_byte_values_and_partial_tail(self):
        payload = sender.synthetic_bytes()
        self.assertEqual(len(payload), sender.SYNTHETIC_BYTES)
        self.assertEqual(payload[:256], bytes(range(256)))
        self.assertEqual(payload[-137:], bytes(range(137)))

    def test_remote_receiver_script_is_valid_and_uses_no_file_operations(self):
        payload = sender.synthetic_bytes(1024)
        digest = hashlib.sha256(payload).hexdigest()
        source = sender.synthetic_receiver_source(digest, len(payload))
        compile(source, "<synthetic-ssh-receiver>", "exec")
        self.assertNotIn("open(", source)
        self.assertNotIn("write_bytes", source)

    def test_sender_frame_is_accepted_by_effective_restore_digest_parser_to_eof(self):
        payload = sender.synthetic_bytes(2 * 65536 + 139)
        digest = hashlib.sha256(payload).hexdigest()
        framed = io.BytesIO(sender.digest_header(digest) + payload)
        expected = restore.read_stream_digest_header(framed)
        reader = restore.HashingReader(framed)
        actual = reader.drain()
        self.assertEqual(expected, digest)
        self.assertEqual(actual, digest)
        self.assertEqual(reader.byte_count, len(payload))
        self.assertTrue(reader.eof)

    def test_ciphertext_hash_mismatch_fails_before_spawning_a_process(self):
        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "ciphertext.synthetic"
            ciphertext.write_bytes(b"synthetic ciphertext")
            with mock.patch.object(sender.subprocess, "Popen") as popen:
                with self.assertRaisesRegex(sender.SenderError, "ciphertext SHA-256 mismatch"):
                    sender.send_to_remote_stream(
                        ssh_executable="ssh",
                        key_path=Path("synthetic-key"),
                        remote_command="synthetic receiver",
                        ciphertext_path=ciphertext,
                        expected_ciphertext_sha256="0" * 64,
                        expected_plaintext_sha256="1" * 64,
                        gpg_executable="gpg",
                    )
            popen.assert_not_called()

    def test_gpg_and_ssh_exit_codes_are_checked_independently(self):
        success = sender.successful_process_status(0, 0, 123)
        self.assertEqual(success["gpg_exit"], 0)
        self.assertEqual(success["ssh_exit"], 0)
        for gpg_code, ssh_code in ((1, 0), (0, 255), (1, 255)):
            with self.subTest(gpg_code=gpg_code, ssh_code=ssh_code):
                with self.assertRaisesRegex(
                    sender.SenderError,
                    rf"gpg_exit={gpg_code}, ssh_exit={ssh_code}",
                ):
                    sender.successful_process_status(gpg_code, ssh_code, 123)

    def test_preflight_failure_blocks_the_stream_sender(self):
        failure = sender.SenderError("remote preflight refused a one-shot attempt")
        with (
            mock.patch.object(sender.shutil, "which", return_value="ssh.exe"),
            mock.patch.object(sender, "run_preflight", side_effect=failure),
            mock.patch.object(sender, "send_to_remote_stream") as stream_sender,
        ):
            with self.assertRaises(sender.SenderError):
                sender.send_restore("volumes", Path("synthetic-key"), "gpg.exe")
        stream_sender.assert_not_called()

    def test_interrupted_ssh_closes_gpg_and_returns_uncertain_without_retry_or_finalize(self):
        class BrokenSink:
            def write(self, _value):
                raise BrokenPipeError("synthetic SSH receiver closed")

            def close(self):
                return None

        class FakeSSH:
            def __init__(self):
                self.stdin = BrokenSink()
                self.stdout = io.BytesIO()
                self.returncode = None

            def terminate(self):
                self.returncode = 255

            def communicate(self, timeout=None):
                return b"", b""

            def kill(self):
                self.returncode = -9

        class FakeGPG:
            def __init__(self):
                self.stdout = io.BytesIO(b"synthetic plaintext")
                self.returncode = None
                self.killed = False

            def terminate(self):
                return None

            def wait(self, timeout=None):
                if timeout is not None:
                    raise sender.subprocess.TimeoutExpired("gpg", timeout)
                self.returncode = -9
                return self.returncode

            def kill(self):
                self.killed = True

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "ciphertext.synthetic"
            ciphertext.write_bytes(b"encrypted test bytes")
            ssh = FakeSSH()
            gpg = FakeGPG()
            with mock.patch.object(sender.subprocess, "Popen", side_effect=(ssh, gpg)) as popen:
                with self.assertRaisesRegex(sender.SenderError, "do not retry or finalize"):
                    sender.send_to_remote_stream(
                        ssh_executable="ssh.exe",
                        key_path=Path("synthetic-key"),
                        remote_command="sudo -n fixed-stream-launcher",
                        ciphertext_path=ciphertext,
                        expected_ciphertext_sha256=hashlib.sha256(b"encrypted test bytes").hexdigest(),
                        expected_plaintext_sha256="1" * 64,
                        gpg_executable="gpg.exe",
                    )
            self.assertEqual(popen.call_count, 2)
            self.assertIn("fixed-stream-launcher", popen.call_args_list[0].args[0][-1])
            self.assertFalse(any("finalize" in str(call.args[0]) for call in popen.call_args_list))
            self.assertTrue(gpg.killed)

    def test_gpg_start_failure_reaps_ssh_with_a_bounded_wait(self):
        class FakeSSH:
            def __init__(self):
                self.stdin = io.BytesIO()
                self.stdout = io.BytesIO()
                self.returncode = None
                self.terminated = False

            def terminate(self):
                self.terminated = True
                self.returncode = 255

            def communicate(self, timeout=None):
                self.timeout = timeout
                return b"", b""

            def kill(self):
                self.returncode = -9

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "ciphertext.synthetic"
            ciphertext.write_bytes(b"encrypted test bytes")
            ssh = FakeSSH()
            with mock.patch.object(
                sender.subprocess,
                "Popen",
                side_effect=(ssh, OSError("synthetic GPG launch failure")),
            ) as popen:
                with self.assertRaisesRegex(sender.SenderError, "GPG process could not be started"):
                    sender.send_to_remote_stream(
                        ssh_executable="ssh.exe",
                        key_path=Path("synthetic-key"),
                        remote_command="sudo -n fixed-stream-launcher",
                        ciphertext_path=ciphertext,
                        expected_ciphertext_sha256=hashlib.sha256(b"encrypted test bytes").hexdigest(),
                        expected_plaintext_sha256="1" * 64,
                        gpg_executable="gpg.exe",
                    )
            self.assertEqual(popen.call_count, 2)
            self.assertTrue(ssh.terminated)
            self.assertEqual(ssh.timeout, 15)


if __name__ == "__main__":
    unittest.main()
