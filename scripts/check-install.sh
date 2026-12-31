#!/bin/sh
# Checks scripts/install.sh in a temporary Herdr home. Run: sh scripts/check-install.sh
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
today=$(date +%Y%m%d)
fresh() { rm -rf "$T/home"; mkdir -p "$T/home/layouts" "$T/home/mods"; }
inst() { HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" "$@"; }
BK="$T/home/data/office-backups"
nobak() { # no folder with .bak in its name inside mods/
  ! ls "$T/home/mods" | grep -q 'bak'
}

mkdir -p "$T/fork/mods/office" "$T/fork/mods/office-peek"
echo fork > "$T/fork/mods/office/main.js"

# The stock layouts have no send or enforce props on the floor block (so the store file keeps its name).
grep -q '"send"\|"enforce"' "$here/layouts/office.json" "$here/layouts/office-demo.json" && fail "a stock layout still has send or enforce props"

# A link to the user's own fork, and a real file, are both in the way.
fresh
echo own-layout > "$T/home/layouts/office.json"
ln -s "$T/fork/mods/office" "$T/home/mods/office"
ln -s "$T/fork/mods/office-peek" "$T/home/mods/office-peek"
inst > "$T/out" || fail "install failed"
[ "$(readlink "$T/home/mods/office")" = "$here/mods/office" ] || fail "mods/office is not linked to the checkout"
[ -d "$T/fork/mods/office" ] && [ -f "$T/fork/mods/office/main.js" ] || fail "the fork itself was touched"
nobak || fail "a backup was left inside mods/"
b="$BK/$today/mods/office"
[ -L "$b" ] && [ "$(readlink "$b")" = "$T/fork/mods/office" ] || fail "the fork's link was not backed up as a link in data/office-backups"
b="$BK/$today/layouts/office.json"
[ -f "$b" ] && [ "$(cat "$b")" = "own-layout" ] || fail "the real layout file was not backed up in data/office-backups"
grep -q "NOTICE" "$T/out" || fail "no notice for a layout that is not a stock copy"
[ "$(grep -c "NOTICE:" "$T/out")" = 1 ] || fail "the notice was printed for something other than the layout file"
grep -q "$BK/$today/layouts/office.json" "$T/out" || fail "the notice does not say where the backup is"

# Run again: our own links are kept, nothing new is backed up.
n=$(find "$BK" | wc -l)
inst > "$T/out2" || fail "second install failed"
[ "$(find "$BK" | wc -l)" = "$n" ] || fail "a second install made more backups"
grep -q "NOTICE" "$T/out2" && fail "a second install repeated the notice"

# A link into the checkout from an older run is simply replaced, not backed up.
rm "$T/home/layouts/office.svg"; ln -s "$here/layouts/old-name.svg" "$T/home/layouts/office.svg"
inst > /dev/null || fail "install over an old link failed"
[ "$(readlink "$T/home/layouts/office.svg")" = "$here/layouts/office.svg" ] || fail "an old link of ours was not replaced"
[ -e "$BK/$today/layouts/office.svg" ] && fail "our own old link was backed up"

# Uninstall puts the fork's link and the real file back, from data/office-backups.
inst --uninstall > /dev/null || fail "uninstall failed"
[ -L "$T/home/mods/office" ] && [ "$(readlink "$T/home/mods/office")" = "$T/fork/mods/office" ] || fail "the fork's link was not restored"
[ "$(cat "$T/home/layouts/office.json")" = "own-layout" ] || fail "the real file was not restored"
[ -e "$BK/$today/layouts/office.json" ] && fail "the restored backup was left behind"

# A second backup on the same day gets its own folder (-2); the first is not overwritten.
fresh
inst > /dev/null
rm "$T/home/mods/office"; mkdir "$T/home/mods/office"; echo first > "$T/home/mods/office/x"
inst > /dev/null
rm "$T/home/mods/office"; mkdir "$T/home/mods/office"; echo second > "$T/home/mods/office/x"
inst > /dev/null
[ "$(cat "$BK/$today/mods/office/x")" = first ] || fail "the first same-day backup was overwritten"
[ "$(cat "$BK/$today-2/mods/office/x")" = second ] || fail "the second same-day backup did not go to <date>-2"
nobak || fail "a backup was left inside mods/"
inst --uninstall > /dev/null
[ "$(cat "$T/home/mods/office/x")" = second ] || fail "uninstall did not restore the newest backup"

# Uninstall picks the newest folder even when its name is longer (-10 after -9, a later date).
fresh
for d in 20240101 20240102-2 20240102-10 20240102-9; do mkdir -p "$BK/$d/mods/office"; echo "$d" > "$BK/$d/mods/office/day"; done
inst --uninstall > /dev/null
[ "$(cat "$T/home/mods/office/day")" = "20240102-10" ] || fail "uninstall did not pick the newest backup folder"

# A backup an older version left inside mods/ is moved out, with a line saying so.
fresh
mkdir "$T/home/mods/office.bak-20240101" "$T/home/mods/office-peek.bak-20240101-2"
echo old > "$T/home/mods/office.bak-20240101/main.js"
inst > "$T/out" || fail "install with old backups failed"
nobak || fail "an old backup is still inside mods/"
[ "$(cat "$BK/20240101/mods/office/main.js")" = old ] || fail "the old backup was not moved to data/office-backups"
[ -d "$BK/20240101-2/mods/office-peek" ] || fail "the old peek backup was not moved with its date"
grep -q "out of mods/" "$T/out" || fail "no line about moving the old backup"
inst --uninstall > /dev/null
[ -f "$T/home/mods/office/main.js" ] && [ "$(cat "$T/home/mods/office/main.js")" = old ] || fail "uninstall did not restore a rescued old backup"

# Stock layouts get no notice: this checkout's, and (when the tags are here) every release's,
# also with the old send and enforce props changed.
fresh
cp "$here/layouts/office.json" "$T/home/layouts/office.json"
inst > "$T/out" || fail "install over a stock layout failed"
grep -q "NOTICE" "$T/out" && fail "a stock layout got a notice"
tags=$(git -C "$here" tag 2>/dev/null || true)
if [ -z "$tags" ]; then
  echo "note: no release tags in this checkout; skipping the older-release layout checks"
else
  for t in $tags; do
    fresh
    git -C "$here" show "$t:layouts/office.json" > "$T/home/layouts/office.json" 2>/dev/null || continue
    inst > "$T/out" || fail "install over the $t layout failed"
    grep -q "NOTICE" "$T/out" && fail "the stock $t layout got a notice"
    [ -f "$BK/$today/layouts/office.json" ] || fail "the $t layout was not backed up"
  done
  last=$(echo "$tags" | tail -n 1)
  fresh
  git -C "$here" show "$last:layouts/office.json" | sed 's/"send": false/"send": true/;s/"enforce": "show"/"enforce": "end"/' > "$T/home/layouts/office.json"
  inst > "$T/out" || fail "install over a layout with send and enforce changed failed"
  grep -q "NOTICE" "$T/out" && fail "a layout that only changes send and enforce got a notice"
  # One edited number is an edit.
  fresh
  git -C "$here" show "$last:layouts/office.json" | sed 's/"weight": 1$/"weight": 2/' > "$T/home/layouts/office.json"
  inst > "$T/out" || fail "install over an edited layout failed"
  grep -q "NOTICE" "$T/out" || fail "an edited layout got no notice"
  [ "$(cat "$BK/$today/layouts/office.json")" != "$(git -C "$here" show "$last:layouts/office.json")" ] || fail "the edited layout was not the one backed up"
fi

# The app's command when ~/.local/bin is not on PATH (Herdr's installer links it
# there and only prints a hint): found in the home, used for --reload and the hints.
fresh
mkdir -p "$T/fakehome/.local/bin"
cat > "$T/fakehome/.local/bin/herdr-app" <<EOS
#!/bin/sh
echo "\$*" >> "$T/app-calls"
[ "\$1" = status ] && echo '{"layout": "office"}'
exit 0
EOS
chmod +x "$T/fakehome/.local/bin/herdr-app"
: > "$T/home/layouts/main.json"
rm -f "$T/app-calls"
HOME="$T/fakehome" PATH=/usr/bin:/bin HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" --reload > "$T/out" || fail "install --reload with the app only in ~/.local/bin failed"
grep -q '^status' "$T/app-calls" || fail "--reload did not ask the app in ~/.local/bin"
[ "$(grep -c 'layout.switch' "$T/app-calls")" = 2 ] || fail "--reload did not switch away and back through the app in ~/.local/bin"
grep -q "reloaded the office" "$T/out" || fail "--reload did not say it reloaded"
grep -q "$T/fakehome/.local/bin/herdr-app do layout.switch" "$T/out" || fail "the hint does not name the app by its path when it is not on PATH"
grep -q "Settings > Look" "$T/out" || fail "the hint does not mention Settings > Look"
# On PATH, it is named herdr-app and the one on PATH is used.
mkdir -p "$T/onpath"
cp "$T/fakehome/.local/bin/herdr-app" "$T/onpath/herdr-app"
sed -i.bak "s#app-calls#app-calls-path#" "$T/onpath/herdr-app" && rm -f "$T/onpath/herdr-app.bak"
HOME="$T/fakehome" PATH="$T/onpath:/usr/bin:/bin" HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" --reload > "$T/out" || fail "install --reload with herdr-app on PATH failed"
[ -s "$T/app-calls-path" ] || fail "the herdr-app on PATH was not the one used"
grep -q "with: herdr-app do layout.switch" "$T/out" || fail "the hint does not say herdr-app when it is on PATH"
# Nowhere at all: said plainly, pointing at Settings > Look (only where no Herdr app is installed system-wide).
if [ ! -x /Applications/Herdr.app/Contents/MacOS/Herdr ]; then
  mkdir -p "$T/emptyhome"
  HOME="$T/emptyhome" PATH=/usr/bin:/bin HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" --reload > "$T/out" || fail "install without the app command failed"
  grep -q "herdr-app command was not found" "$T/out" || fail "no plain note when the app command is nowhere"
  grep -q "Settings > Look" "$T/out" || fail "the note does not point at Settings > Look"
fi

# A checkout that is not this repo is refused.
mkdir "$T/other"
if HERDR_APP_HOME="$T/home" sh "$here/scripts/install.sh" "$T/other" > /dev/null 2>&1; then fail "a foreign checkout was accepted"; fi
echo "install ok"
