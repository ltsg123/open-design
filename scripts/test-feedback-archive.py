import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from uuid import uuid4


SCRIPT = Path(__file__).with_name("pull-feedback.py")


class FeedbackArchiveTest(unittest.TestCase):
    def test_private_idempotent_import(self):
        with tempfile.TemporaryDirectory() as root:
            source, dest = Path(root) / "reports", Path(root) / "archive"
            source.mkdir()
            report = dict(id=str(uuid4()), createdAt="2026-12-06T07:01:02Z",
                          title="编辑文字", description="重新打开时仍可编辑。\n$(date)",
                          category="使用问题", version="1.2.0")
            name = report["id"] + ".json"
            (source / name).write_text(json.dumps(report))
            (source / (str(uuid4()) + ".json")).symlink_to(source / name)
            (source / (name + ".tmp")).write_text("unfinished")
            command = [sys.executable, str(SCRIPT), "--from-dir", str(source), "--output", str(dest)]
            subprocess.run(command, check=True, capture_output=True)
            self.assertEqual(list(dest.iterdir()), [dest / name])
            self.assertEqual(json.loads((dest / name).read_bytes()), report)
            self.assertEqual((dest / name).stat().st_mode & 0o777, 0o600)
            modified = (dest / name).stat().st_mtime_ns
            subprocess.run(command, check=True, capture_output=True)
            self.assertEqual(modified, (dest / name).stat().st_mtime_ns)

            original = (dest / name).read_bytes()
            report["title"] = "重名但有不同内容"
            (source / name).write_text(json.dumps(report))
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
            self.assertEqual((dest / name).read_bytes(), original)

            # The filename and stored ID must agree before writing to disk.
            (source / name).unlink()
            (source / (str(uuid4()) + ".json")).write_text(json.dumps(report))
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
            self.assertEqual(list(dest.iterdir()), [dest / name])


if __name__ == "__main__":
    unittest.main()
