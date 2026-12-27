"""Compare native embedded web resources against this worktree's PJG dist."""
from hashlib import sha256
from pathlib import Path
import json
import subprocess
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def read_tree(folder):
    return {path.relative_to(folder).as_posix(): path.read_bytes()
            for path in folder.rglob('*') if path.is_file()}


def hashes(files):
    return {name: sha256(data).hexdigest() for name, data in files.items()}


def embedded(package):
    if package.suffix == '.exe':
        # Execute only trusted local builds. WSL interop forwards the stdout pipe.
        try:
            output = subprocess.check_output([str(package.resolve()), '--web-manifest'], timeout=30)
            manifest = json.loads(output)
        except (OSError, subprocess.SubprocessError, ValueError) as exc:
            raise SystemExit(f'无法读取 EXE 清单，请检查 Windows 或 WSL 互操作环境: {exc}') from exc
        if not isinstance(manifest, dict):
            raise SystemExit('EXE 清单格式错误')
        return manifest
    if package.suffix == '.apk':
        prefix = 'assets/public/'
        with ZipFile(package) as apk:
            files = {name.removeprefix(prefix): apk.read(name) for name in apk.namelist()
                     if name.startswith(prefix) and not name.endswith('/')}
        # Capacitor injects two empty JavaScript stubs into its public directory.
        for name in ('cordova.js', 'cordova_plugins.js'):
            if files.get(name) == b'':
                del files[name]
        return hashes(files)
    raise SystemExit('不支持的交付文件 ' + str(package))


def verify(package):
    dist = read_tree(ROOT / 'dist')
    if not dist.get('index.html') or not dist.get('generated/assembly.bin'):
        raise SystemExit('PJG 发布目录不完整')
    if dist['generated/assembly.bin'] != (ROOT / 'public/generated/assembly.bin').read_bytes():
        raise SystemExit('dist 未使用本次生成的 PJG 装配包')
    expected = hashes(dist)
    actual = embedded(package)
    for name in sorted(expected.keys() | actual.keys()):
        if name not in expected or expected[name] != actual.get(name):
            raise SystemExit('与 dist 不一致 ' + name)
        print(expected[name], name)
    print(f'{package.name} 已核对 {len(dist)} 个 Web 资源')


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
