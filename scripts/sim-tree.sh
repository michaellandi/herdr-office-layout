#!/bin/sh
# End to end check of the permission tree (hire, limit and talk that follow
# the helper tree), in a throwaway Herdr home and private herdr-cores. It never
# touches your own Herdr window, your default core, or any of your terminals:
# every hc and herdr-app call below runs with HC_SESSION set to a session of
# its own, and the home is under /tmp. Exits non-zero if any step fails; prints
# one PASS or FAIL line per step. It takes about 12 minutes.
#
#   sh scripts/sim-tree.sh              run everything
#   SIM_PARTS=2 sh scripts/sim-tree.sh  only part 2 (1 or 2)
#   SIM_KEEP=1 sh scripts/sim-tree.sh   leave the homes and cores up at the end (for looking at the window);
#                                       prints how to clean them
#
# How it works. The mod runs in a real window on the private core. A small hook
# is added to the COPY of the mod in the throwaway home (never to this checkout):
# every 0.7 s the floor reads a command file and writes what it computes (the
# flags, the budget line text, every agent's effective switches) into the
# shared document office.simDump. The commands call the floor's own functions:
#   perm       the desk card's switches (setPerm)
#   helperperm what a helper window's switches do: writes the shared document
#              office.helperPerm exactly as the window does (askHelperPerm), so
#              the floor's own clamping and recording code runs
#   promote    the helper window's Promote to desk
#   doc        sets a shared document (the enforce switch)
# Real clicks cannot be driven from a shell; everything else is the real path.
#
# Part 1 (core A, plus core B as a second machine)
#   1  labels on every level read the effective values
#   2  a 4th and 5th helper deep in the tree: the newest two are flagged, "5 of 3, 2 over"
#   3  enforce end: exactly the newest extras are ended; raising the limit ends nothing more
#   4  narrow a middle helper (no hiring): descendants follow, its own helpers are flagged; widen back
#   5  revoke at the desk, then restore: every level returns to the restored values
#   6  promote a mid-tree helper to a desk: keeps what it inherited, its subtree follows it
#   6b talk family: office.root labels on every level, the promoted subtree is NOT family of the old tree,
#      by the floor and by office-say's mention check (flagged as outside office.talk=family)
#   7  a helper writes office.hire=helpers itself: named, not counted, written back, never ended
#   8  a second machine: a tree on it gets the right labels, and office.root in the remote core's own form;
#      office-say's mention check agrees from both machines (label vs label, across machines)
# Part 2 (core C): upgrade safety, with records and labels shaped like 1.2.0's
#   9  nothing is ended on the first run (only flagged), old records read correctly, a desk whose
#      labels say more than its card leaves its tree's labels alone; the first change by the person
#      lets ending start
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd)
for tool in hc herdr-app python3 node lsof; do
  command -v "$tool" >/dev/null || { echo "need $tool"; exit 2; }
done
LOGS=/tmp/inherit-test
mkdir -p "$LOGS"
W=$(mktemp -d "$LOGS/run.XXXXXX")
SA=simtree$$a; SB=simtree$$b; SC=simtree$$c
FAILS=0
ok() { echo "PASS  $*"; }
bad() { echo "FAIL  $*"; FAILS=$((FAILS + 1)); }

stop_app() { # stop_app <home>: only the window on that home
  p=$(lsof -t "$1/herdr-app.sock" 2>/dev/null | head -n 1)
  [ -n "$p" ] && kill "$p" 2>/dev/null
  sleep 2
}
cleanup() {
  if [ "${SIM_KEEP:-0}" = 1 ]; then
    echo "kept: homes $W/h1 $W/h3, cores $SA $SB $SC (HC_SESSION=<core> hc server stop; rm -rf ~/.local/state/herdr-core/<core> $W)"
    return
  fi
  for h in "$W/h1" "$W/h3"; do stop_app "$h"; done
  HC_SESSION=$SA hc machine rm peerbox >/dev/null 2>&1
  for s in $SB $SA $SC; do
    HC_SESSION=$s hc server stop >/dev/null 2>&1
    rm -rf "$HOME/.local/state/herdr-core/$s"
  done
  cp "$W/app1.log" "$LOGS/app1.log" 2>/dev/null
  cp "$W/app3.log" "$LOGS/app3.log" 2>/dev/null
  rm -rf "$W"
}
trap cleanup EXIT

