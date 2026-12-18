#!/usr/bin/env python3
"""Mark files and lines for the person in Herdr's midnight-files panel.

  python mark.py add <file> [--line N] --note "what it does" [--tag "Keyword"]
                                  [--color tweak|read|warn] [--by NAME]
  python mark.py clear <file>          remove every mark on a file
  python mark.py remove <id>           remove one mark
  python mark.py list [folder]         show marks (under a folder, if given)

A mark without --line marks the whole file (a report to read). With --line, the
line's text is saved as an anchor so the panel can find it again after edits.
Once the person has clicked all of a file's marks, the file shows a bookmark with
the tag (1-3 words; without one, the start of the note).
Marks live in <herdr-app home>/midnight-files/marks.json; stdlib only.
"""
import argparse
import json
import os
import sys
import tempfile
import time
import uuid
from pathlib import Path

COLORS = ("tweak", "read", "warn")


def app_home() -> Path:
    env = os.environ.get("HERDR_APP_HOME")
    return Path(env) if env else Path.home() / ".config" / "herdr-app"


DATA = app_home() / "midnight-files"
MARKS = DATA / "marks.json"
LOCK = DATA / "marks.lock"


def norm(path: str) -> str:
    """Absolute, forward slashes, upper-case drive letter: the panel's key format."""
    p = os.path.abspath(os.path.expanduser(path)).replace("\\", "/")
    if len(p) > 1 and p[1] == ":":
        p = p[0].upper() + p[1:]
    return p


class Lock:
    def __enter__(self):
        DATA.mkdir(parents=True, exist_ok=True)
        for _ in range(100):
            try:
                self.fd = os.open(LOCK, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                return self
            except FileExistsError:
                try:  # a crashed writer leaves a stale lock
                    if time.time() - LOCK.stat().st_mtime > 10:
                        LOCK.unlink()
                        continue
                except FileNotFoundError:
                    continue
                time.sleep(0.05)
        sys.exit("mark.py: marks file is locked, try again")

    def __exit__(self, *_):
        os.close(self.fd)
        try:
            LOCK.unlink()
        except FileNotFoundError:
            pass


def load() -> dict:
    try:
        data = json.loads(MARKS.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save(data: dict) -> None:
    data = {k: v for k, v in data.items() if v}
    fd, tmp = tempfile.mkstemp(dir=DATA, prefix=".marks-", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    for attempt in range(20):  # Windows refuses while a reader has it open
        try:
            os.replace(tmp, MARKS)
            return
        except PermissionError:
            time.sleep(0.05 * (attempt + 1))
    os.unlink(tmp)
    sys.exit("mark.py: could not write marks.json")


def cmd_add(a) -> None:
    path = norm(a.file)
    if not os.path.isfile(path):
        sys.exit(f"mark.py: no such file: {path}")
    mark = {"id": uuid.uuid4().hex[:8], "note": a.note.strip(), "color": a.color,
            "by": a.by, "ts": int(time.time() * 1000)}
    if a.tag and a.tag.strip():
        mark["tag"] = a.tag.strip()
    if a.line is not None:
        with open(path, encoding="utf-8", errors="replace") as f:
            lines = f.read().splitlines()
        if not 1 <= a.line <= len(lines):
            sys.exit(f"mark.py: line {a.line} is outside 1..{len(lines)}")
        mark["line"] = a.line
        mark["anchor"] = lines[a.line - 1].strip()[:200]
    with Lock():
        data = load()
        marks = data.setdefault(path, [])
        # Same line (or whole file) marked again: replace the old note. Marks the
        # person has already seen make way for the new ones.
        marks[:] = [m for m in marks if m.get("line") != mark.get("line") and not m.get("seen")]
        marks.append(mark)
        save(data)
    where = f":{a.line}" if a.line else ""
    print(f"marked {path}{where} [{a.color}] {mark['id']}")


def cmd_clear(a) -> None:
    path = norm(a.file)
    with Lock():
        data = load()
        n = len(data.pop(path, []))
        save(data)
    print(f"cleared {n} mark(s) on {path}")


def cmd_remove(a) -> None:
    with Lock():
        data = load()
        n = 0
        for path in list(data):
            before = len(data[path])
            data[path] = [m for m in data[path] if m.get("id") != a.id]
            n += before - len(data[path])
        save(data)
    print(f"removed {n} mark(s)")


def cmd_list(a) -> None:
    root = norm(a.folder).rstrip("/") + "/" if a.folder else ""
    for path, marks in sorted(load().items()):
        if root and not path.lower().startswith(root.lower()):
            continue
        for m in sorted(marks, key=lambda m: m.get("line") or 0):
            where = f":{m['line']}" if m.get("line") else ""
            seen = " (seen)" if m.get("seen") else ""
            print(f"{m['id']}  {path}{where}  [{m.get('color')}]{seen}  {m.get('note')}")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    add = sub.add_parser("add", help="mark a file or one of its lines")
    add.add_argument("file")
    add.add_argument("--line", type=int)
    add.add_argument("--note", required=True)
    add.add_argument("--tag", help="what changed, in 1-3 words: the file's bookmark once seen")
    add.add_argument("--color", choices=COLORS, default="tweak")
    add.add_argument("--by", default=os.environ.get("HERDR_AGENT", "agent"))
    add.set_defaults(fn=cmd_add)
    clear = sub.add_parser("clear", help="remove every mark on a file")
    clear.add_argument("file")
    clear.set_defaults(fn=cmd_clear)
    rm = sub.add_parser("remove", help="remove one mark by id")
    rm.add_argument("id")
    rm.set_defaults(fn=cmd_remove)
    ls = sub.add_parser("list", help="list marks")
    ls.add_argument("folder", nargs="?")
    ls.set_defaults(fn=cmd_list)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
