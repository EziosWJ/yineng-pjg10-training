#!/usr/bin/env bash
# Encode the original transparent logo at native launcher sizes.
set -euo pipefail
cd "$(dirname "$0")/.."
res=mobile/android/app/src/main/res
logo=assets/logo.png
cp "$logo" desktop/build/appicon.png
magick "$logo" -define icon:auto-resize=256,128,64,48,32,24,16 desktop/build/windows/icon.ico
for density in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  case "$density" in
    mdpi) scale=2 ;;
    hdpi) scale=3 ;;
    xhdpi) scale=4 ;;
    xxhdpi) scale=6 ;;
    xxxhdpi) scale=8 ;;
  esac
  path="$res/mipmap-$density"
  icon=$((24*scale))
  safe=$((30*scale))
  foreground=$((54*scale))
  magick "$logo" -resize "${icon}x${icon}" -strip "$path/ic_launcher.png"
  cp "$path/ic_launcher.png" "$path/ic_launcher_round.png"
  magick "$logo" -resize "${safe}x${safe}" -gravity center -background none -extent "${foreground}x${foreground}" -strip "$path/ic_launcher_foreground.png"
done
