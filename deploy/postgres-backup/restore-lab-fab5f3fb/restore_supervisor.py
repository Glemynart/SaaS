"""Supervise a cooperating local worker. No archive data crosses this boundary.

The worker MUST wait for the line GO on stdin before starting any child process.
Only workers controlled by this application may be used with this supervisor.
This module does not enable restoration or select a restore worker.
"""
from __future__ import annotations

import ctypes
import json
import os
import subprocess
import threading
import time
from ctypes import wintypes


def run_supervised(command: list[str], timeout: float, cancel_event: threading.Event | None = None) -> dict:
    """Run a cooperating worker under a Windows job; return only fixed status values."""
    if os.name != "nt" or timeout <= 0:
        return {"state": "SUPERVISION_UNAVAILABLE", "cleanup_confirmed": False}

    class BASIC_LIMIT(ctypes.Structure):
        _fields_ = [("PerProcessUserTimeLimit", ctypes.c_longlong), ("PerJobUserTimeLimit", ctypes.c_longlong),
                    ("LimitFlags", wintypes.DWORD), ("MinimumWorkingSetSize", ctypes.c_size_t),
                    ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", wintypes.DWORD),
                    ("Affinity", ctypes.c_size_t), ("PriorityClass", wintypes.DWORD),
                    ("SchedulingClass", wintypes.DWORD)]

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [(name, ctypes.c_ulonglong) for name in ("ReadOperationCount", "WriteOperationCount",
                    "OtherOperationCount", "ReadTransferCount", "WriteTransferCount", "OtherTransferCount")]

    class EXTENDED_LIMIT(ctypes.Structure):
        _fields_ = [("BasicLimitInformation", BASIC_LIMIT), ("IoInfo", IO_COUNTERS),
                    ("ProcessMemoryLimit", ctypes.c_size_t), ("JobMemoryLimit", ctypes.c_size_t),
                    ("PeakProcessMemoryUsed", ctypes.c_size_t), ("PeakJobMemoryUsed", ctypes.c_size_t)]

    class ACCOUNTING(ctypes.Structure):
        _fields_ = [("TotalUserTime", ctypes.c_longlong), ("TotalKernelTime", ctypes.c_longlong),
                    ("ThisPeriodTotalUserTime", ctypes.c_longlong), ("ThisPeriodTotalKernelTime", ctypes.c_longlong),
                    ("TotalPageFaultCount", wintypes.DWORD), ("TotalProcesses", wintypes.DWORD),
                    ("ActiveProcesses", wintypes.DWORD), ("TotalTerminatedProcesses", wintypes.DWORD)]

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
    kernel.CreateJobObjectW.restype = wintypes.HANDLE
    kernel.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel.SetInformationJobObject.restype = wintypes.BOOL
    kernel.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel.AssignProcessToJobObject.restype = wintypes.BOOL
    kernel.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
    kernel.TerminateJobObject.restype = wintypes.BOOL
    kernel.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p]
    kernel.QueryInformationJobObject.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.CloseHandle.restype = wintypes.BOOL

    deadline = time.monotonic() + timeout
    job = kernel.CreateJobObjectW(None, None)
    if not job:
        return {"state": "SUPERVISION_UNAVAILABLE", "cleanup_confirmed": False}
    process = None
    state = "SUPERVISION_UNAVAILABLE"
    confirmed = False
    assigned = False
    output = bytearray()
    output_overflow = threading.Event()
    thread = None
    outcome = {"state": "SUPERVISION_UNAVAILABLE", "cleanup_confirmed": False}

    def verdict(value: str, cleanup: bool) -> dict:
        outcome.update(state=value, cleanup_confirmed=cleanup)
        return outcome

    try:
        limits = EXTENDED_LIMIT()
        limits.BasicLimitInformation.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not kernel.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits)):
            return verdict(state, False)
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL, bufsize=0)
        if not kernel.AssignProcessToJobObject(job, wintypes.HANDLE(process._handle)):
            return verdict(state, False)
        assigned = True

        def drain() -> None:
            assert process.stdout is not None
            while True:
                try:
                    part = process.stdout.read(4096)
                except (OSError, ValueError):
                    return
                if not part:
                    return
                if len(output) + len(part) > 1024:
                    output_overflow.set()
                if len(output) < 1024:
                    output.extend(part[:1024 - len(output)])

        thread = threading.Thread(target=drain, daemon=True)
        thread.start()
        assert process.stdin is not None
        process.stdin.write(b"GO\n")
        process.stdin.close()
        while process.poll() is None:
            if cancel_event is not None and cancel_event.is_set():
                state = "CANCELLED"
                break
            if time.monotonic() >= deadline:
                state = "TIMED_OUT"
                break
            time.sleep(min(0.05, max(0, deadline - time.monotonic())))
        else:
            state = "WORKER_FAILED"
            if process.returncode == 0:
                thread.join(timeout=max(0, deadline - time.monotonic()))
                if not thread.is_alive() and not output_overflow.is_set():
                    try:
                        if json.loads(output) == {"state": "WORKER_OK"}:
                            state = "SUCCESS"
                    except (ValueError, UnicodeDecodeError):
                        pass
        if state != "SUCCESS" and not kernel.TerminateJobObject(job, 1):
            state = "CLEANUP_UNCONFIRMED"
        # Even on worker success, descendants must have exited and closed pipes.
        cleanup_deadline = time.monotonic() + 5
        while time.monotonic() < cleanup_deadline:
            info = ACCOUNTING()
            if kernel.QueryInformationJobObject(job, 1, ctypes.byref(info), ctypes.sizeof(info), None) and info.ActiveProcesses == 0:
                confirmed = True
                break
            time.sleep(0.05)
        if not confirmed:
            kernel.TerminateJobObject(job, 1)
            state = "CLEANUP_UNCONFIRMED"
        if thread is not None:
            thread.join(timeout=1)
            if thread.is_alive():
                state = "CLEANUP_UNCONFIRMED"
                confirmed = False
        return verdict(state, confirmed)
    except (OSError, ValueError):
        return verdict("CLEANUP_UNCONFIRMED", False)
    finally:
        if process is not None:
            if not assigned and process.poll() is None:
                try:
                    process.kill()
                except OSError:
                    outcome.update(state="CLEANUP_UNCONFIRMED", cleanup_confirmed=False)
            try:
                process.wait(timeout=1)
            except (OSError, subprocess.TimeoutExpired):
                pass
            for stream in (process.stdin, process.stdout):
                if stream is not None and not stream.closed and (stream is not process.stdout or thread is None or not thread.is_alive()):
                    stream.close()
        if not kernel.CloseHandle(job):
            outcome.update(state="CLEANUP_UNCONFIRMED", cleanup_confirmed=False)
