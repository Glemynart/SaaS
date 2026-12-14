"""Local unit tests for binary framing and sender failure handling."""

import hashlib
import io
import os
import subprocess
import sys
import tempfile
import threading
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
    def test_local_process_blocked_write_timeout_reaps_process_and_writer(self):
        """Use a real local child which never reads stdin; no GPG, SSH or network."""
        payload = bytearray(b"x" * (4 * 1024 * 1024))
        digest = hashlib.sha256(payload).hexdigest()
        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        real_popen = subprocess.Popen
        children = []
        before = set(threading.enumerate())

        def launch(*args, **kwargs):
            child = real_popen([sys.executable, "-c", "import time; time.sleep(60)"], **kwargs)
            children.append(child)
            return child

        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ), mock.patch.object(sender.subprocess, "Popen", side_effect=launch):
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            with self.assertRaisesRegex(sender.SenderError, "do not retry or finalize"):
                sender.transfer_prepared_backup(prepared, "synthetic", Path("unused"), timeout=0.3)

        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].poll())
        self.assertTrue(all(pipe.closed for pipe in (children[0].stdin, children[0].stdout, children[0].stderr)))
        remaining = [thread for thread in threading.enumerate() if thread not in before and thread.is_alive()]
        self.assertEqual(remaining, [], "transfer left live reader or writer threads")

    def test_local_process_cancellation_reaps_process_and_writer(self):
        """Inject cancellation while a real local child is blocked on stdin."""
        payload = bytearray(b"x" * (4 * 1024 * 1024))
        digest = hashlib.sha256(payload).hexdigest()
        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        real_popen = subprocess.Popen
        children = []
        before = set(threading.enumerate())

        def launch(*args, **kwargs):
            child = real_popen([sys.executable, "-c", "import time; time.sleep(60)"], **kwargs)
            children.append(child)
            real_wait = child.wait
            interrupted = False

            def interrupt_once(timeout=None):
                nonlocal interrupted
                if not interrupted:
                    interrupted = True
                    raise KeyboardInterrupt()
                return real_wait(timeout=timeout)

            child.wait = interrupt_once
            return child

        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ), mock.patch.object(sender.subprocess, "Popen", side_effect=launch):
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            with self.assertRaises(KeyboardInterrupt):
                sender.transfer_prepared_backup(prepared, "synthetic", Path("unused"), timeout=1)

        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].poll())
        self.assertTrue(all(pipe.closed for pipe in (children[0].stdin, children[0].stdout, children[0].stderr)))
        remaining = [thread for thread in threading.enumerate() if thread not in before and thread.is_alive()]
        self.assertEqual(remaining, [], "cancellation left live reader or writer threads")

    def test_prepared_backup_owns_immutable_content_and_metadata(self):
        original = bytearray(b"synthetic")
        digest = hashlib.sha256(original).hexdigest()
        with mock.patch.dict(sender.STREAMS, {"volumes": {"plaintext_sha256": digest}}):
            prepared = sender.PreparedBackup(original, digest, "volumes", _proof=sender._PREPARED_PROOF)
            original.extend(b"different")
            prepared.verify()
            for field, replacement in (("digest", "0" * 64), ("identity", "config"), ("length", 1)):
                with self.subTest(field=field), self.assertRaises((AttributeError, TypeError)):
                    setattr(prepared, field, replacement)

    def test_consumed_payload_cannot_be_reused_or_initiate_preflight(self):
        payload = bytearray(b"synthetic")
        digest = hashlib.sha256(payload).hexdigest()
        with mock.patch.dict(sender.STREAMS, {"volumes": {"plaintext_sha256": digest}}):
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            prepared.release()
            with mock.patch.object(sender, "run_preflight") as preflight, mock.patch.object(
                sender.subprocess, "Popen"
            ) as popen:
                with self.assertRaises(sender.SenderError):
                    sender.transfer_prepared_backup(prepared, "ssh", Path("synthetic-key"))
                preflight.assert_not_called()
                popen.assert_not_called()

    def test_only_one_concurrent_claim_succeeds(self):
        payload = bytearray(b"synthetic")
        digest = hashlib.sha256(payload).hexdigest()
        with mock.patch.dict(sender.STREAMS, {"volumes": {"plaintext_sha256": digest}}):
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            barrier = threading.Barrier(3)
            results = []

            def claim():
                barrier.wait()
                try:
                    prepared.claim()
                    results.append("claimed")
                except sender.SenderError:
                    results.append("rejected")

            threads = [threading.Thread(target=claim) for _ in range(2)]
            for thread in threads:
                thread.start()
            barrier.wait()
            for thread in threads:
                thread.join(2)
                self.assertFalse(thread.is_alive())
            self.assertCountEqual(results, ["claimed", "rejected"])

    def test_prepared_transfer_sends_exact_frame_and_releases_buffer(self):
        payload = bytearray(b"synthetic\x00\xff")
        digest = hashlib.sha256(payload).hexdigest()
        saved = bytearray()
        closed = threading.Event()

        class Sink:
            def write(self, value):
                saved.extend(value)
                return len(value)

            def close(self):
                closed.set()

        class FakeSSH:
            def __init__(self):
                self.stdin = Sink()
                self.stdout = io.BytesIO(b"TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started.")
                self.stderr = io.BytesIO()

            def wait(self, timeout=None):
                if not closed.wait(2):
                    raise sender.subprocess.TimeoutExpired("ssh", timeout)
                return 0

            def kill(self):
                closed.set()

            def poll(self):
                return 0 if closed.is_set() else None

        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ) as preflight, mock.patch.object(sender.subprocess, "Popen", return_value=FakeSSH()) as popen:
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            result = sender.transfer_prepared_backup(prepared, "ssh", Path("synthetic-key"))
        self.assertEqual(saved, sender.digest_header(digest) + b"synthetic\x00\xff")
        self.assertEqual(result["bytes_streamed"], len(b"synthetic\x00\xff"))
        self.assertEqual(result["remote_state"], "AWAITING_OWNER_GPG_CONFIRMATION")
        self.assertEqual(payload, bytearray())
        preflight.assert_called_once()
        self.assertEqual(popen.call_count, 1)
        self.assertEqual(popen.call_args.args[0][0], "ssh")

    def test_modified_prepared_metadata_never_opens_preflight_or_stream(self):
        payload = bytearray(b"synthetic")
        digest = hashlib.sha256(payload).hexdigest()
        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ) as preflight, mock.patch.object(sender.subprocess, "Popen") as popen:
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            with self.assertRaises((AttributeError, TypeError)):
                prepared.digest = "0" * 64
            preflight.assert_not_called()
            popen.assert_not_called()

    def test_partial_transfer_cannot_report_success_or_finalize(self):
        payload = bytearray(b"synthetic")
        digest = hashlib.sha256(payload).hexdigest()
        closed = threading.Event()
        class BrokenSink:
            def __init__(self):
                self.calls = 0

            def write(self, value):
                self.calls += 1
                if self.calls == 1:
                    return len(value)
                if self.calls == 2:
                    return 3
                raise BrokenPipeError("synthetic failure")

            def close(self):
                closed.set()

        class FakeSSH:
            def __init__(self):
                self.stdin = BrokenSink()
                self.stdout = io.BytesIO()
                self.stderr = io.BytesIO()

            def wait(self, timeout=None):
                closed.wait(2)
                return 1

            def kill(self):
                closed.set()

            def poll(self):
                return 1 if closed.is_set() else None

        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ), mock.patch.object(sender.subprocess, "Popen", return_value=FakeSSH()) as popen:
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            with self.assertRaisesRegex(sender.SenderError, "bytes_streamed=3.*do not retry or finalize"):
                sender.transfer_prepared_backup(prepared, "ssh", Path("synthetic-key"))
            self.assertFalse(any("finalize" in str(call) for call in popen.call_args_list))
        self.assertEqual(payload, bytearray())

    def test_blocked_write_times_out_kills_ssh_and_cannot_finalize(self):
        payload = bytearray(b"synthetic")
        digest = hashlib.sha256(payload).hexdigest()
        blocked = threading.Event()
        released = threading.Event()

        class BlockingSink:
            def write(self, value):
                blocked.set()
                released.wait(2)
                raise BrokenPipeError("synthetic interruption")

            def close(self):
                released.set()

        class FakeSSH:
            def __init__(self):
                self.stdin = BlockingSink()
                self.stdout = io.BytesIO()
                self.stderr = io.BytesIO()
                self.killed = False

            def wait(self, timeout=None):
                if not self.killed:
                    blocked.wait(2)
                    raise sender.subprocess.TimeoutExpired("ssh", timeout)
                return -9

            def kill(self):
                self.killed = True
                released.set()

            def poll(self):
                return -9 if self.killed else None

        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        child = FakeSSH()
        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ), mock.patch.object(sender.subprocess, "Popen", return_value=child):
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            with self.assertRaisesRegex(sender.SenderError, "timed out.*do not retry or finalize"):
                sender.transfer_prepared_backup(prepared, "ssh", Path("synthetic-key"), timeout=0.01)
        self.assertTrue(child.killed)
        self.assertEqual(payload, bytearray())

    def test_success_exit_without_remote_confirmation_is_uncertain(self):
        payload = bytearray(b"synthetic")
        digest = hashlib.sha256(payload).hexdigest()
        closed = threading.Event()

        class Sink:
            def write(self, value):
                return len(value)

            def close(self):
                closed.set()

        class FakeSSH:
            def __init__(self):
                self.stdin = Sink()
                self.stdout = io.BytesIO(b"unrelated output")
                self.stderr = io.BytesIO()

            def wait(self, timeout=None):
                closed.wait(2)
                return 0

            def poll(self):
                return 0

            def kill(self):
                closed.set()

        config = {"plaintext_sha256": digest, "stream": "/synthetic-only"}
        with mock.patch.dict(sender.STREAMS, {"volumes": config}), mock.patch.object(
            sender, "run_preflight"
        ), mock.patch.object(sender.subprocess, "Popen", return_value=FakeSSH()):
            prepared = sender.PreparedBackup(payload, digest, "volumes", _proof=sender._PREPARED_PROOF)
            with self.assertRaisesRegex(sender.SenderError, "uncertain.*do not retry or finalize"):
                sender.transfer_prepared_backup(prepared, "ssh", Path("synthetic-key"))
        self.assertEqual(payload, bytearray())

    def test_preparation_accepts_exact_limit_and_rejects_one_byte_more(self):
        class FakeGPG:
            def __init__(self):
                self.stdout = io.BytesIO(b"abcd")
                self.stderr = io.BytesIO()
                self.killed = False

            def wait(self, timeout=None):
                return 0

            def kill(self):
                self.killed = True

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "synthetic.gpg"
            ciphertext.write_bytes(b"cipher")
            cipher_hash = hashlib.sha256(b"cipher").hexdigest()
            plain_hash = hashlib.sha256(b"abcd").hexdigest()
            with mock.patch.object(sender, "MAX_PLAINTEXT_BYTES", 4), mock.patch.object(
                sender.subprocess, "Popen", return_value=FakeGPG()
            ) as popen:
                self.assertEqual(b"".join(sender.prepare_backup(ciphertext, cipher_hash, plain_hash, "gpg")), b"abcd")
                self.assertEqual(popen.call_count, 1)
            child = FakeGPG()
            with mock.patch.object(sender, "MAX_PLAINTEXT_BYTES", 3), mock.patch.object(
                sender.subprocess, "Popen", return_value=child
            ) as popen:
                with self.assertRaises(sender.SenderError):
                    sender.prepare_backup(ciphertext, cipher_hash, plain_hash, "gpg")
                self.assertTrue(child.killed)
                self.assertEqual(popen.call_count, 1)

    def test_preparation_timeout_or_cancellation_kills_child_and_never_starts_ssh(self):
        class BlockingOutput:
            def __init__(self, released):
                self.released = released

            def read(self, size):
                self.released.wait(2)
                return b""

            def close(self):
                self.released.set()

        class FakeGPG:
            def __init__(self, failure):
                self.released = threading.Event()
                self.stdout = BlockingOutput(self.released)
                self.stderr = io.BytesIO()
                self.failure = failure
                self.killed = False

            def wait(self, timeout=None):
                if timeout is not None and not self.killed:
                    raise self.failure
                return -9

            def kill(self):
                self.killed = True
                self.released.set()

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "synthetic.gpg"
            ciphertext.write_bytes(b"cipher")
            cipher_hash = hashlib.sha256(b"cipher").hexdigest()
            for failure in (sender.subprocess.TimeoutExpired("gpg", 0.01), KeyboardInterrupt()):
                child = FakeGPG(failure)
                with self.subTest(failure=type(failure).__name__), mock.patch.object(
                    sender.subprocess, "Popen", return_value=child
                ) as popen:
                    with self.assertRaises(type(failure)):
                        sender.prepare_backup(ciphertext, cipher_hash, "0" * 64, "gpg", timeout=0.01)
                    self.assertTrue(child.killed)
                    self.assertEqual(popen.call_count, 1)
                    self.assertEqual(popen.call_args.args[0][0], "gpg")

    def test_measurement_streams_without_retaining_and_enforces_its_own_limit(self):
        class FakeGPG:
            def __init__(self):
                self.stdout = io.BytesIO(b"abcd")
                self.stderr = io.BytesIO()
                self.code = 0

            def wait(self, timeout=None):
                return self.code

            def kill(self):
                self.code = 1

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "synthetic.gpg"
            ciphertext.write_bytes(b"cipher")
            cipher_hash = hashlib.sha256(b"cipher").hexdigest()
            plain_hash = hashlib.sha256(b"abcd").hexdigest()
            with mock.patch.object(sender.subprocess, "Popen", return_value=FakeGPG()), mock.patch.object(
                sender, "MAX_MEASUREMENT_BYTES", 4
            ):
                self.assertEqual(sender.measure_backup(ciphertext, cipher_hash, plain_hash, "gpg"), 4)
            with mock.patch.object(sender.subprocess, "Popen", return_value=FakeGPG()), mock.patch.object(
                sender, "MAX_MEASUREMENT_BYTES", 3
            ):
                with self.assertRaises(sender.SenderError):
                    sender.measure_backup(ciphertext, cipher_hash, plain_hash, "gpg")

    def test_remote_restore_is_disabled_before_any_process(self):
        with mock.patch.object(sender.subprocess, "Popen") as popen:
            with self.assertRaisesRegex(sender.SenderError, "remote restore disabled"):
                sender.send_restore("volumes", Path("key"), "gpg")
            popen.assert_not_called()

    def test_local_preparation_rejects_invalid_gpg_results_without_ssh(self):
        class FakeGPG:
            def __init__(self, output, code):
                self.stdout = io.BytesIO(output)
                self.stderr = io.BytesIO()
                self.code = code

            def wait(self, timeout=None):
                return self.code

            def kill(self):
                self.code = 1

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "synthetic.gpg"
            ciphertext.write_bytes(b"cipher")
            digest = hashlib.sha256(b"cipher").hexdigest()
            for output, code, expected in ((b"data", 1, hashlib.sha256(b"data").hexdigest()),
                                           (b"", 0, hashlib.sha256(b"").hexdigest()),
                                           (b"data", 0, "0" * 64)):
                with self.subTest(output=output, code=code), mock.patch.object(
                    sender.subprocess, "Popen", return_value=FakeGPG(output, code)
                ) as popen:
                    with self.assertRaises(sender.SenderError):
                        sender.prepare_backup(ciphertext, digest, expected, "gpg")
                    self.assertEqual(popen.call_count, 1)
                    self.assertEqual(popen.call_args.args[0][0], "gpg")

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

    def test_gpg_ssh_receiver_emits_confirmation_only_after_valid_stream(self):
        payload = sender.synthetic_bytes(1024)
        digest = hashlib.sha256(payload).hexdigest()
        source = sender.synthetic_receiver_source(digest, len(payload), emit_sender_confirmation=True)
        compile(source, "<synthetic-gpg-ssh-receiver>", "exec")
        self.assertIn("SYNTHETIC_RECEIVE_OK", source)
        self.assertIn("awaiting owner GPG_OK confirmation", source)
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

    def test_child_diagnostics_are_reduced_to_sanitized_categories(self):
        self.assertEqual(
            sender.classify_diagnostic("gpg", b"gpg: decryption failed: No secret key"),
            "no_secret_key",
        )
        self.assertEqual(
            sender.classify_diagnostic("gpg", b"gpg: public key decryption failed: No Pinentry"),
            "pinentry_unavailable",
        )
        self.assertEqual(
            sender.classify_diagnostic("ssh", b"Permission denied (publickey)."),
            "ssh_authentication_failed",
        )
        self.assertEqual(
            sender.classify_diagnostic("ssh", b"Restore refused or incomplete; do not start services"),
            "remote_restore_refusal",
        )
        self.assertEqual(
            sender.classify_diagnostic("gpg", b"C:\\private\\path Alice <secret@example.invalid>"),
            "unclassified",
        )

    def test_capture_is_bounded_but_drains_the_complete_pipe(self):
        class CountingPipe(io.BytesIO):
            def __init__(self, data):
                super().__init__(data)
                self.bytes_read = 0

            def read(self, size=-1):
                result = super().read(size)
                self.bytes_read += len(result)
                return result

        pipe = CountingPipe(b"diagnostic" * 5000)
        capture = sender.BoundedPipeCapture(pipe, maximum_bytes=32)
        capture.start()
        value = capture.finish()
        self.assertEqual(len(value), 32)
        self.assertEqual(pipe.bytes_read, len(b"diagnostic" * 5000))

    def test_gpg_and_ssh_errors_report_only_sanitized_diagnostics(self):
        class FakeSSH:
            def __init__(self):
                self.stdin = io.BytesIO()
                self.stdout = io.BytesIO(b"Restore refused or incomplete; do not start services")
                self.stderr = io.BytesIO(b"Restore refused or incomplete; do not start services")
                self.returncode = 1

            def wait(self, timeout=None):
                return self.returncode

            def terminate(self):
                self.returncode = 1

            def kill(self):
                self.returncode = -9

        class FakeGPG:
            def __init__(self):
                self.stdout = io.BytesIO()
                self.stderr = io.BytesIO(b"gpg: decryption failed: No secret key; secret path omitted")
                self.returncode = 1

            def wait(self, timeout=None):
                return self.returncode

            def terminate(self):
                return None

            def kill(self):
                self.returncode = -9

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "ciphertext.synthetic"
            ciphertext.write_bytes(b"synthetic encrypted bytes")
            with mock.patch.object(sender.subprocess, "Popen", side_effect=(FakeSSH(), FakeGPG())):
                with self.assertRaises(sender.SenderError) as caught:
                    sender.send_to_remote_stream(
                        ssh_executable="ssh.exe",
                        key_path=Path("synthetic-key"),
                        remote_command="synthetic receiver",
                        ciphertext_path=ciphertext,
                        expected_ciphertext_sha256=hashlib.sha256(b"synthetic encrypted bytes").hexdigest(),
                        expected_plaintext_sha256="1" * 64,
                        gpg_executable="gpg.exe",
                    )
            message = str(caught.exception)
            self.assertIn("gpg_exit=1", message)
            self.assertIn("ssh_exit=1", message)
            self.assertIn(f"header_bytes_sent={len(sender.digest_header('1' * 64))}", message)
            self.assertIn("bytes_streamed=0", message)
            self.assertIn("gpg_error=no_secret_key", message)
            self.assertIn("ssh_error=remote_restore_refusal", message)
            self.assertNotIn("secret path", message)

    def test_sender_starts_both_children_with_bounded_diagnostic_pipes(self):
        class FakeSSH:
            def __init__(self):
                self.stdin = io.BytesIO()
                self.stdout = io.BytesIO(
                    b"TAR member allowlist and metadata validated; awaiting owner GPG_OK confirmation. No services started."
                )
                self.stderr = io.BytesIO()
                self.returncode = 0

            def wait(self, timeout=None):
                return self.returncode

            def terminate(self):
                self.returncode = 255

            def kill(self):
                self.returncode = -9

        class FakeGPG:
            def __init__(self):
                self.stdout = io.BytesIO(b"plaintext")
                self.stderr = io.BytesIO()
                self.returncode = 0

            def wait(self, timeout=None):
                return self.returncode

            def terminate(self):
                self.returncode = -15

            def kill(self):
                self.returncode = -9

        with tempfile.TemporaryDirectory() as directory:
            ciphertext = Path(directory) / "ciphertext.synthetic"
            ciphertext.write_bytes(b"ciphertext")
            with mock.patch.object(sender.subprocess, "Popen", side_effect=(FakeSSH(), FakeGPG())) as popen:
                result = sender.send_to_remote_stream(
                    ssh_executable="ssh.exe",
                    key_path=Path("synthetic-key"),
                    remote_command="synthetic receiver",
                    ciphertext_path=ciphertext,
                    expected_ciphertext_sha256=hashlib.sha256(b"ciphertext").hexdigest(),
                    expected_plaintext_sha256="1" * 64,
                    gpg_executable="gpg.exe",
                )
            self.assertEqual(result["header_bytes_sent"], len(sender.digest_header("1" * 64)))
            self.assertEqual(result["bytes_streamed"], len(b"plaintext"))
            self.assertEqual(popen.call_args_list[0].kwargs["stderr"], sender.subprocess.PIPE)
            self.assertEqual(popen.call_args_list[1].kwargs["stderr"], sender.subprocess.PIPE)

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
                self.stderr = io.BytesIO()
                self.returncode = None

            def terminate(self):
                self.returncode = 255

            def communicate(self, timeout=None):
                return b"", b""

            def wait(self, timeout=None):
                if self.returncode is None:
                    self.returncode = 255
                return self.returncode

            def kill(self):
                self.returncode = -9

        class FakeGPG:
            def __init__(self):
                self.stdout = io.BytesIO(b"synthetic plaintext")
                self.stderr = io.BytesIO()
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
                self.stderr = io.BytesIO()
                self.returncode = None
                self.terminated = False

            def terminate(self):
                self.terminated = True
                self.returncode = 255

            def communicate(self, timeout=None):
                self.timeout = timeout
                return b"", b""

            def wait(self, timeout=None):
                self.timeout = timeout
                if self.returncode is None:
                    self.returncode = 255
                return self.returncode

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
