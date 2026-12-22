#!/usr/bin/env bash
# check.sh: everything a change must pass before it is merged. Never touches
# Windows' state. Lanes at once: the pages (typecheck, npm test), Rust (clippy,
# then tests: they share one build folder), the secret scan's own test, and
# the pages themselves (pages.mjs).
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
lane_pages() { win -C app 'npx tsc --noEmit; if ($LASTEXITCODE) { exit 1 }; npm test --silent'; }
lane_rust() { win 'cargo clippy --workspace --all-targets --quiet -- -D warnings; if ($LASTEXITCODE) { exit 1 }; cargo test --workspace --quiet'; }
lane_pages >"$out/pages" 2>&1 & a=$!
lane_rust >"$out/rust" 2>&1 & b=$!
scripts/test/secret-scan.sh >"$out/scan" 2>&1 & c=$!
lane_screen() { win 'node scripts/test/pages.mjs'; }
lane_screen >"$out/screen" 2>&1 & d=$!
fail=0
wait $a || { fail=1; echo "check: pages FAILED"; tail -40 "$out/pages"; }
wait $b || { fail=1; echo "check: rust FAILED"; grep -vE '^(running|\.+$|$)' "$out/rust" | tail -60; }
wait $c || { fail=1; echo "check: secret scan test FAILED"; tail -20 "$out/scan"; }
wait $d || { fail=1; echo "check: pages on the screen FAILED"; tail -40 "$out/screen"; }
(( fail )) && exit 1
echo "check: $(grep -E '^npm test' "$out/pages"); cargo: $(grep -oE '[0-9]+ passed' "$out/rust" | awk '{s+=$1} END {print s+0}') tests, clippy clean; $(tail -1 "$out/screen" | tr -d '\r')"
echo "$tree" > "$passed"
