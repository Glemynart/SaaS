"""Real local process tests: no network, GPG, SSH or backup data."""

import os
import subprocess
import sys
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
import restore_supervisor as supervisor  # noqa: E402


def worker(source):
    return [sys.executable, "-u", "-c", "import sys; sys.stdin.readline(); " + source]


@unittest.skipUnless(os.name == "nt", "Windows process containment is required")
class RestoreSupervisorProcessTests(unittest.TestCase):
    def test_success_requires_explicit_worker_result_and_cleanup(self):
        result = supervisor.run_supervised(worker('print(\'{"state":"WORKER_OK"}\', flush=True)'), timeout=5)
        self.assertEqual(result["state"], "SUCCESS")
        self.assertTrue(result["cleanup_confirmed"])

    def test_deadline_stops_worker_blocked_on_read(self):
        started = time.monotonic()
        result = supervisor.run_supervised(worker("import os; r,w=os.pipe(); os.read(r,1)"), timeout=0.5)
        self.assertEqual(result["state"], "TIMED_OUT")
        self.assertTrue(result["cleanup_confirmed"])
        self.assertLess(time.monotonic() - started, 10)

    def test_deadline_stops_worker_blocked_on_write(self):
        source = "import os; block=b'x'*65536\nwhile True: os.write(1,block)"
        result = supervisor.run_supervised(worker(source), timeout=0.5)
        self.assertIn(result["state"], ("TIMED_OUT", "WORKER_FAILED"))
        self.assertTrue(result["cleanup_confirmed"])

    def test_cancellation_stops_worker(self):
        cancel = threading.Event()
        timer = threading.Timer(0.3, cancel.set)
        timer.start()
        try:
            result = supervisor.run_supervised(worker("import time; time.sleep(60)"), timeout=5, cancel_event=cancel)
        finally:
            timer.cancel()
            timer.join()
        self.assertEqual(result["state"], "CANCELLED")
        self.assertTrue(result["cleanup_confirmed"])

    def test_worker_and_secondary_are_reaped_with_pipe_open(self):
        source = (
            "import subprocess,time; "
            "subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)'], "
            "stdin=subprocess.DEVNULL, stdout=sys.stdout, stderr=sys.stderr); "
            "time.sleep(60)"
        )
        result = supervisor.run_supervised(worker(source), timeout=0.8)
        self.assertEqual(result["state"], "TIMED_OUT")
        self.assertTrue(result["cleanup_confirmed"])

    def test_invalid_worker_result_cannot_report_success(self):
        result = supervisor.run_supervised(worker('print("not-json", flush=True)'), timeout=5)
        self.assertEqual(result["state"], "WORKER_FAILED")
        self.assertTrue(result["cleanup_confirmed"])


if __name__ == "__main__":
    unittest.main()
