"""Bound each synthetic Electron process independently, including startup and shutdown."""
import os
from pathlib import Path
import signal
import subprocess
import sys
import time


def supervise(command, log, timeout=15):
    # Calling app.exit from a timer races the outstanding loadURL, obscuring the
    # timeout as ERR_FAILED. Keep diagnostics and the deadline outside Electron.
    started = time.monotonic()
    with log.open("wb") as stream:
        process = subprocess.Popen(command, stdout=stream, start_new_session=True)
        try:
            code = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
            stages = [line for line in log.read_text().splitlines() if line.startswith("STAGE ")]
            last = stages[-1] if stages else "before entry"
            print(f"TIMEOUT {log.stem} after {timeout}s, last stage {last}", file=sys.stderr)
            return 124
    print(f"TRIAL {log.stem} {time.monotonic()-started:.3f}s exit {code}")
    return code if code >= 0 else 128 - code


if __name__ == "__main__":
    sys.exit(supervise(sys.argv[2:], Path(sys.argv[1])))
