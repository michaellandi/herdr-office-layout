#!/bin/sh
# Simulates the upgrade from v1.0.0 and v1.1.0 to this checkout, in throwaway
# Herdr homes (/tmp/sim-*), never your own home. Exits non-zero if anything is
# lost or reset, and prints one PASS/FAIL line per check. The one reset that is
# expected, and checked as such: moving from a version whose floor block had
# send and enforce props to this one renames the office's storage file (Herdr
# names it after a hash of the block's props), once. Later updates keep it.
#
#   sh scripts/sim-upgrade.sh            files only: no Herdr window needed (scenarios 1, 4, 5, 7, 9, 10)
#   sh scripts/sim-upgrade.sh --live     also runs a real Herdr window against a private
#                                        herdr-core (scenarios 2, 3, 6, 8); takes about 6 minutes
#
# The old versions come from git archive of the tags v1.0.0 and v1.1.0. The old
# install is exactly what that version's README said: cp -R the mods, cp the layouts.
#
# Scenarios
#   1  fresh install, no prior office
#   2  v1.1.0 copy install, defaults, used for a while  -> this checkout            (--live)
#   3  v1.1.0 with send and enforce set in the layout props, a theme picked, a user theme,
#      a card permission record, a hand-edited layout    -> this checkout            (--live)
#   4  v1.0.0 copy install -> this checkout (skips a version)
#   5  install twice, --uninstall, install again: links, backups, restore
#   6  update loop: installed, then a new commit changes draw.js and the layout props,
#      install.sh --reload with the office open                                     (--live)
#   7  odd states: mods/office already a link elsewhere, a stale .bak, a path with a space,
#      HERDR_APP_HOME unset (default path under a temp HOME)
#   9  the notice for a layout with edits (and none for a stock layout of any release),
#      backups never inside mods/, a backup left in mods/ by an older install moved out
#  10  v1.4.0 copy install (the flat layout) -> this checkout (mods/office in folders):
#      the linked tree has no stale root files and the old copy is backed up; a
#      herdr-pkg-style merge (cp -R over the copy) does keep stale root files
#   8  Herdr closed during install, the window on another layout during --reload,  (--live)
#      and an install with the window open
# Not automated: looking at the window (the ◐ menu rows, seats as before). Take those
# screenshots by hand after scenario 3 or 6 (herdr-app shot, with HERDR_APP_HOME set to
# the sim home, which this script prints and keeps when it stops early).
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd)
LIVE=0; [ "${1:-}" = "--live" ] && LIVE=1
W=$(mktemp -d /tmp/sim-run.XXXXXX)
FAILS=0
ok() { echo "PASS  $*"; }
bad() { echo "FAIL  $*"; FAILS=$((FAILS + 1)); }
check() { # check <description> <command...>
  d="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$d"; else bad "$d"; fi
}
cleanup() {
  [ -n "${APPPID:-}" ] && kill "$APPPID" 2>/dev/null
  if [ "$LIVE" = 1 ]; then HOME=$W/corehome hc server stop >/dev/null 2>&1; fi
  rm -rf "$W"
}
trap cleanup EXIT

# The two old versions and a copy of this checkout we may commit to.
mkdir -p "$W/v100" "$W/v110"
git -C "$HERE" archive v1.0.0 | tar -x -C "$W/v100" || { echo "need the v1.0.0 tag"; exit 2; }
git -C "$HERE" archive v1.1.0 | tar -x -C "$W/v110" || { echo "need the v1.1.0 tag"; exit 2; }
mkdir -p "$W/v150"
git -C "$HERE" archive v1.5.0 | tar -x -C "$W/v150" || { echo "need the v1.5.0 tag"; exit 2; }
mkdir -p "$W/v140"
git -C "$HERE" archive v1.4.0 | tar -x -C "$W/v140" || { echo "need the v1.4.0 tag"; exit 2; }
git clone -q "$HERE" "$W/new" 2>/dev/null
git -C "$W/new" checkout -q "$(git -C "$HERE" rev-parse HEAD)" 2>/dev/null
NEW=$W/new

