"""Install only pinned PJG inputs, preserving generated reports and source files."""
import argparse
import hashlib
import json
import shutil
import tempfile
import urllib.request
from pathlib import Path
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
LOCK = json.loads((ROOT / "assets.lock.json").read_text())
CACHE = ROOT / ".assets" / LOCK["filename"]


def digest(path):
    checksum = hashlib.sha256()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            checksum.update(chunk)
    return checksum.hexdigest()


def verify(folder):
    for name, expected in LOCK["files"].items():
        path = folder / name
        if not path.is_file():
            raise ValueError(f"缺少 {name}")
        if digest(path) != expected:
            raise ValueError(f"{name} SHA-256 不匹配")


def download(path):
    with urllib.request.urlopen(LOCK["url"], timeout=120) as source, path.open("wb") as output:
        shutil.copyfileobj(source, output)


def install(offline):
    CACHE.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE.parent) as tmp:
        stage = Path(tmp)
        archive = CACHE if CACHE.is_file() else stage / CACHE.name
        if archive != CACHE:
            if offline:
                raise ValueError(f"缺少缓存 {CACHE.name}")
            download(archive)
        if digest(archive) != LOCK["sha256"]:
            raise ValueError("Release ZIP SHA-256 不匹配")
        with ZipFile(archive) as bundle:
            for name in LOCK["files"]:
                if bundle.namelist().count(name) != 1:
                    raise ValueError(f"ZIP 条目缺失或重复 {name}")
                bundle.extract(name, stage)
        verify(stage)
        for name in LOCK["files"]:
            target = ROOT / name
            target.parent.mkdir(parents=True, exist_ok=True)
            (stage / name).replace(target)
        if archive != CACHE:
            archive.replace(CACHE)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ensure", action="store_true", help="仅使用本地文件或缓存")
    args = parser.parse_args()
    try:
        if args.ensure:
            try:
                verify(ROOT)
            except ValueError as error:
                if not CACHE.is_file():
                    raise ValueError(f"{error}，缺少缓存 {CACHE.name}") from error
                install(True)
        else:
            install(False)
        print(f'{LOCK["version"]} 运行素材已校验')
    except (ValueError, OSError, BadZipFile, KeyError, RuntimeError) as error:
        raise SystemExit(f"PJG 素材不可用，{error}。请检查 {CACHE} 并运行 npm run assets:fetch")
