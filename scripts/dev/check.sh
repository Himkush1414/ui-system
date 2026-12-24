#!/usr/bin/env bash
# check.sh: everything a change must pass before it is merged. Never touches
# Windows' state. Side by side: the pages (typecheck, then npm test), the pages
# themselves in a browser (pages.mjs) and Rust (clippy, then tests: they share one build
# folder); beside them the secret scan's own small test. Ends with the disk check.
set -uo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$root"
# One round at a time: a second one waits for the first (both at once make the
# PC so slow that pages are looked at before they are there).
exec 9>"$(git rev-parse --git-dir)/check.lock"; flock 9
out="$(mktemp -d)"; trap 'rm -rf "$out"' EXIT
# Exactly these files passed before (every file's content, new ones too): done.
cp "$(git rev-parse --git-dir)/index" "$out/index"
tree="$(GIT_INDEX_FILE="$out/index" git add -A 2>/dev/null; GIT_INDEX_FILE="$out/index" git write-tree)"
passed="$(git rev-parse --git-dir)/check-passed"
if [[ -n "$tree" && "$(cat "$passed" 2>/dev/null)" == "$tree" ]]; then echo "check: these exact files passed already"; exit 0; fi
win() { scripts/dev/win.sh "$@"; }
lane_types() { win -C app 'npx tsc --noEmit'; }
lane_pages() { win -C app 'npm test --silent'; }
lane_rust() { win 'cargo clippy --workspace --all-targets --quiet -- -D warnings; if ($LASTEXITCODE) { exit 1 }; cargo test --workspace --quiet'; }
lane_screen() { win 'node scripts/test/pages.mjs'; }
# One heavy build at a time: others work on this PC too.
# The small tests of the pages run beside the pages themselves: they are light.
{ lane_types >"$out/pages" 2>&1 && lane_pages >>"$out/pages" 2>&1; echo $? >"$out/a"; } & a=$!
lane_screen >"$out/screen" 2>&1 & d=$!
lane_rust >"$out/rust" 2>&1 & b=$!
scripts/test/secret-scan.sh >"$out/scan" 2>&1 & c=$!
fail=0
wait $a; wait $d; screen=$?
[[ "$(cat "$out/a" 2>/dev/null)" == 0 ]] || { fail=1; echo "check: pages FAILED"; tail -40 "$out/pages"; }
wait $b || { fail=1; echo "check: rust FAILED"; grep -vE '^(running|\.+$|$)' "$out/rust" | tail -60; }
wait $c || { fail=1; echo "check: secret scan test FAILED"; tail -20 "$out/scan"; }
(( screen == 0 )) || { fail=1; echo "check: pages on the screen FAILED"; tail -40 "$out/screen"; }
scripts/dev/clean-tmp.sh || true
win 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-disk.ps1' | grep -E "^(free|WARNING|STOP)" || true
(( fail )) && exit 1
echo "check: $(grep -E '^npm test' "$out/pages"); cargo: $(grep -oE '[0-9]+ passed' "$out/rust" | awk '{s+=$1} END {print s+0}') tests, clippy clean; $(tail -1 "$out/screen" | tr -d '\r')"
grep -E "^  LATE" "$out/screen" | cut -c1-200 || true
echo "$tree" > "$passed"
