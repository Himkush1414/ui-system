#!/usr/bin/env bash
# secret-scan.sh (test): what the allowlist lets through, and what it must not.
# In a repository of its own in the temp folder, with made-up words only.
set -uo pipefail
scan="$(cd "$(dirname "$0")/../dev" && pwd)/secret-scan.sh"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT; cd "$t"; git init -q .
printf '# made up\nzorbl\nq.zorbl@example.com\n' > .ship-denylist
printf 'data/towns.tsv\tZorblville\n' > .ship-allowlist
printf '.ship-*\n.env\n' > .gitignore
mkdir data; fails=0; n=0
try() { # try <pass|stop> <what> <file> <content>
  git rm -rq --cached . >/dev/null 2>&1; rm -rf data other.tsv notes.md; mkdir -p data
  printf "$4" > "$3"; git add -f "$3"; n=$((n + 1))
  for mode in --staged --all; do
    if "$scan" $mode >/dev/null 2>&1; then got=pass; else got=stop; fi
    [[ $got == "$1" ]] || { echo "FAIL $2 ($mode): $got, not $1"; fails=$((fails + 1)); }
  done
}
F=data/towns.tsv
try pass "an ordinary town"                    $F 'Oslo\t\tNO\n'
try pass "the allowed town, first cell"        $F 'Zorblville\t\tXX\n'
try pass "the allowed town, other cell"        $F 'Zörblville\tzorblville\tXX\n'
try stop "the word alone"                      $F 'Zorbl\t\tXX\n'
try stop "a longer cell"                       $F 'Zorblville 2\t\tXX\n'
try stop "a cell that only begins like it"     $F 'Zorblvill\t\tXX\n'
try stop "another town with the word"          $F 'Zorblstad\t\tXX\n'
try stop "the word beside the allowed town"    $F 'Zorblville\tzorbl\tXX\n'
try stop "the word on another line"            $F 'Zorblville\t\tXX\nzorbl\n'
try stop "in a list inside a cell"             $F 'X\t\tXX\ta|zorblville\n'
try stop "an address"                          $F 'Zorblville\tq.zorbl@example.com\n'
try stop "the allowed town in another file"    other.tsv 'Zorblville\t\tXX\n'
try stop "the allowed town in a text"          notes.md 'Zorblville\n'
try stop "a key beside the allowed town"       $F "Zorblville\tAKIA$(printf 'A%.0s' {1..16})\n"
try stop "the allowlist itself"                .ship-allowlist 'data/towns.tsv\tZorblville\n'
rm -f .ship-allowlist
try stop "without an allowlist"                $F 'Zorblville\t\tXX\n'
if ((fails)); then echo "secret scan: $fails FAIL"; exit 1; fi
echo "secret scan: PASS ($n cases, both modes)"
