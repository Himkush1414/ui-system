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
cd /mnt/c   # avoid UNC cwd warnings
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "
\$ErrorActionPreference = 'Continue'
\$env:Path = \"\$env:USERPROFILE\\.cargo\\bin;\" + \$env:Path
Set-Location -LiteralPath '$winpath'
$cmd
exit \$LASTEXITCODE
" 2>&1 | tr -d '\r'
exit "${PIPESTATUS[0]}"
