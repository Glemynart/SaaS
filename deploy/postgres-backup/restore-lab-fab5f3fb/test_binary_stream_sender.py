"""Local unit tests for binary framing and sender failure handling."""

import hashlib
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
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


if __name__ == "__main__":
    unittest.main()
