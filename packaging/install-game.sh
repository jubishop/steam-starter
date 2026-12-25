#!/usr/bin/env bash
# Installs an uploaded game on the Steam Machine. Deployment pipes this script to `bash -s` over SSH.
# Usage: install-game.sh TARGET ARCHIVE SLUG LAUNCHER
#
# The archive holds only the files that changed, plus a list of every file's checksum. Unchanged files
# are linked from the installed game. Nothing is replaced until every checksum matches.
set -euo pipefail

target=$1
archive=$2
slug=$3
launcher=$4
next=$target.next
previous=$target.previous
file_list=resources/deployed-files.sha256
new_launcher=resources/launcher.desktop
installed=0

cleanup() {
  status=$?
  if [ "$installed" -eq 0 ] && [ -e "$previous" ]; then
    rm -rf -- "$target"
    mv -- "$previous" "$target"
  fi
  rm -rf -- "$next"
  rm -f -- "$archive"
  exit "$status"
}
trap cleanup EXIT

# A deployment cut off by a power or network loss can leave the only working copy here.
if [ ! -e "$target" ] && [ -e "$previous" ]; then
  mv -- "$previous" "$target"
fi
rm -rf -- "$next" "$previous"
mkdir -p -- "$next"
# -m ignores the creator computer's file times, which cause warnings when the two clocks differ.
tar -xzmf "$archive" -C "$next"

while IFS= read -r line; do
  path=${line:66} # Skips the 64-character checksum and two spaces.
  if [ ! -e "$next/$path" ]; then
    mkdir -p -- "$(dirname -- "$next/$path")"
    ln -- "$target/$path" "$next/$path"
  fi
done < "$next/$file_list"
(cd -- "$next" && sha256sum --check --quiet "$file_list")

# Archives made on Windows don't record which files are programs.
for program in "$slug" "$slug-bin" chrome_crashpad_handler chrome-sandbox; do
  if [ -e "$next/$program" ]; then
    chmod 0755 "$next/$program"
  fi
done
test -x "$next/$slug"
test -x "$next/$slug-bin"
desktop-file-validate "$next/$new_launcher"

if [ -e "$target" ]; then
  mv -- "$target" "$previous"
fi
mv -- "$next" "$target"
installed=1
rm -rf -- "$previous"

if ! cmp -s -- "$target/$new_launcher" "$launcher"; then
  mkdir -p -- "$(dirname -- "$launcher")"
  cp -- "$target/$new_launcher" "$launcher"
  chmod 0644 "$launcher"
  update-desktop-database "$(dirname -- "$launcher")"
fi
