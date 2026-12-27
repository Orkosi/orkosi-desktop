"""A deliberately stuck child is a timeout, even after a success-looking log."""
from pathlib import Path
import sys
import tempfile
import unittest
from watch import supervise


class WatchTest(unittest.TestCase):
    def test_deadline_and_failure(self):
        with tempfile.TemporaryDirectory() as folder:
            log = Path(folder) / "fixture.log"
            def run(script):
                return supervise([sys.executable, "-I", "-c", script], log, timeout=1)
            self.assertEqual(run("import sys; sys.exit(7)"), 7)
            self.assertEqual(run("print('PASS initial')"), 0)
            self.assertEqual(run("import time; print('STAGE did-start-loading',flush=True); print('PASS initial',flush=True); time.sleep(20)"), 124)


if __name__ == "__main__":
    unittest.main()