# ---- helpers -------------------------------------------------------------
# A fake agent: reports a status over OSC 7501 and re-reads $W/st-<name> each second.
cat > "$W/fake.sh" <<'EOF'
#!/bin/sh
n=$1; last=""
while true; do
  s=$(cat "$(dirname "$0")/st-$n" 2>/dev/null || echo idle)
  if [ "$s" != "$last" ]; then printf '\033]7501;state=%s:app=fake\007' "$s"; last=$s; fi
  sleep 1
done
EOF
printf 'exec sh -c "$1"\n' > "$W/fakessh.sh"; chmod +x "$W/fakessh.sh"

use() { export HC_SESSION="$1" HERDR_APP_HOME="$2"; H=$2; }
mk() { # mk <parent> <name> [machine]: a fake helper; prints its address
  echo idle > "$W/st-$2"
  if [ -n "${3:-}" ]; then
    # on another machine the parent is given without the machine (hc qualifies it)
    hc run --on "$3" --parent "${1#*/}" --name "$2" --bg -- sh "$W/fake.sh" "$2"
  else
    hc run --parent "$1" --name "$2" --bg -- sh "$W/fake.sh" "$2"
  fi | python3 -c 'import json,sys;print(json.load(sys.stdin)["address"])'
  sleep 1.2
}
lab() { hc get "$1" --json 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin)["labels"].get(sys.argv[1],""))' "$2" 2>/dev/null; }
alive() { hc get "$1" --json 2>/dev/null | python3 -c 'import sys,json;sys.exit(0 if json.load(sys.stdin).get("state")=="live" else 1)' 2>/dev/null; }
gone() { ! alive "$1"; }
created() { hc get "$1" --json | python3 -c 'import sys,json;print(json.load(sys.stdin)["created_ms"])'; }
N=0
cmd() { # cmd <name> '<json fields>'
  N=$((N + 1))
  printf '{"n":%s,"cmd":"%s"%s}' "$N" "$1" "${2:+,$2}" > "$W/cmd.tmp"; mv "$W/cmd.tmp" "$W/cmd"
}
dq() { # dq <python expression over d, the floor's dump>
  python3 - "$H/shared.json" "$1" <<'PY' 2>/dev/null
import json,sys
d=json.load(open(sys.argv[1])).get('office.simDump')
if d is None: sys.exit(1)
print(eval(sys.argv[2],{'json':json,'d':d}))
PY
}
dump_is() { [ "$(dq "$1")" = "$2" ]; }
until_() { # until_ <secs> <description> '<shell condition>': checked every 0.25 s, so it returns soon after it is true
  t=$(($1 * 4)); d=$2; c=$3; i=0
  while [ "$i" -lt "$t" ]; do
    if eval "$c" >/dev/null 2>&1; then ok "$d"; return 0; fi
    sleep 0.25; i=$((i + 1))
  done
  bad "$d"; return 1
}
stays() { # stays <secs> <description> '<shell condition>': true on every second of the window
  t=$1; d=$2; c=$3; i=0
  while [ "$i" -lt "$t" ]; do
    if ! eval "$c" >/dev/null 2>&1; then bad "$d"; return 1; fi
    sleep 1; i=$((i + 1))
  done
  ok "$d"; return 0
}

