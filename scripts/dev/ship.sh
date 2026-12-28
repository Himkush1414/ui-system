#!/usr/bin/env bash
# ship.sh — one change = one branch = one PR = one merge.
#
#   scripts/dev/ship.sh "<commit message>" [branch-slug] [-- path ...]
#
# With "-- path ..." only those paths are staged; everything else stays as is.
#
# RESUME_PR=<number>: finish an open PR. Run it on that PR's branch, with main
# merged in; the change becomes one more commit there and the PR is merged.
#
# 1. stages everything, 2. scans for secrets / personal data, 3. commits on a new
# branch, 4. pushes it, 5. opens a PR, 6. merges it into main (fast-forward), 7. syncs
# local main. The token is read from .env into this process only. It is never
# written to a remote URL, to git config, or to output: git gets it through an
# inline credential helper that reads the environment, and curl reads its auth
# header from stdin.
set -euo pipefail

REPO_SLUG="Himkush1414/ui-system"
REMOTE_URL="https://github.com/${REPO_SLUG}.git"
AUTHOR_NAME="Himkush1414"
AUTHOR_EMAIL="200754726+Himkush1414@users.noreply.github.com"

root="$(git rev-parse --show-toplevel)"
cd "$root"

msg="${1:?usage: ship.sh \"commit message\" [branch-slug] [-- path ...]}"
paths=()
if (( $# >= 2 )) && [[ "$2" != "--" ]]; then slug_arg="$2"; else slug_arg=""; fi
for ((i=1; i<=$#; i++)); do if [[ "${!i}" == "--" ]]; then paths=("${@:i+1}"); break; fi; done
slug="${slug_arg:-$(echo "$msg" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g' | cut -c1-48)}"
branch="change/${slug}-$(date -u +%Y%m%d%H%M%S)"

if [[ -z "${GITHUB_TOKEN:-}" ]]; then
  [[ -f .env ]] || { echo "ship: .env missing" >&2; exit 2; }
  GITHUB_TOKEN="$(grep -E '^GITHUB_TOKEN=' .env | head -1 | cut -d= -f2- | tr -d '\r\n"')"
  export GITHUB_TOKEN
fi
[[ -n "$GITHUB_TOKEN" ]] || { echo "ship: GITHUB_TOKEN empty" >&2; exit 2; }

api() { # api METHOD PATH [JSON]
  # A GET is tried again (up to 4 times) when GitHub answers with no JSON (its
  # API sometimes returns 503 for a moment); a POST/PUT is sent once.
  local method="$1" path="$2" data="${3:-}" out tries=1
  [[ "$method" == GET ]] && tries=4
  for ((i = 1; i <= tries; i++)); do
    out="$(printf 'header = "Authorization: Bearer %s"\n' "$GITHUB_TOKEN" |
      curl -sS -K - -X "$method" -H "Accept: application/vnd.github+json" \
        -H "X-GitHub-Api-Version: 2022-11-28" ${data:+-d "$data"} \
        "https://api.github.com/repos/${REPO_SLUG}${path}")" || true
    if python3 -c 'import sys,json; json.loads(sys.argv[1])' "$out" 2>/dev/null; then break; fi
    (( i < tries )) && sleep 3
  done
  printf '%s' "$out"
}
gitauth() {
  git -c credential.helper= \
      -c 'credential.helper=!f() { test "$1" = get && echo username=x-access-token && echo "password=$GITHUB_TOKEN"; }; f' \
      "$@"
}
# Read a field; an answer that is not JSON reads as empty (never a crash
# half way through a ship).
json() { python3 -c "import sys,json
try: d=json.load(sys.stdin)
except ValueError: d={}
print($1)"; }

# ---------------------------------------------------------------- stage
if (( ${#paths[@]} )); then git add -A -- "${paths[@]}"; else git add -A; fi
if git diff --cached --quiet; then echo "ship: nothing to commit"; exit 0; fi

# ---------------------------------------------------------------- scan
"$root/scripts/dev/secret-scan.sh" --staged
# What goes out, to be read: no file that was not meant (docs/STANDING-RULES.md).
git diff --cached --stat | tail -40

# ---------------------------------------------------------------- checks
# Finishing an open PR, all that it brings counts, not only what is new now: on 28
# December 2026 a merge of notes let PR 272 in before its check had run to the end.
since=(); [[ -z "${RESUME_PR:-}" ]] || since=(refs/remotes/origin/main)
if git diff --cached --name-only "${since[@]}" | grep -qvE '^(docs/|README|PRIVACY|SUPPORT|LICENSE|\.gitignore|assets/)'; then
  [[ "${NO_MERGE:-}" == 1 ]] || "$root/scripts/dev/check.sh"
fi

# ---------------------------------------------------------------- commit + push
remote_main="$(gitauth ls-remote "$REMOTE_URL" refs/heads/main | cut -f1 || true)"
GIT_AUTHOR_NAME="$AUTHOR_NAME" GIT_AUTHOR_EMAIL="$AUTHOR_EMAIL" \
GIT_COMMITTER_NAME="$AUTHOR_NAME" GIT_COMMITTER_EMAIL="$AUTHOR_EMAIL" \
  git commit -q -m "$msg" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"

if [[ -z "$remote_main" ]]; then
  # Empty repository: the very first commit becomes main (nothing to PR against).
  git branch -M main
  gitauth push -q "$REMOTE_URL" main:main
  echo "ship: bootstrapped main"
  exit 0
fi

if [[ -n "${RESUME_PR:-}" ]]; then
  branch="$(git branch --show-current)"
  [[ "$branch" == change/* ]] || { echo "ship: RESUME_PR needs the PR's own branch checked out" >&2; exit 2; }
else
  git branch -m "$branch" 2>/dev/null || git checkout -q -b "$branch"
fi
# Nobody's own name or address goes out with a commit (a merge made by hand has
# the name git knows on this PC).
if [[ -n "$remote_main" ]] && git log --format='%ae%n%ce' "HEAD" --not "$remote_main" 2>/dev/null | grep -qvE '@users\.noreply\.github\.com$'; then
  echo "ship: a commit on this branch has another author than ${AUTHOR_NAME}; nothing was pushed" >&2; exit 6
fi
if ! push_out="$(gitauth push -q "$REMOTE_URL" "HEAD:refs/heads/${branch}" 2>&1)"; then
  echo "$push_out" | grep -vE '^remote:( |$)' >&2; echo "ship: push failed" >&2; exit 5
fi

if [[ -n "${RESUME_PR:-}" ]]; then
  pr="$RESUME_PR"
else
body="$(python3 -c 'import json,sys; print(json.dumps({"title":sys.argv[1],"head":sys.argv[2],"base":"main","body":"Single change shipped by scripts/dev/ship.sh. Secret scan passed.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"}))' "$msg" "$branch")"
pr_json="$(api POST /pulls "$body")"
pr="$(echo "$pr_json" | json 'd.get("number","")')"
[[ -n "$pr" ]] || { echo "ship: PR creation failed: $(echo "$pr_json" | json 'd.get("message")')" >&2; exit 3; }
fi

# NO_MERGE=1: half-done work stays on its branch with the PR open; local main
# goes back to the remote main (the branch keeps the work).
if [[ "${NO_MERGE:-}" == 1 ]]; then
  gitauth fetch -q "$REMOTE_URL" main:refs/remotes/origin/main
  git checkout -q -B main refs/remotes/origin/main
  echo "ship: PR #$pr open, not merged ($branch)"
  exit 0
fi
# Merge by fast-forwarding main to the PR's own commit (author and committer are
# both the noreply address); GitHub then marks the PR merged by itself. Any merge
# done by GitHub's API (squash, rebase or merge commit) stamps the token owner's
# primary email on the commit, which would make it public. The API merge is only
# the fallback, for when main has moved on (or is protected) and a plain push is refused.
if gitauth push -q "$REMOTE_URL" "HEAD:refs/heads/main" 2>/dev/null; then
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    merged="$(api GET "/pulls/${pr}" | json 'd.get("merged",False)')"
    [[ "$merged" == "True" ]] && break; sleep 2
  done
  [[ "$merged" == "True" ]] || echo "ship: main fast-forwarded, but PR #$pr does not show merged yet" >&2
else
  echo "ship: fast-forward refused; merging through the API (the commit will carry GitHub's email)" >&2
  merge_json="$(api PUT "/pulls/${pr}/merge" '{"merge_method":"rebase"}')"
  merged="$(echo "$merge_json" | json 'd.get("merged",False)')"
  [[ "$merged" == "True" ]] || { echo "ship: merge of PR #$pr failed: $(echo "$merge_json" | json 'd.get("message")')" >&2; exit 4; }
fi

# ---------------------------------------------------------------- sync local main
gitauth fetch -q "$REMOTE_URL" main:refs/remotes/origin/main
git checkout -q -B main refs/remotes/origin/main
git branch -q -D "$branch" 2>/dev/null || true   # local only; the remote branch is kept
echo "ship: PR #$pr merged ($branch)"