old_install() { # old_install <srcdir> <home>: the README's own steps for 1.0.0 and 1.1.0
  mkdir -p "$2/layouts" "$2/mods"
  ( cd "$1" && cp layouts/office.json layouts/office.svg "$2/layouts/" && cp -R mods/office mods/office-peek "$2/mods/" )
}
inst() { HERDR_APP_HOME="$H" sh "$NEW/scripts/install.sh" "$@"; }
TODAY=$(date +%Y%m%d)
nobak_in_mods() { ! ls "$H/mods" | grep -q bak; }
isnewlink() { [ "$(readlink "$H/$1")" = "$NEW/$1" ]; }
props() { # the floor block's props in $H/layouts/office.json
  python3 -c "
import json,sys
d=json.load(open('$H/layouts/office.json'))
def f(n):
    if n.get('id')=='office-floor': return n['content']['props']
    for c in n.get('children',[]):
        r=f(c)
        if r is not None: return r
print(json.dumps(f(d.get('root',d)),sort_keys=True))"
}
links_ok() {
  isnewlink layouts/office.json && isnewlink layouts/office.svg && isnewlink mods/office && isnewlink mods/office-peek
}

echo "== 1 fresh install"
H=$W/h1; mkdir -p "$H"
inst >/dev/null
check "1 all four links point into the checkout" links_ok
check "1 the stock floor block has no send or enforce props" test "$(props)" = '{}'
check "1 no backups were made" test ! -d "$H/data/office-backups" -a -z "$(ls "$H/layouts" "$H/mods" | grep bak)"

echo "== 4 v1.0.0 copy install"
H=$W/h4; old_install "$W/v100" "$H"
echo "keep me" > "$H/mods/office/mine.txt"
inst >"$W/out4"
check "4 links in place" links_ok
check "4 the old copies are backed up in data/office-backups" test -d "$H/data/office-backups/$TODAY/mods/office" -a -f "$H/data/office-backups/$TODAY/layouts/office.json"
check "4 nothing named .bak is left inside mods/" nobak_in_mods
check "4 a file the user added to the old mod folder is in the backup" test -f "$H/data/office-backups/$TODAY/mods/office/mine.txt"
check "4 a stock 1.0.0 layout gets no notice" test -z "$(grep NOTICE "$W/out4")"
inst --uninstall >/dev/null
check "4 uninstall puts the 1.0.0 copy back" test -f "$H/mods/office/mine.txt" -a ! -L "$H/mods/office"

echo "== 5 twice, uninstall, install again"
H=$W/h5; old_install "$W/v110" "$H"
inst >/dev/null; n1=$(find "$H/data/office-backups" | wc -l)
inst >/dev/null; n2=$(find "$H/data/office-backups" | wc -l)
check "5 a second run changes nothing and adds no backup" test "$n1" = "$n2"
inst --uninstall >/dev/null
check "5 uninstall removes every link" test ! -L "$H/mods/office" -a ! -L "$H/layouts/office.json"
check "5 and puts the 1.1.0 copies back" test -f "$H/mods/office/main.js" -a -f "$H/layouts/office.json"
inst >/dev/null
check "5 installing again links again" links_ok
check "5 the second install backed the copies up again, outside mods/" test -d "$H/data/office-backups/$TODAY/mods/office" && nobak_in_mods

echo "== 7 odd states"
H=$W/h7; mkdir -p "$H/mods" "$H/layouts" "$W/fork/mods/office"
ln -s "$W/fork/mods/office" "$H/mods/office"
mkdir "$H/mods/office-peek.bak-$TODAY"        # a stale backup an older install left in mods/
mkdir "$H/mods/office-peek"; echo x > "$H/mods/office-peek/mod.json"
inst >/dev/null
check "7 a link to a fork is backed up as a link, not deleted" test -L "$H/data/office-backups/$TODAY/mods/office" -a -d "$W/fork/mods/office"
check "7 a stale backup is moved out of mods/ and never overwritten" test -d "$H/data/office-backups/$TODAY/mods/office-peek" -a -d "$H/data/office-backups/$TODAY-2/mods/office-peek" && nobak_in_mods
check "7 links in place" links_ok
inst --uninstall >/dev/null
check "7 uninstall puts the fork link back" test "$(readlink "$H/mods/office")" = "$W/fork/mods/office"
mkdir -p "$W/with space"; git clone -q "$HERE" "$W/with space/co" 2>/dev/null
H=$W/h7b; mkdir -p "$H"
HERDR_APP_HOME="$H" sh "$W/with space/co/scripts/install.sh" >/dev/null 2>&1
check "7 a checkout path with a space installs" test "$(readlink "$H/mods/office")" = "$W/with space/co/mods/office"
HERDR_APP_HOME="$H" sh "$W/with space/co/scripts/install.sh" --uninstall >/dev/null 2>&1
check "7 and uninstalls" test ! -L "$H/mods/office"
mkdir -p "$W/fakehome/.config/herdr-app"
HOME="$W/fakehome" env -u HERDR_APP_HOME sh "$NEW/scripts/install.sh" >/dev/null 2>&1
check "7 with HERDR_APP_HOME unset it uses ~/.config/herdr-app" test -L "$W/fakehome/.config/herdr-app/mods/office"

