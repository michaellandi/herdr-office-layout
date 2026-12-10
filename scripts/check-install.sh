#!/bin/sh
# Checks scripts/install.sh in a temporary Herdr home. Run: sh scripts/check-install.sh
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
inst() { HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" "$@"; }

mkdir -p "$T/home/layouts" "$T/home/mods" "$T/fork/mods/office" "$T/fork/mods/office-peek"
echo fork > "$T/fork/mods/office/main.js"
echo own-layout > "$T/home/layouts/office.json"

# A link to the user's own fork, and a real file, are both in the way.
ln -s "$T/fork/mods/office" "$T/home/mods/office"
ln -s "$T/fork/mods/office-peek" "$T/home/mods/office-peek"
inst > "$T/out" || fail "install failed"
[ "$(readlink "$T/home/mods/office")" = "$here/mods/office" ] || fail "mods/office is not linked to the checkout"
[ -d "$T/fork/mods/office" ] && [ -f "$T/fork/mods/office/main.js" ] || fail "the fork itself was touched"
set -- "$T"/home/mods/office.bak-*
[ -L "$1" ] && [ "$(readlink "$1")" = "$T/fork/mods/office" ] || fail "the fork's link was not backed up as a link"
set -- "$T"/home/layouts/office.json.bak-*
[ -f "$1" ] && [ "$(cat "$1")" = "own-layout" ] || fail "the real file was not backed up"

# Run again: our own links are replaced or kept, nothing new is backed up.
n=$(ls "$T/home/mods" | grep -c bak) || n=0
inst > /dev/null || fail "second install failed"
[ "$(ls "$T/home/mods" | grep -c bak)" = "$n" ] || fail "a second install made more backups"

# A link into the checkout from an older run is simply replaced, not backed up.
rm "$T/home/layouts/office.svg"; ln -s "$here/layouts/old-name.svg" "$T/home/layouts/office.svg"
inst > /dev/null || fail "install over an old link failed"
[ "$(readlink "$T/home/layouts/office.svg")" = "$here/layouts/office.svg" ] || fail "an old link of ours was not replaced"
ls "$T"/home/layouts/office.svg.bak-* > /dev/null 2>&1 && fail "our own old link was backed up"

# Uninstall puts the fork's link and the real file back.
inst --uninstall > /dev/null || fail "uninstall failed"
[ -L "$T/home/mods/office" ] && [ "$(readlink "$T/home/mods/office")" = "$T/fork/mods/office" ] || fail "the fork's link was not restored"
[ "$(cat "$T/home/layouts/office.json")" = "own-layout" ] || fail "the real file was not restored"

# A checkout that is not this repo is refused.
mkdir "$T/other"
if HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" "$T/other" > /dev/null 2>&1; then fail "a foreign checkout was accepted"; fi
echo "install ok"
