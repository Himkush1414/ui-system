#!/usr/bin/env bash
# clean-tmp.sh: empty our one folder for temporary files, <repository>/.tmp.
# Only what nothing has touched for 10 minutes (something may still be running),
# and only when the folder is really that one: no link, ignored by git.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd -P)"
dir="$root/.tmp"
[[ -d "$dir" ]] || exit 0
[[ ! -L "$dir" && "$(cd "$dir" && pwd -P)" == "$root/.tmp" ]] || { echo "clean-tmp: .tmp is not our own folder, nothing done"; exit 1; }
git -C "$root" check-ignore -q .tmp || { echo "clean-tmp: .tmp is not ignored by git, nothing done"; exit 1; }
n=0
while IFS= read -r -d '' e; do
  [[ -n "$(find "$e" -mmin -10 -print -quit 2>/dev/null)" ]] && continue
  rm -rf --one-file-system -- "$e" 2>/dev/null && n=$((n + 1)) || true
done < <(find "$dir" -mindepth 1 -maxdepth 1 -print0)
echo "clean-tmp: $n old temporary things removed from .tmp"