# The copy of the mod in the throwaway home, with the test hook.
prepare_home() { # prepare_home <home> <enforce>
  mkdir -p "$1/mods" "$1/layouts"
  cp -R "$HERE/mods/office" "$HERE/mods/office-peek" "$1/mods/"
  cp "$HERE/layouts/office.json" "$HERE/layouts/office.svg" "$1/layouts/"
  python3 - "$1" "$W" <<'PY'
import json,sys
home,w=sys.argv[1:3]
# A taller floor, so the desk card fits.
p=home+'/layouts/office.json'; d=json.load(open(p))
def walk(n):
    if n.get('id')=='office-top': n['size']={'weight':3.2}
    for c in n.get('children',[]): walk(c)
walk(d.get('root',d)); json.dump(d,open(p,'w'),indent=2)
# The hook, only in this copy.
m=home+'/mods/office/main.js'; s=open(m).read()
# Its own import line, so it never depends on how main.js's draw.js import list reads.
s='import { budgetText } from "./src/draw.js";\n'+s
k="    cx.timer.every(2000, (cx2) => this.tick(cx2));"
hook=k+'''
    if (this.role === "floor") {
      this.simExtra = new Set();
      cx.timer.every(700, async (cx2) => {
        try {
          const raw = String(await readTextFile("'''+w+'''/cmd")).trim();
          if (raw && raw !== this.simSeen) {
            this.simSeen = raw;
            const c = JSON.parse(raw);
            if (c.cmd === "perm") this.setPerm(c.address, c.change, cx2);
            else if (c.cmd === "helperperm") this.askHelperPerm(c.address, c.change);
            else if (c.cmd === "promote") this.promoteHelper(c.address, cx2);
            else if (c.cmd === "doc") setShared(c.key, c.value);
            else if (c.cmd === "win") this.showHelper(c.address, cx2);
          }
        } catch { /* no command */ }
        try {
          const eff = this.effective();
          const out = { eff: {}, viol: {}, budget: {}, everExtra: [], ended: [], armed: treeArmed(), endPaused: !!this.endPaused, enforce: shared("office.enforce") };
          for (const [a, e] of eff) {
            out.eff[a] = { perms: e.perms, extra: e.extra, depth: e.depth, root: e.root, from: e.from };
            if (e.extra.length) this.simExtra.add(a);
          }
          for (const [a, r] of (this.violations || new Map())) out.viol[a] = r;
          for (const d of this.deskSet()) { const b = this.budgetOf(d); out.budget[d] = { ...b, text: budgetText(b) }; }
          out.everExtra = [...this.simExtra];
          out.ended = [...(this.ended || [])];
          setShared("office.simDump", out);
        } catch { /* not ready */ }
      });
    }'''
assert k in s
s=s.replace(k,hook,1)
open(m,'w').write(s)
PY
  # A new window must not replay the last command of the previous one.
  printf '{"n":0,"cmd":"noop"}' > "$W/cmd"
  printf '{"frame.welcomed":true,"layout":"office","office.send":true,"office.allowSend":true,"office.enforce":"%s"}' "$2" > "$1/shared.json"
}
start_app() { # start_app <logname>
  ( nohup herdr-app >"$W/$1.log" 2>&1 & )
  i=0; while [ $i -lt 300 ]; do herdr-app status >/dev/null 2>&1 && break; sleep 0.2; i=$((i + 1)); done
  herdr-app do overlay.close '{"id":"frame-welcome"}' >/dev/null 2>&1
  until_ 40 "the floor is running and publishing its dump" 'dq "d[\"armed\"]"' >/dev/null
  sleep 2
}
perm_is() { # perm_is <addr> <hire> <max> <talk>: the dump's effective switches
  [ "$(dq "'%s %s %s' % tuple(d['eff']['$1']['perms'][k] for k in ('hire','max','talk'))")" = "$2 $3 $4" ]
}
labels_are() { [ "$(lab "$1" office.hire) $(lab "$1" office.hire_max) $(lab "$1" office.talk)" = "$2 $3 $4" ]; }
flagged() { # flagged <address...>: exactly these are flagged (none: nothing)
  [ "$(dq "json.dumps(sorted(d['viol'].keys()))")" = "$(python3 -c 'import json,sys;print(json.dumps(sorted(sys.argv[1:])))' "$@")" ]
}
budget_text_is() { [ "$(dq "d['budget']['$1']['text']")" = "$2" ]; }
live_set() { # the addresses given are all alive
  for a in "$@"; do alive "$a" || return 1; done
}

