#!/usr/bin/env bash
# installer.sh: packs a staged folder (scripts/dev/release.sh) as an installer.
#
#   scripts/dev/installer.sh <staged folder> <out.exe> [<test folder, as Windows says it>]
#
# With a test folder the installer knows no real place of Windows at all
# (scripts/test/fresh-install.ps1 -Setup).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
stage="$1"; out="$2"; test="${3:-}"
make="$(scripts/dev/nsis.sh)"
lists="target/installer${test:+-test}"; rm -rf "$lists"; mkdir -p "$lists" "$(dirname "$out")"
read -r version name < <(python3 -c 'import json; c = json.load(open("app/src-tauri/tauri.conf.json")); print(c["version"], c["productName"])')
python3 - "$stage" "$lists" "$version" <<'PY'
# Every file, by name: put in one by one, and taken out one by one.
import json, os, sys
from PIL import Image
stage, lists, version = sys.argv[1:]
files = sorted(os.path.relpath(os.path.join(d, f), stage).replace("/", "\\") for d, _, fs in os.walk(stage) for f in fs if f != "uninstall.ps1")
assert "ui-system.exe" in files and "ui-system-watchdog.exe" in files, "not a staged folder"
json.dump({"version": version, "by": "setup", "files": files + ["uninstall.exe"]}, open(f"{lists}/install.json", "w"), indent=1)
base = os.popen(f'wslpath -w "{os.path.abspath(stage)}"').read().strip()
here = os.popen(f'wslpath -w "{os.path.abspath(lists)}"').read().strip()
folders = sorted({os.path.dirname(f.replace("\\", "/")).replace("/", "\\") for f in files})
with open(f"{lists}/install.nsh", "w", encoding="utf-8-sig", newline="\r\n") as o:
    for d in folders:
        o.write('SetOutPath "$INSTDIR%s"\n' % ("\\" + d if d else ""))
        for f in files:
            if f.rpartition("\\")[0] == d:
                o.write(f'File "{base}\\{f}"\n')
    # Last: it says that this is a whole installation.
    o.write(f'SetOutPath "$INSTDIR"\nFile "{here}\\install.json"\n')
parents = {p for d in folders if d for p in ["\\".join(d.split("\\")[: n + 1]) for n in range(d.count("\\") + 1)]}
with open(f"{lists}/uninstall.nsh", "w", encoding="utf-8-sig", newline="\r\n") as o:
    o.writelines(f'Delete "$INSTDIR\\{f}"\n' for f in files)
    o.writelines(f'RMDir "$INSTDIR\\{d}"\n' for d in sorted(parents, key=lambda d: -d.count("\\")))
# The picture at the side, twice as large as it is shown at 100 %.
side = Image.new("RGB", (328, 628), (17, 17, 24))
for y in range(628):
    k = y / 627
    side.paste((int(24 + 30 * k), int(24 + 18 * k), int(40 + 62 * k)), (0, y, 328, y + 1))
logo = Image.open("app/src-tauri/icons/icon.png").convert("RGBA").resize((184, 184), Image.LANCZOS)
side.paste(logo, (72, 196), logo)
side.save(f"{lists}/side.bmp")
PY
w() { wslpath -w "$(realpath -m "$1")"; }
rm -f "$out"
"$make" /V2 /WX /INPUTCHARSET UTF8 "/DNAME=$name" "/DVERSION=$version" "/DVERSION4=$version.0" "/DSTAGE=$(w "$stage")" "/DLISTS=$(w "$lists")" \
  "/DOUT=$(w "$out")" "/DICON=$(w app/src-tauri/icons/icon.ico)" "/DSIDE=$(w "$lists/side.bmp")" ${test:+"/DTESTDIR=$test"} "$(w packaging/windows/installer.nsi)"
echo "installer: $out ($(du -h "$out" | cut -f1))"
