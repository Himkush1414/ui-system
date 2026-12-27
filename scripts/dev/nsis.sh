#!/usr/bin/env bash
# nsis.sh: the tool that packs the installer (NSIS, open source, zlib licence), in
# target/tools: build output, in no way installed. The copy Tauri itself uses,
# taken only when its checksum is the one written here. Prints makensis' path.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
v=3.13
sha1=db14f8af2ea346b786c6ae19343f61aaf5e09b8e # as in tauri-bundler's own source
dir="target/tools/nsis-$v"
if [[ ! -f "$dir/makensis.exe" ]]; then
  mkdir -p target/tools; zip="target/tools/nsis-$v.zip"
  curl -fsSL --max-time 120 -o "$zip" "https://github.com/tauri-apps/binary-releases/releases/download/nsis-$v/nsis-$v.zip"
  echo "$sha1  $zip" | sha1sum -c --quiet - || { rm -f "$zip"; echo "nsis: not the file it should be" >&2; exit 1; }
  python3 -I -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$zip" target/tools
  rm -f "$zip"
fi
echo "$dir/makensis.exe"