part1() {
# ===================== Part 1 ==============================================
echo "== part 1: one tree on core A"
H1=$W/h1
use "$SA" "$H1"
prepare_home "$H1" show
start_app app1
DESK=$(herdr-app do space.new '{"name":"alpha","folder":"/tmp","machine":""}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["terminal"])')
sleep 2
cmd perm "\"address\":\"$DESK\",\"change\":{\"hire\":\"helpers\",\"max\":3,\"talk\":\"family\"}"
# 4 levels: desk > c1 > c2 > c3 (three helpers, at the limit of 3)
C1=$(mk "$DESK" c1); C2=$(mk "$C1" c2); C3=$(mk "$C2" c3)

echo "== 1 labels on every level"
until_ 45 "1 every level's labels read helpers / 3 / family" 'labels_are $C1 helpers 3 family && labels_are $C2 helpers 3 family && labels_are $C3 helpers 3 family'
until_ 20 "1 the dump agrees: 3 levels deep, root is the desk" 'dump_is "d[\"eff\"][\"$C3\"][\"depth\"]" 3 && dump_is "d[\"eff\"][\"$C3\"][\"root\"]" $DESK'
until_ 20 "1 the desk line says 3 of 3 and nothing is flagged" 'budget_text_is $DESK "3 of 3 helpers" && flagged'

echo "== 2 a 4th and 5th helper deep in the tree"
C4=$(mk "$C3" c4); C5=$(mk "$C2" c5)
until_ 30 "2 the newest two (c4, c5) are flagged, and only they" 'flagged $C4 $C5'
until_ 20 "2 the desk line says 5 of 3, 2 over" 'budget_text_is $DESK "5 of 3 helpers, 2 over"'
stays 6 "2 show mode ended nothing" 'live_set $C1 $C2 $C3 $C4 $C5'

echo "== 3 enforce end"
cmd doc '"key":"office.enforce","value":"end"'
until_ 45 "3 exactly the newest two are ended" 'gone $C4 && gone $C5'
stays 10 "3 nothing else is ended" 'live_set $DESK $C1 $C2 $C3'
cmd perm "\"address\":\"$DESK\",\"change\":{\"max\":6}"
# Wait until the new limit is in force before adding the 4th agent: it would otherwise be over the old limit of 3 for a moment, and ended.
until_ 20 "3 the desk's new limit of 6 is in force" 'dump_is "d[\"budget\"][\"$DESK\"][\"max\"]" 6 && labels_are $DESK helpers 6 family'
C6=$(mk "$C3" c6)
stays 14 "3 with the limit raised to 6, a 4th agent and the rest stay alive" 'live_set $C1 $C2 $C3 $C6'
until_ 20 "3 the desk line says 4 of 6" 'budget_text_is $DESK "4 of 6 helpers"'
cmd doc '"key":"office.enforce","value":"show"'
until_ 20 "3 back to show mode (flag only) before the next step" 'dump_is "d[\"enforce\"]" show'

echo "== 4 narrow a middle helper (through the window's shared document)"
cmd helperperm "\"address\":\"$C2\",\"change\":{\"hire\":\"off\"}"
until_ 40 "4 c2 may not hire, and its descendants' labels follow (c3, c6 read off)" 'perm_is $C2 off 6 family && labels_are $C3 off 6 family && labels_are $C6 off 6 family'
until_ 20 "4 c1 is untouched" 'labels_are $C1 helpers 6 family'
until_ 20 "4 c2's own helpers (c3, and below it c6) are flagged" 'flagged $C3 $C6'
stays 8 "4 flagged, not ended (enforce show)" 'live_set $C1 $C2 $C3 $C6'
cmd helperperm "\"address\":\"$C2\",\"change\":{\"hire\":\"helpers\",\"max\":99,\"talk\":\"all\"}"
until_ 40 "4 a helper's card cannot widen: asking for more than the desk clamps to the desk (helpers, 6, family)" 'perm_is $C2 helpers 6 family && labels_are $C3 helpers 6 family && flagged'

echo "== 5 revoke at the desk, then restore"
cmd perm "\"address\":\"$DESK\",\"change\":{\"hire\":\"off\",\"talk\":\"off\"}"
until_ 45 "5 every level reads off / off" 'labels_are $C1 off 6 off && labels_are $C2 off 6 off && labels_are $C3 off 6 off && labels_are $C6 off 6 off'
until_ 20 "5 all four helpers are flagged" 'flagged $C1 $C2 $C3 $C6'
cmd perm "\"address\":\"$DESK\",\"change\":{\"hire\":\"helpers\",\"talk\":\"family\",\"max\":5}"
until_ 45 "5 restored: every level reads helpers / 5 / family again (no stale labels)" 'labels_are $C1 helpers 5 family && labels_are $C2 helpers 5 family && labels_are $C3 helpers 5 family && labels_are $C6 helpers 5 family'
until_ 20 "5 nothing is flagged any more" 'flagged'

echo "== 6 promote a mid-tree helper to a desk"
cmd promote "\"address\":\"$C2\""
until_ 40 "6 c2 is its own root (depth 0) and c3, c6 follow it" 'dump_is "d[\"eff\"][\"$C2\"][\"depth\"]" 0 && dump_is "d[\"eff\"][\"$C3\"][\"root\"]" $C2 && dump_is "d[\"eff\"][\"$C6\"][\"root\"]" $C2'
until_ 20 "6 it kept what it had inherited (helpers / 5 / family)" 'perm_is $C2 helpers 5 family'
cmd perm "\"address\":\"$DESK\",\"change\":{\"hire\":\"off\",\"talk\":\"off\"}"
until_ 45 "6 the old desk no longer reaches it or its subtree; c1 still follows the old desk" 'labels_are $C1 off 5 off && labels_are $C2 helpers 5 family && labels_are $C3 helpers 5 family && labels_are $C6 helpers 5 family'
until_ 20 "6 only c1 is flagged (the old desk may not hire); the promoted subtree is not" 'flagged $C1'
cmd perm "\"address\":\"$DESK\",\"change\":{\"hire\":\"helpers\",\"talk\":\"family\",\"max\":5}"
until_ 30 "6 old desk restored: c1 follows again" 'labels_are $C1 helpers 5 family && flagged'

echo "== 6b talk family and the promoted helper: office.root labels, the floor, and office-say's mention check"
until_ 45 "6b office.root: the old desk and c1 read the desk; the promoted c2 and its subtree (c3, c6) read c2" '[ "$(lab $DESK office.root)" = "$DESK" ] && [ "$(lab $C1 office.root)" = "$DESK" ] && [ "$(lab $C2 office.root)" = "$C2" ] && [ "$(lab $C3 office.root)" = "$C2" ] && [ "$(lab $C6 office.root)" = "$C2" ]'
until_ 20 "6b the floor agrees: c1 is in the desk's tree, c6 in c2's" 'dump_is "d[\"eff\"][\"$C1\"][\"root\"]" $DESK && dump_is "d[\"eff\"][\"$C6\"][\"root\"]" $C2'
SAY="node $HERE/mods/office/mcp/office-say.mjs"
TH=$(HC_TERMINAL_ID=$C3 $SAY new "family check" --to "$C3" 2>/dev/null | tail -n 1)
HC_TERMINAL_ID=$C6 $SAY say "$TH" note "inside-subtree @c2" --quiet >/dev/null 2>&1
HC_TERMINAL_ID=$C6 $SAY say "$TH" note "across-trees @c1" --quiet >/dev/null 2>&1
SHOWN=$($SAY show "$TH" 2>/dev/null)
echo "$SHOWN" > "$W/say-show.txt"
[ -n "$TH" ] && echo "$SHOWN" | grep -q "inside-subtree" && ok "6b office-say recorded both messages in thread $TH" || bad "6b office-say did not record the messages (thread '$TH')"
echo "$SHOWN" | grep "inside-subtree" | grep -q "flagged" && bad "6b c6 mentioning c2 (the promoted desk, same tree) must not be flagged" || ok "6b c6 mentioning c2, its own desk, is not flagged"
echo "$SHOWN" | grep "across-trees" | grep -q "outside office.talk=family" && ok "6b c6 mentioning c1 (the old tree) is flagged as outside office.talk=family" || bad "6b c6 mentioning c1 should be flagged outside office.talk=family"
$SAY rm "$TH" >/dev/null 2>&1

echo "== 7 a helper writes its own labels (a self-grant)"
cmd helperperm "\"address\":\"$C1\",\"change\":{\"hire\":\"off\",\"talk\":\"off\"}"
until_ 40 "7 c1 is narrowed to off / off first" 'labels_are $C1 off 5 off'
hc label "$C1" office.hire=helpers office.hire_max=6 office.talk=all >/dev/null
until_ 25 "7 the grant is named (the dump saw extra on c1)" 'dq "\"$C1\" in d[\"everExtra\"]" | grep -q True'
until_ 40 "7 it is written back (labels read off / 5 / off again)" 'labels_are $C1 off 5 off'
until_ 5 "7 it was not counted: c1's effective switches stayed off / off" 'perm_is $C1 off 5 off'
stays 6 "7 c1 was never ended" 'alive $C1'

echo "== 8 a second machine"
HC_SESSION=$SA hc machine add --via "$W/fakessh.sh" --name peerbox --session "$SB" >/dev/null 2>&1
until_ 60 "8 the second core is connected as machine peerbox" 'hc machine ls 2>/dev/null | grep -q "\"state\":\"connected\""'
RD=""; i=0
while [ -z "$RD" ] && [ $i -lt 10 ]; do # the window learns of the machine a moment after hc does
  ROUT=$(herdr-app do space.new '{"name":"remote","machine":"peerbox"}' 2>&1)
  echo "$ROUT" > "$W/remote-space.json"
  RD=$(echo "$ROUT" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("terminal",""))' 2>/dev/null)
  [ -z "$RD" ] && sleep 3; i=$((i + 1))
done
if [ -n "$RD" ]; then
  ok "8 a desk on the second machine: $RD"
  sleep 3
  cmd perm "\"address\":\"$RD\",\"change\":{\"hire\":\"helpers\",\"max\":4,\"talk\":\"family\"}"
  R1=$(mk "$RD" r1 peerbox); R2=$(mk "$R1" r2 peerbox)
  # A terminal with no parent on that machine: another desk's worth of tree.
  echo idle > "$W/st-rx"
  RX=$(hc run --on peerbox --no-parent --name rx --bg -- sh "$W/fake.sh" rx | python3 -c 'import json,sys;print(json.load(sys.stdin)["address"])')
  until_ 60 "8 the labels on the second machine read helpers / 4 / family at both levels" 'labels_are $R1 helpers 4 family && labels_are $R2 helpers 4 family'
  until_ 20 "8 machine-qualified addresses group: r2 is two levels under $RD" 'dump_is "d[\"eff\"][\"$R2\"][\"depth\"]" 2 && dump_is "d[\"eff\"][\"$R2\"][\"root\"]" $RD'
  RDL=${RD#*/}; RXL=${RX#*/}
  until_ 45 "8 this computer's floor wrote office.root on the remote terminals in the remote core's own form (a bare $RDL), and rx is its own root ($RXL)" '[ "$(lab $RD office.root)" = "$RDL" ] && [ "$(lab $R1 office.root)" = "$RDL" ] && [ "$(lab $R2 office.root)" = "$RDL" ] && [ "$(lab $RX office.root)" = "$RXL" ]'
  until_ 10 "8 and this computer's own desk reads its own address, not the remote one" '[ "$(lab $DESK office.root)" = "$DESK" ]'
  # office-say on this computer, as a remote helper. Names are per machine, so from here only this computer's
  # own terminals can be mentioned: a remote helper mentioning c1 is across machines (a remote t1 is not this computer's t1).
  SAY="node $HERE/mods/office/mcp/office-say.mjs"
  TH2=$(HC_TERMINAL_ID=$R2 $SAY new "remote family" --to "$R2" 2>/dev/null | tail -n 1)
  HC_TERMINAL_ID=$R2 $SAY say "$TH2" note "across-machines @c1" --quiet >/dev/null 2>&1
  SHOWN2=$($SAY show "$TH2" 2>/dev/null)
  echo "$SHOWN2" > "$W/say-show2.txt"
  echo "$SHOWN2" | grep "across-machines" | grep -q "outside office.talk=family" && ok "8 r2 mentioning c1 on this computer is flagged (a remote t1 is not this computer's t1)" || bad "8 r2 mentioning c1 should be flagged"
  $SAY rm "$TH2" >/dev/null 2>&1
  # The same terminals seen from the remote machine's own core: bare addresses.
  R2L=${R2#*/}; R1L=${R1#*/}
  TH3=$(HC_SESSION=$SB HC_TERMINAL_ID=$R2L $SAY new "remote family, own core" --to "$R2L" 2>/dev/null | tail -n 1)
  HC_SESSION=$SB HC_TERMINAL_ID=$R2L $SAY say "$TH3" note "same-tree @r1" --quiet >/dev/null 2>&1
  HC_SESSION=$SB HC_TERMINAL_ID=$R2L $SAY say "$TH3" note "other-desk @rx" --quiet >/dev/null 2>&1
  SHOWN3=$(HC_SESSION=$SB $SAY show "$TH3" 2>/dev/null)
  echo "$SHOWN3" > "$W/say-show3.txt"
  echo "$SHOWN3" | head -n 1 | grep -q "$R1L" && echo "$SHOWN3" | head -n 1 | grep -q "$RXL" && ok "8 on the remote core both mentions resolved (r1 and rx joined the thread)" || bad "8 on the remote core a mention did not resolve: $(echo "$SHOWN3" | head -n 1)"
  echo "$SHOWN3" | grep "same-tree" | grep -q "flagged" && bad "8 on the remote core: r2 mentioning r1 must not be flagged" || ok "8 on the remote machine's own core: r2 mentioning r1 is not flagged"
  echo "$SHOWN3" | grep "other-desk" | grep -q "outside office.talk=family" && ok "8 on the remote machine's own core: r2 mentioning rx is flagged" || bad "8 on the remote core: r2 mentioning rx should be flagged"
  HC_SESSION=$SB $SAY rm "$TH3" >/dev/null 2>&1
else
  bad "8 could not make a desk on the second machine"
fi
stop_app "$H1"
HC_SESSION=$SA hc machine rm peerbox >/dev/null 2>&1

}

part2() {
# ===================== Part 2 ==============================================
echo "== part 2: upgrade safety, records and labels shaped like 1.2.0's, core C"
H3=$W/h3
use "$SC" "$H3"
prepare_home "$H3" end
start_app app3
A=$(herdr-app do space.new '{"name":"alpha","folder":"/tmp","machine":""}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["terminal"])')
B=$(herdr-app do tab.new '{"focus":false}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["terminal"])')
sleep 3
# The window has run once (it made its store). Stop it, so the helpers and the old labels and
# records are in place before the new code first looks at them, as on an upgrade.
stop_app "$H3"
# Desk A: limit 2 by its card, 4 helpers (h3 kept, h4 the newest). Desk B may not hire; its kept helper
# b1 had a card WIDER than its desk, and b2 hangs under it.
H1A=$(mk "$A" h1); H2A=$(mk "$A" h2); H3A=$(mk "$A" h3); H4A=$(mk "$A" h4)
B1=$(mk "$B" b1); B2=$(mk "$B1" b2)
# 1.2.0 labels: written by its card (and by hand: the label on A says more than its record)
hc label "$A" office.hire=helpers office.hire_max=3 office.talk=family >/dev/null
hc label "$B" office.hire=off office.hire_max=3 office.talk=off >/dev/null
hc label "$B1" office.hire=helpers office.hire_max=3 office.talk=all office.allowed=1 >/dev/null
hc label "$H3A" office.allowed=1 >/dev/null
# 1.2.0 records, exactly its shapes: a full record per desk, { created, allowed: true } for a kept helper;
# b1's own card was wider than its desk (hire on, talk all, under a desk with both off).
python3 - "$H3" "$(created "$A")" "$(created "$B")" "$(created "$B1")" "$(created "$H3A")" "$A" "$B" "$B1" "$H3A" <<'PY'
import json,glob,sys
home,ca,cb,cb1,ch3,a,b,b1,h3=sys.argv[1:10]
grants={
  a:{"created":int(ca),"hire":"helpers","max":2,"talk":"family"},
  b:{"created":int(cb),"hire":"off","max":3,"talk":"off"},
  b1:{"created":int(cb1),"allowed":True,"hire":"helpers","max":3,"talk":"all"},
  h3:{"created":int(ch3),"allowed":True},
}
for f in glob.glob(home+'/data/office/store-*.json'):
    d=json.load(open(f)); d['office.grants.v1']=json.dumps(grants); json.dump(d,open(f,'w'))
s=json.load(open(home+'/shared.json')); s['office.grants']=grants; json.dump(s,open(home+'/shared.json','w'))
PY
echo "$A $B" > "$W/desks"
start_app app3
echo "== 9 first run on 1.2.0 data, enforce end is on"
stays 25 "9 nothing is ended on the first run (h1 h2 h3 h4 b1 b2 all alive)" 'live_set $H1A $H2A $H3A $H4A $B1 $B2'
until_ 10 "9 ending is paused until the person changes something" 'dump_is "d[\"endPaused\"]" True && dump_is "d[\"armed\"]" False'
until_ 10 "9 flagged: h4 (over desk A's limit of 2) and b2 (under b1, whose wider card is clamped by its desk)" 'flagged $B2 $H4A'
until_ 10 "9 b2's reason says why on the card" 'dq "d[\"viol\"][\"$B2\"]" | grep -q "hiring is off"'
until_ 10 "9 the kept helpers are not flagged (h3 and b1)" '[ "$(dq "\"$H3A\" in d[\"viol\"] or \"$B1\" in d[\"viol\"]")" = False ]'
until_ 10 "9 desk A's 1.2.0 record reads as before: helpers / 2 / family" 'perm_is $A helpers 2 family'
until_ 10 "9 b1's wider old card is clamped to its desk: off / 3 / off" 'perm_is $B1 off 3 off'
until_ 10 "9 the label on A that says more than its card is named (extra on A)" 'dq "d[\"eff\"][\"$A\"][\"extra\"]" | grep -q helpers'
stays 8 "9 meanwhile desk A's helpers' labels are left alone (they have none yet)" '[ -z "$(lab $H1A office.hire)" ] && [ -z "$(lab $H2A office.hire)" ]'
echo "== 9b the first change by the person arms ending"
cmd perm "\"address\":\"$A\",\"change\":{\"talk\":\"space\"}"
until_ 20 "9b the dump says ending is armed" 'dump_is "d[\"armed\"]" True'
until_ 60 "9b the flagged extras are ended: h4 and b2" 'gone $H4A && gone $B2'
stays 12 "9b nothing else: h1 h2 h3 and the kept b1 stay" 'live_set $H1A $H2A $H3A $B1'
until_ 40 "9b desk A's helpers now read its switches (helpers / 2 / space)" 'labels_are $H1A helpers 2 space && labels_are $H2A helpers 2 space'
stop_app "$H3"

}

PARTS=${SIM_PARTS:-"1 2"}
for p in $PARTS; do part$p; done

echo
if [ "$FAILS" = 0 ]; then echo "all steps passed"; else echo "$FAILS step(s) failed"; fi
[ "$FAILS" = 0 ]
