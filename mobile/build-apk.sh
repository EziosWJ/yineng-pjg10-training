#!/usr/bin/env bash
set -euo pipefail

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SECOND_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "==> [1/3] 构建前端静态产物 (second/dist)..."
cd "$SECOND_DIR"
if [[ "${YINENG_DEVICE:-pjg-10}" != pjg-10 ]]; then
  echo "原生交付仅支持 pjg-10，收到 $YINENG_DEVICE" >&2
  exit 1
fi
npm run build

echo "==> [2/3] 同步前端产物到 Capacitor Android..."
cd "$SCRIPT_DIR"
npx cap sync android

echo "==> [3/3] Gradle 编译 Android APK..."
cd "$SCRIPT_DIR/android"
./gradlew assembleDebug

mkdir -p "$SCRIPT_DIR/build"
APK_SRC="$SCRIPT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
APK_OUT="$SCRIPT_DIR/build/PJG-10(6)_矿用高压真空配电装置.apk"
python3 "$SECOND_DIR/tools/verify_delivery.py" "$APK_SRC"
cp "$APK_SRC" "$APK_OUT"

ls -lh "$APK_OUT"
sha256sum "$APK_OUT"
