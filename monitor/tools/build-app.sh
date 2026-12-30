#!/bin/zsh
# build-app.sh: builds "Light Audio.app" for this Mac from app.m (a window, and apart from it a guard that keeps the monitor running).
# Never build over an app that is running: give another folder. A rebuilt app may have to be allowed again by macOS (disk, local network).
# Keep one copy only. After a restart of the Mac, macOS looked for the permission for the local network in an older copy with the same identifier, and the new one heard nothing (seen on 2026-12-30).
# Usage: zsh build-app.sh [folder]   (default: ~/Applications). It does NOT start by itself at login.
# For tests: PORT=8799 ARGS="--replay" zsh build-app.sh <folder>, then run it with LIGHT_AUDIO_TEST=<picture.png>
set -e
NODE=$HOME/.local/node/bin/node; [[ -x $NODE ]] || NODE=$(command -v node) || { echo "Node.js was not found."; exit 1; }
PORT=${PORT:-8787}; ARGS=(${=ARGS:---live --meters --lan} --port $PORT); HERE=${0:A:h}; OUT=${1:-$HOME/Applications}; APP="$OUT/Light Audio.app"; LOCAL=$HOME/.local/share/audiosystem
TMP=$(mktemp -d); B="$TMP/a.app/Contents"; mkdir -p "$OUT" "$LOCAL/bin" "$B/MacOS" "$B/Resources" "$TMP/i.iconset"
[[ -x $LOCAL/bin/audio-latency ]] || clang -O1 "$HERE/latency.c" -framework CoreAudio -framework CoreFoundation -o "$LOCAL/bin/audio-latency"
clang -fobjc-arc -O1 -Wall "$HERE/app.m" -framework Cocoa -framework WebKit -framework UserNotifications -o "$B/MacOS/LightAudio"
for s in 16 32 128 256 512; do sips -z $s $s "$HERE/../ui/icon-512.png" --out "$TMP/i.iconset/icon_${s}x${s}.png" >/dev/null; done; cp "$HERE/../ui/icon-512.png" "$TMP/i.iconset/icon_256x256@2x.png"; iconutil -c icns "$TMP/i.iconset" -o "$B/Resources/icon.icns"
P="$B/Info.plist"; plutil -create xml1 "$P"; s() { plutil -insert "$1" -string "$2" "$P"; }
s CFBundleName "Light Audio"; s CFBundleIdentifier "${ID:-local.light-audio}"; s CFBundleExecutable "LightAudio"; s SVLabel "local.light-audio.watch-$PORT"; s CFBundlePackageType APPL; s CFBundleShortVersionString 0.4; s CFBundleIconFile icon; s LSMinimumSystemVersion 13.0
s NSLocalNetworkUsageDescription "Reads the state of the consoles over the network. Changes nothing."; s NSRemovableVolumesUsageDescription "The program and its diary are on the external disk."
plutil -insert NSHighResolutionCapable -bool YES "$P"; plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$P"
s SVPort $PORT; s SVDir "${HERE:h}"; s SVNode "$NODE"; s SVLog "$LOCAL/monitor-$PORT.log"; plutil -insert SVArgs -array "$P"; for a in $ARGS; do plutil -insert SVArgs -string "$a" -append "$P"; done
codesign --force -s - "$TMP/a.app" 2>/dev/null; [[ -e "$APP" ]] && rm -rf "$APP"; mv "$TMP/a.app" "$APP"; rm -rf "$TMP"; echo "$APP"
