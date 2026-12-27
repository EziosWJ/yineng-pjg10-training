#!/usr/bin/env bash
# Run after npm run build:desktop on WSL with Windows interop enabled.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/usr/local/go/bin:$HOME/go/bin:$PATH"

python3 tools/verify_delivery.py desktop/build/bin/PJG-10\(6\)_矿用高压真空配电装置.exe

# Preserve both sets of paths and bytes, changing only their association.
tmp="$(mktemp -d "$PWD/desktop/build/manifest-test.XXXXXXXX")"
trap 'rm -rf "$tmp"' EXIT
cp desktop/*.go desktop/go.mod desktop/go.sum "$tmp/"
mkdir "$tmp/frontend"
cp -r dist "$tmp/frontend/"
(
  cd "$tmp/frontend/dist"
  mv index.html ../original
  mv render-licenses.txt index.html
  mv ../original render-licenses.txt
  cd ../..
  GOOS=windows GOARCH=amd64 go build -tags desktop,production -ldflags '-s -w -H windowsgui' -o swapped.exe .
)
if result="$(python3 tools/verify_delivery.py "$tmp/swapped.exe" 2>&1)"; then
  echo "未拒绝路径内容互换的 EXE" >&2
  exit 1
fi
echo "$result"
grep -Fxq '与 dist 不一致 index.html' <<< "$result"
