"""Copy private portal reports to an ignored local directory. Requires Python 3."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
REPORTS = "/var/lib/design-canvas-portal/reports"
NAME = re.compile(r"([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.json")
FIELDS = ("id", "createdAt", "version", "category", "title", "description")
MAX_BYTES = 128 * 1024


def store_report(path, data):
    # link() publishes the completed file atomically without replacing an existing report.
    fd, temp_path = tempfile.mkstemp(dir=path.parent, prefix=".incoming-")
    try:
        with os.fdopen(fd, "wb") as tmp:
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
        try:
            os.link(temp_path, path)
            return True
        except FileExistsError:
            if (path.is_symlink() or not path.is_file()
                    or path.stat().st_size != len(data) or path.read_bytes() != data):
                raise ValueError(f"已有记录冲突，保留原文件：{path.name}")
            return False
    finally:
        os.unlink(temp_path)


def import_stream(stream, dest):
    dest.mkdir(mode=0o700, parents=True, exist_ok=True)
    if dest.is_symlink() or not dest.is_dir():
        raise ValueError("归档目录必须是普通目录")
    added = unchanged = 0
    with tarfile.open(fileobj=stream, mode="r|") as archive:
        for entry in archive:
            name = entry.name[2:] if entry.name.startswith("./") else entry.name
            match = NAME.fullmatch(name)
            if not match or not entry.isfile() or entry.issparse():
                continue
            if entry.size > MAX_BYTES:
                raise ValueError(f"记录过大：{name}")
            with archive.extractfile(entry) as report:
                row = json.load(report)
            if (not isinstance(row, dict) or set(row) != set(FIELDS)
                    or any(not isinstance(row[key], str) for key in FIELDS)
                    or row["id"] != match[1]):
                raise ValueError(f"记录格式不符：{name}")
            data = (json.dumps({key: row[key] for key in FIELDS}, ensure_ascii=False, indent=2) + "\n").encode()
            if store_report(dest / name, data):
                added += 1
            else:
                unchanged += 1
    return added, unchanged


def main():
    parser = argparse.ArgumentParser(description="拉取反馈到私有本地目录。")
    parser.add_argument("--from-dir", type=Path, help="从本地服务器备份读取")
    parser.add_argument("--output", type=Path, default=ROOT / ".feedback-import", help="本地归档目录")
    args = parser.parse_args()
    if args.from_dir:
        source = args.from_dir.resolve()
        if source == args.output.resolve() or source in args.output.resolve().parents:
            parser.error("本地归档目录必须位于源目录之外")
        command = ["tar", "-C", str(source), "-cf", "-", "."]
    else:
        # Only fixed arguments reach the remote shell. Read as the service user.
        host = os.environ.get("DESIGN_CANVAS_DEPLOY_HOST", "")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9@._-]*", host):
            parser.error("请设置 DESIGN_CANVAS_DEPLOY_HOST 为反馈服务器的 SSH 主机别名")
        command = ["ssh", "-T", "-o", "BatchMode=yes", host,
                   f"sudo -n -u design-canvas-portal /usr/bin/tar -C {REPORTS} -cf - ."]
    with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE) as proc:
        try:
            with proc.stdout:
                added, unchanged = import_stream(proc.stdout, args.output)
                # tar may still be writing its final padding.
                while proc.stdout.read(65536):
                    pass
            if proc.wait() != 0:
                raise ValueError("读取未完成，已导入的记录会保留，请重新执行")
        finally:
            if proc.poll() is None:
                proc.kill()
    print(f"新增 {added} 条，已有 {unchanged} 条。归档目录 {args.output}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, tarfile.TarError) as err:
        sys.exit(str(err))
