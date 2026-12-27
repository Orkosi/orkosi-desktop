"""Fresh and resumed imports through the same isolated interpreter as the fixture."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SOURCE = Path(__file__).with_name("snapshot.py").read_text()


class SnapshotTest(unittest.TestCase):
    def run_import(self, expected, accept=False):
        result = subprocess.run([sys.executable, "-I", "-c", SOURCE], input=expected,
                                cwd=self.root, env={}, capture_output=True, timeout=3)
        if accept:
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout, expected)
        else:
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, b"")
            self.assertEqual(result.stderr, b"Synthetic project input refused\n")

    def test_isolated_import(self):
        for phase in ("fresh", "resume"):
            with self.subTest(phase=phase), tempfile.TemporaryDirectory() as root:
                self.root = Path(root)
                project = self.root / "project"
                project.mkdir()
                expected = (phase + " 👩🏽‍💻").encode()
                other = self.root / "other"
                other.write_bytes(expected)
                index = project / "index.html"
                (project / ".mcp.json").write_bytes(b"synthetic connector")
                self.run_import(expected)
                index.write_bytes(expected)
                self.run_import(expected, True)
                self.run_import(b"previous")
                # Even a same-size substitute must not pass as approved content.
                index.write_bytes(b"x" * len(expected))
                self.run_import(expected)
                index.unlink()
                index.symlink_to(other)
                self.run_import(expected)
                index.unlink()
                os.link(other, index)
                self.run_import(expected)
                index.unlink()
                os.mkfifo(index)
                self.run_import(expected)
                index.unlink()
                index.write_bytes(expected)
                moved = self.root / "moved"
                project.rename(moved)
                project.symlink_to(moved, target_is_directory=True)
                self.run_import(expected)


if __name__ == "__main__":
    unittest.main()
