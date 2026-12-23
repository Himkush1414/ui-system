#!/usr/bin/env bash
# make-key.sh: the owner makes the update key, once.
#
#   scripts/release/make-key.sh /a/safe/place/dream-ui-update.pem
#
# The private key is written there, with a password, and nowhere else: keep a
# copy, it cannot be made again. Only the public half goes into the app.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
key="$(realpath -m "${1:?where to put the private key}")"
case "$key" in "$root"/*) echo "make-key: not inside the repository" >&2; exit 1;; esac
[[ -e "$key" ]] && { echo "make-key: $key exists, nothing was changed" >&2; exit 1; }
umask 077
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -aes256 -out "$key"
openssl pkey -in "$key" -pubout -outform DER | tail -c 64 | od -An -v -tx1 | tr -d ' \n' > "$root/app/src-tauri/data/update-key.txt"
echo "make-key: private key in $key; public key in app/src-tauri/data/update-key.txt"
