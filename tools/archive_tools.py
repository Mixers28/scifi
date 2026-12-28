"""Shared archive writing, checksums and internal link validation for offline game bundles."""

from datetime import datetime
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import posixpath
from urllib.parse import unquote, urlsplit
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent.parent


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def digest(path):
    with path.open("rb") as fp:
        return hashlib.file_digest(fp, "sha256").hexdigest()


def included(tree):
    for path in sorted(tree.rglob("*")):
        if path.is_file() and not (
            path.is_symlink()
            or "__pycache__" in path.parts
            or path.name.startswith(".")
            or path.suffix in (".blend1", ".pyc", ".log")
        ):
            yield path


def names(files, base=root):
    return {path.relative_to(base).as_posix(): path for path in files}


def archive(path, members):
    """Fixed order, timestamp and permissions keep each release repeatable."""
    output = path.with_suffix(path.suffix + ".tmp")
    with ZipFile(output, "w") as bundle:
        for key, value in sorted(members.items()):
            assert not key.startswith("/") and ".." not in key.split("/")
            info = ZipInfo(key, datetime(2026, 12, 28).timetuple()[:6])
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            data = value.read_bytes() if isinstance(value, Path) else value.encode("utf-8")
            bundle.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=6)
    with ZipFile(output) as bundle:
        assert bundle.testzip() is None
        assert sorted(bundle.namelist()) == sorted(members)
    os.replace(output, path)
    return len(members)


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if "id" in fields:
            self.ids.add(fields["id"])
        for key in ("src", "href"):
            if key in fields:
                self.paths.append(fields[key])


def check_links(members, key):
    data = members[key]
    parsed = References()
    parsed.feed(data.read_text() if isinstance(data, Path) else data)
    for ref in parsed.paths:
        link = urlsplit(ref)
        assert not link.scheme and not link.netloc, ref
        if not link.path:
            assert link.fragment in parsed.ids, ref
            continue
        target = posixpath.normpath(posixpath.join(posixpath.dirname(key), unquote(link.path)))
        assert target in members, (key, ref, target)


def release_info(path, entries=None):
    detail = dict(filename=path.name, bytes=path.stat().st_size, sha256=digest(path))
    if entries is not None:
        detail["entries"] = entries
    print(f"{path.name}  {detail['bytes'] / 1024**2:.2f} MiB  {detail['sha256'][:12]}")
    return detail
