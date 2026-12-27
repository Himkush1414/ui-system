#!/usr/bin/env bash
# The pictures of the nine docks in Settings > Dock: photographs of the real dock's
# page over our own wallpaper, with invented apps (app/src/assets/docks/*.webp).
# Again after a dock was changed:   scripts/readme/dock-pictures.sh
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$root"
styles=(glass shelf attached bar tiles line bare window pro)
out=".tmp/dock-pictures"; mkdir -p "$out"
scenes=""; for s in "${styles[@]}"; do scenes+=" '$s~&dockcfg=style:$s;magnification.enabled:false'"; done
scripts/dev/win.sh "node scripts/readme/web-shots.mjs --out $out --build --dist .tmp/dock-dist --size 1120x630 --scale 2 --modes dark,light --preset mac-dock --wait 1500 $scenes"
python3 scripts/readme/dock-pictures.py "$out"
