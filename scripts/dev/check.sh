#!/usr/bin/env bash
# check.sh: everything a change must pass before it is merged. Never touches
# Windows' state. One part after the other, so that the PC stays usable for whoever
# else works on it (docs/STANDING-RULES.md, 7): types, the small tests, the pages in
# a browser (pages.mjs), clippy, the Rust tests. Before each, 3 GB of memory must be
# free. What passed with exactly these files is not run again, so a check that had to
# stop goes on where it was. Ends with our leftovers closed, and the disk check.
set -uo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$root"
# One round at a time: a second one waits for the first (both at once make the
# PC so slow that pages are looked at before they are there).
exec 9>"$(git rev-parse --git-dir)/check.lock"; flock 9
out="$(mktemp -d)"; trap 'rm -rf "$out"' EXIT; trap 'exit 130' INT TERM
# Exactly these files passed before (every file's content, new ones too): done.
cp "$(git rev-parse --git-dir)/index" "$out/index"
tree="$(GIT_INDEX_FILE="$out/index" git add -A 2>/dev/null; GIT_INDEX_FILE="$out/index" git write-tree)"
passed="$(git rev-parse --git-dir)/check-passed"
if [[ -n "$tree" && "$(cat "$passed" 2>/dev/null)" == "$tree" ]]; then echo "check: these exact files passed already"; exit 0; fi
win() { scripts/dev/win.sh "$@"; }
light() { win "powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev/light.ps1 $*"; }
trap 'light -Leftovers -Close | tail -1; rm -rf "$out"' EXIT
parts="$(git rev-parse --git-dir)/check-parts"
[[ "$(head -1 "$parts" 2>/dev/null)" == "$tree" ]] || echo "$tree" >"$parts"
# part <name> <what to do>: 0 passed (now or before), else the check ends here.
part() {
  local name="$1" t=$SECONDS code; shift
  if grep -qx "$name" "$parts"; then echo "  $name: passed before with these files"; return; fi
  light -Room >"$out/room" || { cat "$out/room"; echo "check: STOPPED before $name; run it again to go on"; exit 3; }
  "$@" >"$out/$name" 2>&1; code=$?
  if ((code)); then
    grep -vE '^(running|\.+$|$)' "$out/$name" | tail -60
    ((code == 3)) && echo "check: STOPPED in $name; run it again to go on" || echo "check: $name FAILED"
    exit "$code"
  fi
  echo "$name" >>"$parts"
  echo "  $name: PASS, $((SECONDS - t)) s ($(tail -1 "$out/room"))"
}
lane_types() { win -C app 'npx tsc --noEmit'; }
lane_small() { win -C app 'npm test --silent'; }
lane_pages() { win "node scripts/test/pages.mjs --resume $(git rev-parse "$tree:app" "$tree:scripts/readme/web-shots.mjs" | tr -d '\n') .git/pages-passed.json"; }
lane_clippy() { win 'cargo clippy --workspace --all-targets --quiet -- -D warnings'; }
lane_rust() { win 'cargo test --workspace --quiet'; }
part scan scripts/test/secret-scan.sh
part types lane_types
part small lane_small
part pages lane_pages
[[ -f "$out/pages" ]] && grep -E "^  (LATE|free memory|longest)" "$out/pages" | cut -c1-200
part clippy lane_clippy
part rust lane_rust
scripts/dev/clean-tmp.sh || true
win 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-disk.ps1' | grep -E "^(free|WARNING|STOP)" || true
light -Room | tail -1
echo "check: all parts PASS"
echo "$tree" > "$passed"
