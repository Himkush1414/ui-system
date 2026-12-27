#!/usr/bin/env bash
# release.sh — build the release package and publish it as a GitHub release.
#
#   scripts/dev/release.sh [--no-publish]
#
# Builds ui-system.exe (frontend embedded, no console) and the watchdog on
# Windows and stages them with the built-in packs, LICENSE and README. Out of that
# come the installer people download (release-out/DreamUI-<version>-setup.exe,
# scripts/dev/installer.sh) and the zip the app's own updater takes, each with a
# .sha256 file. Then it creates the release v<version> and uploads them. The token is handled as in
# ship.sh (read from .env, never on a command line or in output).
set -euo pipefail
root="$(git rev-parse --show-toplevel)"; cd "$root"
REPO_SLUG="Himkush1414/ui-system"
version="$(python3 -c 'import json; print(json.load(open("app/src-tauri/tauri.conf.json"))["version"])')"
name="UISystem-${version}-x64"

# Nothing is published while the checklist is open.
if ! scripts/dev/win.sh 'node scripts/release/checklist.mjs; exit $LASTEXITCODE'; then
  [[ "${1:-}" == "--no-publish" ]] || { echo "release: stopped" >&2; exit 1; }
  echo "release: built for trying out only"
fi
out="release-out"; stage="$out/$name"

scripts/dev/win.sh -C app 'npx tauri build 2>&1 | Select-String -Pattern "error|warning: unused|Finished|Built" | Select-Object -First 20; exit $LASTEXITCODE'
scripts/dev/win.sh 'cargo build --release -p ui-system-watchdog 2>&1 | Select-String -Pattern "error|Finished"; exit $LASTEXITCODE'

# The exe must carry today's icon, every size of it.
python3 - <<'PY'
import struct, sys
ico = open("app/src-tauri/icons/icon.ico", "rb").read()
exe = open("target/release/ui-system.exe", "rb").read()
n = struct.unpack_from("<H", ico, 4)[0]
sizes = [struct.unpack_from("<II", ico, 6 + 16 * i + 8) for i in range(n)]
missing = [i for i, (size, at) in enumerate(sizes) if ico[at:at + size] not in exe]
if missing:
    sys.exit(f"release: {len(missing)} of {n} icon sizes in the exe are not those of icon.ico")
print(f"icon: all {n} sizes are in the exe PASS")
PY

# The notices must match what is linked in.
scripts/dev/win.sh 'node scripts/audit/licences.mjs --check; exit $LASTEXITCODE'

rm -rf "$stage" "$out/$name.zip" "$out/$name.zip.sha256"; mkdir -p "$stage"
cp target/release/ui-system.exe target/release/ui-system-watchdog.exe "$stage/"
cp -r themes "$stage/themes"
cp scripts/uninstall.ps1 LICENSE THIRD_PARTY_NOTICES.txt README.md "$stage/"
winstage="$(wslpath -w "$root/$stage")"; winzip="$(wslpath -w "$root/$out")\\$name.zip"
scripts/dev/win.sh "Compress-Archive -Path '$winstage\\*' -DestinationPath '$winzip' -Force"
setup="DreamUI-${version}-setup.exe"
scripts/dev/installer.sh "$stage" "$out/$setup"
for f in "$name.zip" "$setup"; do ( cd "$out" && sha256sum "$f" | awk '{print $1"  "$2}' > "$f.sha256" ); done
# The app's own updater (updater.rs) takes only what the owner's key has signed.
# UIS_UPDATE_KEY is the path of the private key, outside this folder
# (scripts/release/make-key.sh). Without it the release has no in-app update.
assets=("$setup" "$setup.sha256" "$name.zip" "$name.zip.sha256")
if [[ -n "${UIS_UPDATE_KEY:-}" ]]; then
  python3 scripts/release/sign.py "$out/$name.zip" "$version" "$UIS_UPDATE_KEY" "$out"
  assets+=(update.json update.sig)
else
  echo "release: UIS_UPDATE_KEY is not set: no in-app update for this one"
fi
echo "release: built $out/$setup ($(du -h "$out/$setup" | cut -f1)) and $out/$name.zip ($(du -h "$out/$name.zip" | cut -f1))"
[[ "${1:-}" == "--no-publish" ]] && exit 0

# Secret scan of the package's text files before anything is published.
if grep -rIlE 'github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{30,}' "$stage"; then echo "release: token pattern in package" >&2; exit 1; fi
if [[ -f .ship-denylist ]]; then
  while IFS= read -r l; do l="${l%$'\r'}"; [[ -z "$l" || "${l:0:1}" == "#" ]] && continue
    if grep -rIqiF -- "$l" "$stage"; then echo "release: personal-data rule matched in package text" >&2; exit 1; fi
  done < .ship-denylist
fi

GITHUB_TOKEN="${GITHUB_TOKEN:-$(grep -E '^GITHUB_TOKEN=' .env | head -1 | cut -d= -f2- | tr -d '\r\n"')}"
auth() { printf 'header = "Authorization: Bearer %s"\n' "$GITHUB_TOKEN"; }
api() { auth | curl -sS -K - -X "$1" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28" ${3:+-d "$3"} "https://api.github.com/repos/${REPO_SLUG}$2"; }
tag="v${version}"
rel="$(api GET "/releases/tags/$tag")"
id="$(echo "$rel" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("id",""))')"
if [[ -z "$id" ]]; then
  body="$(python3 -c 'import json, sys; v = sys.argv[2]; print(json.dumps({"tag_name": sys.argv[1], "target_commitish": "main", "name": f"Dream UI {v}", "body": open("packaging/windows/release-notes.md").read().replace("VERSION", v)}))' "$tag" "$version")"
  id="$(api POST /releases "$body" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')"
fi
# Replace assets of the same name.
api GET "/releases/$id/assets" | python3 -c 'import sys,json; [print(a["id"], a["name"]) for a in json.load(sys.stdin)]' | while read -r aid aname; do
  if [[ " ${assets[*]} " == *" $aname "* ]]; then api DELETE "/releases/assets/$aid" >/dev/null; fi
done
for f in "${assets[@]}"; do
  ctype=$([[ "$f" == *.zip ]] && echo application/zip || echo text/plain)
  auth | curl -sS -K - -X POST -H "Content-Type: $ctype" --data-binary @"$out/$f" \
    "https://uploads.github.com/repos/${REPO_SLUG}/releases/$id/assets?name=$f" | python3 -c 'import sys,json; d=json.load(sys.stdin); print("release: uploaded", d.get("name"), d.get("state"), d.get("message",""))'
done
echo "release: $tag published"
