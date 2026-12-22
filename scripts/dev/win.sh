#!/usr/bin/env bash
# win.sh — run a PowerShell command natively on Windows from WSL, in the repo
# (or a sub-folder), with cargo on PATH.
#
#   scripts/dev/win.sh [-C sub/dir] '<powershell command>'
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
sub=""
if [[ "${1:-}" == "-C" ]]; then sub="$2"; shift 2; fi
winpath="$(wslpath -w "$root/$sub")"
cmd="${1:?usage: win.sh [-C dir] '<powershell command>'}"
# Temporary files (the test browser's profiles, compilers) go to .tmp,
# never to the system drive: a full C: is bad for Windows. clean-tmp.sh empties it.
mkdir -p "$root/.tmp"
tmp="$(wslpath -w "$root/.tmp")"
cd /mnt/c   # avoid UNC cwd warnings
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "
\$ErrorActionPreference = 'Continue'
(Get-Process -Id \$PID).PriorityClass = 'BelowNormal' # what it starts is the same
\$env:Path = \"\$env:USERPROFILE\\.cargo\\bin;\" + \$env:Path
\$env:TEMP = \$env:TMP = '$tmp'
Set-Location -LiteralPath '$winpath'
$cmd
exit \$LASTEXITCODE
" 2>&1 | tr -d '\r'
exit "${PIPESTATUS[0]}"