echo "== 9 notices and backup places"
H=$W/h9a; mkdir -p "$H/layouts" "$H/mods"; cp "$W/v110/layouts/office.json" "$H/layouts/office.json"
inst >"$W/out9a"
check "9 a stock v1.1.0 layout gets no notice" test -z "$(grep NOTICE "$W/out9a")"
H=$W/h9b; mkdir -p "$H/layouts" "$H/mods"; sed 's/"send": false/"send": true/;s/"enforce": "show"/"enforce": "end"/' "$W/v110/layouts/office.json" > "$H/layouts/office.json"
inst >"$W/out9b"
check "9 a v1.1.0 layout with only send and enforce changed gets no notice" test -z "$(grep NOTICE "$W/out9b")"
H=$W/h9c; mkdir -p "$H/layouts" "$H/mods"; sed 's/"weight": 1$/"weight": 3/' "$W/v110/layouts/office.json" > "$H/layouts/office.json"
inst >"$W/out9c"
check "9 a hand-edited layout gets the notice, naming the backup" test -n "$(grep NOTICE "$W/out9c")" -a -n "$(grep "data/office-backups/$TODAY/layouts/office.json" "$W/out9c")"
check "9 and the edited file itself is in that backup" grep -q '"weight": 3' "$H/data/office-backups/$TODAY/layouts/office.json"
H=$W/h9d; mkdir -p "$H/layouts" "$H/mods/office.bak-20240101" "$H/mods/office-peek.bak-20240101-2"
inst >"$W/out9d"
check "9 an old in-mods backup is moved out, with a line saying so" test -d "$H/data/office-backups/20240101/mods/office" -a -d "$H/data/office-backups/20240101-2/mods/office-peek" -a -n "$(grep 'out of mods/' "$W/out9d")" && nobak_in_mods

echo "== 10 a copy of the flat layout -> mods/office in folders"
# Files at the root of mods/office that this checkout does not have there: what a
# merge of an old copy leaves behind (only main.js and pi-office.js (the Pi launcher the office starts Pi with) stay at the root now).
stale_root() { ( cd "$1" && ls | grep -E '\.(js|mjs|svg)$' | grep -vxE "main.js|pi-office.js" ); }
H=$W/h10; old_install "$W/v140" "$H"
check "10 the 1.4.0 copy has the flat files at the root" test -n "$(stale_root "$H/mods/office")"
inst >/dev/null
check "10 links in place" links_ok
check "10 the linked mods/office has no stale root files" test -z "$(stale_root "$H/mods/office")"
check "10 and has src/, mcp/ and assets/" test -f "$H/mods/office/src/draw.js" -a -f "$H/mods/office/mcp/office-say.mjs" -a -f "$H/mods/office/assets/cast/ada-sit.svg"
check "10 the old flat copy is in the backup" test -f "$H/data/office-backups/$TODAY/mods/office/draw.js"
check "10 the launchers kept their paths" test -f "$H/mods/office/office-say" -a -f "$H/mods/office/claude-resume"
H=$W/h10b; old_install "$W/v140" "$H"; cp -R "$NEW/mods/office/." "$H/mods/office/"
check "10 a merged copy (herdr-pkg style) keeps stale root files, as the CHANGELOG says" test -n "$(stale_root "$H/mods/office")"
check "10 and install.sh over it leaves none" sh -c 'HERDR_APP_HOME="$1" sh "$2/scripts/install.sh" >/dev/null 2>&1; cd "$1/mods/office" && test -z "$(ls | grep -E "\.(js|mjs|svg)$" | grep -vxE "main.js|pi-office.js")"' x "$H" "$NEW"

