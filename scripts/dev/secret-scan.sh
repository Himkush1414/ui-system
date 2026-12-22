#!/usr/bin/env bash
# secret-scan.sh — refuse to publish secrets or personal data.
#
#   secret-scan.sh --staged   scan what is staged for the next commit (default)
#   secret-scan.sh --all      scan every tracked file
#
# Checks: forbidden paths, the live token value from .env, well-known credential
# formats, and the personal patterns listed in the gitignored .ship-denylist
# (one case-insensitive literal per line). Matches are reported by rule and
# file only; the matched text is never printed.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"; cd "$root"
mode="${1:---staged}"

fail=0
report() { echo "secret-scan: BLOCKED — $1" >&2; fail=1; }

if [[ "$mode" == "--all" ]]; then
  files="$(git ls-files)"
  content() { cat -- "$1" 2>/dev/null || true; }
else
  files="$(git diff --cached --name-only --diff-filter=ACMR)"
  content() { git diff --cached -U0 -- "$1" | grep -E '^\+' | grep -vE '^\+\+\+ ' || true; }
fi

# 1. Forbidden paths
while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  case "$f" in
    .env|.env.*|*/.env|.ship-denylist|reference/*|*/reference/*|*.mp4|*.mov|*.mkv|*.avi|*.pem|*.pfx|*.p12|*.p8|*.key|*.pvk|*.snk|*.jks|*.keystore|*.cer|*.crt|*.der|*.minisign|*.log|*.dmp|*.mdmp|*.jsonl|*.db|*.sqlite*|*.reg|*.bak|*.pdf|*.docx|*.xlsx|*.msix|*.msixbundle|*.appx|*MONETIZATION*|*PRICING*|private/*|secrets/*)
      [[ "$f" == ".env.example" ]] || report "forbidden path: $f" ;;
  esac
done <<< "$files"

# 2. Patterns
token=""
[[ -f .env ]] && token="$(grep -E '^GITHUB_TOKEN=' .env | head -1 | cut -d= -f2- | tr -d '\r\n"' || true)"
declare -A rules=(
  [github-fine-grained-pat]='github_pat_[A-Za-z0-9_]{30,}'
  [github-token]='gh[pousr]_[A-Za-z0-9]{30,}'
  [aws-access-key]='AKIA[0-9A-Z]{16}'
  [private-key]='-----BEGIN ([A-Z]+ )?PRIVATE KEY-----'
  [updater-key]='untrusted comment: (rsign|minisign) encrypted secret key'
  [slack-token]='xox[baprs]-[A-Za-z0-9-]{10,}'
  [bearer-literal]='[Bb]earer [A-Za-z0-9_\-]{30,}'
)
deny=()
if [[ -f .ship-denylist ]]; then
  while IFS= read -r l; do l="${l%$'\r'}"; [[ -n "$l" && "${l:0:1}" != "#" ]] && deny+=("$l"); done < .ship-denylist
fi

while IFS= read -r f; do
  [[ -z "$f" || ! -e "$f" ]] && continue
  # skip binaries
  if [[ "$mode" == "--all" ]] && ! grep -Iq . -- "$f" 2>/dev/null; then continue; fi
  body="$(content "$f")"
  [[ -z "$body" ]] && continue
  if [[ -n "$token" ]] && grep -qF -- "$token" <<< "$body"; then report "live GitHub token in $f"; fi
  for r in "${!rules[@]}"; do
    if grep -qE -- "${rules[$r]}" <<< "$body"; then report "$r pattern in $f"; fi
  done
  for d in "${deny[@]}"; do
    if grep -qiF -- "$d" <<< "$body"; then report "personal-data rule #$(( $(printf '%s\n' "${deny[@]}" | grep -nxF -- "$d" | head -1 | cut -d: -f1) )) in $f"; fi
    if grep -qiF -- "$d" <<< "$f"; then report "personal-data rule in file name $f"; fi
  done
done <<< "$files"

if (( fail )); then echo "secret-scan: nothing was published." >&2; exit 1; fi
echo "secret-scan: clean ($(wc -l <<< "$files" | tr -d ' ') file(s), ${#deny[@]} personal rule(s))"
