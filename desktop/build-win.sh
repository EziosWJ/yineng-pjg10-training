#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/go/bin:$HOME/go/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SECOND_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "==> [1/3] 构建前端静态产物 (second/dist)..."
cd "$SECOND_DIR"
if [[ "${YINENG_DEVICE:-pjg-10}" != pjg-10 ]]; then
  echo "原生交付仅支持 pjg-10，收到 $YINENG_DEVICE" >&2
  exit 1
fi
npm run build

echo "==> [2/3] 同步前端产物到 desktop/frontend/dist..."
rm -rf "$SCRIPT_DIR/frontend/dist"
mkdir -p "$SCRIPT_DIR/frontend"
cp -r "$SECOND_DIR/dist" "$SCRIPT_DIR/frontend/dist"

echo "==> [3/3] Wails 编译 Windows x64 单文件 .exe..."
cd "$SCRIPT_DIR"
wails build -clean -platform windows/amd64 -ldflags "-s -w" -skipbindings
rm -rf build/generated

EXE="$SCRIPT_DIR/build/bin/PJG-10(6)_矿用高压真空配电装置.exe"
python3 "$SECOND_DIR/tools/verify_delivery.py" "$EXE"
ls -lh "$EXE"
sha256sum "$EXE"