echo "== 11 a 1.5.0 copy install -> the layout with the Artifacts tab in the panel"
H=$W/h11; old_install "$W/v150" "$H"
mkdir -p "$H/layouts/.state"; echo '{"panel":{"size":420}}' > "$H/layouts/.state/office.json"
SIZE11=$(cat "$H/layouts/.state/office.json")
check "11 the 1.5.0 layout has no Artifacts tab" test -z "$(grep '"artifacts"' "$H/layouts/office.json")"
inst >"$W/out11"
check "11 a stock 1.5.0 layout gets no notice" test -z "$(grep NOTICE "$W/out11")"
check "11 the layout now has the Artifacts tab as the panel stack's third child" python3 - "$H/layouts/office.json" <<'PY'
import json, sys
def find(n, i):
    if n.get("id") == i: return n
    for c in n.get("children", []):
        r = find(c, i)
        if r: return r
body = find(json.load(open(sys.argv[1])), "panel-body")
ids = [c["id"] for c in body["children"]]
sys.exit(0 if ids == ["files", "changes", "artifacts"] else 1)
PY
check "11 the panel's saved size is kept" test "$(cat "$H/layouts/.state/office.json")" = "$SIZE11"
check "11 links in place" links_ok

if [ "$LIVE" = 1 ]; then
  command -v herdr-app >/dev/null || { echo "--live needs herdr-app"; exit 2; }
  # A private core under a throwaway HOME, so no real terminal or window is involved.
  mkdir -p "$W/corehome"
  export HOME_REAL=$HOME
  # Every wait below polls for what it needs and returns as soon as that is true; none is a
  # fixed sleep. Each has a limit, and running out of it is a FAIL line naming the step.
  now() { python3 -c 'import time; print(time.time())'; }
  waits() { # waits <secs> <step> <command...>: poll every 0.25 s until the command succeeds
    w_n=$(($1 * 4)); w_d=$2; shift 2; w_i=0
    while [ $w_i -lt $w_n ]; do "$@" >/dev/null 2>&1 && return 0; sleep 0.25; w_i=$((w_i + 1)); done
    bad "$w_d (still not so after ${w_n} polls)"; return 1
  }
  up() { HOME=$W/corehome HERDR_APP_HOME="$1" herdr-app status >/dev/null 2>&1; }
  gone() { [ -z "$(lsof -t "$1/herdr-app.sock" 2>/dev/null)" ]; }
  win_start() { # win_start <home>: an app window on that Herdr home; MARK is when it started
    MARK=$(now)
    ( HOME=$W/corehome HERDR_APP_HOME="$1" nohup herdr-app >"$1.log" 2>&1 & )
    waits 40 "the window on $1 answers" up "$1"
    HOME=$W/corehome HERDR_APP_HOME="$1" herdr-app do overlay.close '{"id":"frame-welcome"}' >/dev/null 2>&1
  }
  win_stop() { p=$(lsof -t "$1/herdr-app.sock" 2>/dev/null); [ -n "$p" ] && kill $p; waits 20 "the window on $1 closes" gone "$1"; }
  # saved_since: the running office has saved its whole state (seats and all, which it does
  # about 30 s after it starts) into its newest storage file since MARK.
  saved_since() { python3 - "$H" "$MARK" <<'PY'
import glob,json,os,sys
fs=sorted(glob.glob(sys.argv[1]+'/data/office/store-*.json'),key=os.path.getmtime)
sys.exit(0 if fs and os.path.getmtime(fs[-1])>=float(sys.argv[2]) and 'office.seats.v1' in json.load(open(fs[-1])) else 1)
PY
  }
  settled() { waits 120 "$1: the office saved its state" saved_since; }
  on_layout() { [ "$(ha status | python3 -c 'import json,sys;print(json.load(sys.stdin)["layout"])')" = "$1" ]; }
  space_is_not() { [ "$(ha status | python3 -c 'import json,sys;print(json.load(sys.stdin)["space"])')" != "$1" ]; }
  ha() { HOME=$W/corehome HERDR_APP_HOME="$H" herdr-app "$@"; }
  inst_live() { HOME=$W/corehome HERDR_APP_HOME="$H" sh "$NEW/scripts/install.sh" "$@"; }
  doc() { python3 -c "import json;print(json.load(open('$H/shared.json')).get('$1'))" 2>/dev/null; }
  store_keys() { python3 -c "
import json,glob
for f in sorted(glob.glob('$H/data/office/store-*.json')):
    print(f.split('/')[-1], ','.join(sorted(json.load(open(f)).keys())))"; }
  store_val() { # a key from the store the running office writes: the newest store file
    f=$(ls -t "$H"/data/office/store-*.json 2>/dev/null | head -n 1)
    [ -n "$f" ] && python3 -c "
import json
print(json.load(open('$f')).get('$1'))"; }
  store_files() { ls "$H"/data/office/store-*.json 2>/dev/null | sort; }
  desks() { # make a space with 3 shell desks, in it once it is the current space
    sp0=$(ha status | python3 -c 'import json,sys;print(json.load(sys.stdin)["space"])')
    ha do space.new '{"name":"alpha","folder":"/tmp"}' >/dev/null 2>&1
    waits 20 "the new space is current" space_is_not "$sp0"
    for t in 1 2 3; do ha do tab.new '{"focus":false}' >/dev/null 2>&1; done
  }
  set_props() { # set_props <send> <enforce> in $H's layout copy
    python3 - "$H/layouts/office.json" "$1" "$2" <<'PY'
import json,sys
p,send,enf=sys.argv[1:4]
d=json.load(open(p))
def walk(n):
    if n.get('id')=='office-floor': n['content']['props'].update({'send': send=='true','enforce': enf})
    for c in n.get('children',[]): walk(c)
walk(d.get('root',d)); json.dump(d,open(p,'w'),indent=2)
PY
  }
  seed_grants() { # a card permission record for t1, written into the store while the app is stopped
    python3 - "$H" <<'PY'
import json,glob,sys
for f in glob.glob(sys.argv[1]+'/data/office/store-*.json'):
    d=json.load(open(f)); d['office.grants.v1']=json.dumps({"t1":{"created":1,"hire":"helpers","max":4,"talk":"family"}}); json.dump(d,open(f,'w'))
PY
  }

  echo "== 2 v1.1.0 defaults, used for a while"
  H=$W/h2; mkdir -p "$H"; old_install "$W/v110" "$H"
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; desks; ha do office.theme-cyberpunk >/dev/null; settled "2 used for a while"
  win_stop "$H"; seed_grants
  F0=$(store_files); GR0=$(store_val office.grants.v1)
  inst_live >/dev/null
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; settled "2 after the update"
  # EXPECTED, once: the floor block's props changed (send and enforce are gone), so Herdr names
  # the office's storage file differently and everything in it (cast, seats, card permissions,
  # punch clock, lounge and room widths) starts over. The old file stays on disk untouched.
  check "2 expected one-time reset: the office writes a new storage file (the props changed)" test "$(store_files | wc -l | tr -d ' ')" -ge 2
  check "2 the old storage file is left on disk with the card permission record in it" grep -q 'office.grants.v1' "$(echo "$F0" | head -n 1)"
  check "2 expected one-time reset: the new store has no card permission record" test "$(store_val office.grants.v1)" != "$GR0"
  check "2 theme survived" test "$(doc office.theme)" = "cyberpunk"
  check "2 send stays off" test "$(doc office.send)" = "False"
  check "2 no Herdr errors" test "$(ha status | python3 -c 'import json,sys;print(json.load(sys.stdin)["errors"])')" = "[]"
  win_stop "$H"

  echo "== 3 v1.1.0 with changed props, a theme, a user theme, a hand-edited layout"
  H=$W/h3; mkdir -p "$H/office-themes/mine"; old_install "$W/v110" "$H"
  echo '{ "name": "Mine", "light": false, "colors": { "floor": "#1d2a1d" }, "assets": [] }' > "$H/office-themes/mine/theme.json"
  set_props true end
  python3 - "$H/layouts/office.json" <<'PY'
import json,sys
p=sys.argv[1]; d=json.load(open(p))
def walk(n):
    if n.get('id')=='office-top': n['size']={'weight':0.7}
    for c in n.get('children',[]): walk(c)
walk(d.get('root',d)); json.dump(d,open(p,'w'),indent=2)
PY
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; desks; ha do office.theme-starship >/dev/null; settled "3 used for a while"
  win_stop "$H"; seed_grants
  GR0=$(store_val office.grants.v1); TH0=$(doc office.theme)
  inst_live >"$W/out3"
  check "3 the notice for a hand-edited layout was printed" grep -q NOTICE "$W/out3"
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; settled "3 after the update"
  check "3 send: true carried over" test "$(doc office.send)" = "True"
  check "3 enforce: end carried over" test "$(doc office.enforce)" = "end"
  check "3 expected one-time reset: the card permission record starts over (new storage file)" test "$(store_val office.grants.v1)" != "$GR0"
  check "3 the theme survived" test "$(doc office.theme)" = "$TH0"
  check "3 the user theme folder is untouched" test -f "$H/office-themes/mine/theme.json"
  check "3 the hand-edited layout is kept in data/office-backups" test -f "$H/data/office-backups/$TODAY/layouts/office.json"
  check "3 and nothing named .bak is inside mods/" nobak_in_mods
  check "3 the office is on screen with no errors" test "$(ha status | python3 -c 'import json,sys;print(json.load(sys.stdin)["errors"])')" = "[]"
  win_stop "$H"

  echo "== 6 update loop with the window open, then 8 (other layout, closed, open)"
  H=$W/h6; mkdir -p "$H"; inst_live >/dev/null
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; desks; settled "6 used for a while"
  win_stop "$H"; seed_grants
  K0=$(store_keys); GR0=$(store_val office.grants.v1); F0=$(store_files)
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; waits 20 "6 the office layout is showing" on_layout office
  # Update 1: new code and a layout change that leaves the floor block's props alone.
  ( cd "$NEW" && git checkout -q -b sim-update && python3 - <<'PY'
import json
p='layouts/office.json'; d=json.load(open(p))
def walk(n):
    if n.get('id')=='office-top': n['size']={'weight':0.8}
    for c in n.get('children',[]): walk(c)
walk(d.get('root',d)); json.dump(d,open(p,'w'),indent=2)
s=open('mods/office/src/draw.js').read(); open('mods/office/src/draw.js','w').write(s.replace('child("HERDR OFFICE")','child("SIM UPDATED")'))
PY
    git -c user.email=sim@example.com -c user.name=sim commit -qam "sim update" )
  MARK=$(now)
  inst_live --reload | grep -q "reloaded" && ok "6 --reload switched layouts and back" || bad "6 --reload did not reload"
  settled "6 after --reload"
  check "6 the new code is loaded (draw.js)" grep -q 'SIM UPDATED' "$H/mods/office/src/draw.js"
  check "6 a second update that leaves the props alone keeps the store: the card permission record" test "$(store_val office.grants.v1)" = "$GR0"
  check "6 and the same store files, with the same keys" test "$(store_files)" = "$F0" -a "$(store_keys)" = "$K0"
  check "6 the person's switches are untouched" test "$(doc office.send)" = "False"
  # Update 2: the layout puts props back on the floor block. The person's switches still win;
  # the storage file is renamed again (Herdr hashes the props), which is why the stock layout has none.
  ( cd "$NEW" && python3 - <<'PY'
import json
p='layouts/office.json'; d=json.load(open(p))
def walk(n):
    if n.get('id')=='office-floor': n['content']['props'].update({'send': True,'enforce':'end'})
    for c in n.get('children',[]): walk(c)
walk(d.get('root',d)); json.dump(d,open(p,'w'),indent=2)
PY
    git -c user.email=sim@example.com -c user.name=sim commit -qam "sim props" )
  MARK=$(now); inst_live --reload >/dev/null; settled "6 after the second --reload"
  check "6 new layout props do not override the person's settings" test "$(doc office.send)" = "False"
  check "6 a props change does rename the storage file (why the stock layout has no send or enforce)" test "$(store_files)" != "$F0"
  ha do layout.switch '{"name":"main"}' >/dev/null; waits 20 "8 the main layout is showing" on_layout main
  inst_live --reload | grep -q "not showing" && ok "8 --reload with another layout showing says so and does nothing" || bad "8 --reload on another layout"
  win_stop "$H"
  inst_live >/dev/null; check "8 install with the window closed is fine" links_ok
  win_start "$H"; ha do layout.switch '{"name":"office"}' >/dev/null; waits 20 "8 the office layout is showing" on_layout office
  # The one fixed wait left: errors from the reinstall take a moment to show, and the
  # absence of an error cannot be polled for, so this gives them 3 s to appear.
  inst_live --uninstall >/dev/null; inst_live >/dev/null; sleep 3
  check "8 uninstall and install with the window open leave no errors" test "$(ha status | python3 -c 'import json,sys;print(json.load(sys.stdin)["errors"])')" = "[]"
  win_stop "$H"
fi

echo
if [ "$FAILS" = 0 ]; then echo "all checks passed"; else echo "$FAILS check(s) failed: something is lost or reset on upgrade"; fi
[ "$FAILS" = 0 ]
