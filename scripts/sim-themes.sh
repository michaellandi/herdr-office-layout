#!/bin/sh
# Issue 59: after a theme switch the floor must draw the new theme's arrangement
# (a grid of desks, or Starship's bridge) with everyone placed. This cycles the
# themes in a throwaway Herdr home on a private herdr-core, with 2 and then 3
# spaces, switching the way the ◐ menu does (the shared document office.theme),
# and asserts after each switch, from the floor's own dump, that
#   - the arrangement in force matches the theme (bridge for starship, grid for the rest),
#   - the floor was redrawn after the switch, with that arrangement (not the previous one),
#   - every desk has its person drawn (desks, people and placed spots agree and none is missing).
# It looks twice, 4 s after the switch and again 6 s later (each look starts with a screenshot, which
# redraws a floor that macOS is not showing), because the glitch is a floor that stays wrong. Never touches your own Herdr window, home or core.
#
#   sh scripts/sim-themes.sh                 2 rounds of Dark, Starship, Cyberpunk, Retro, Dark
#   SIM_ROUNDS=5 sh scripts/sim-themes.sh    more rounds
#   SIM_SHOTS=<dir> sh scripts/sim-themes.sh      also keep the screenshots of each look there
#   SIM_SPACES="2 3" ...                     the space counts to try (default "2 3")
#   SIM_MODS_FROM=<dir> ...                  run against another copy of the repo (to see old code fail)
#   SIM_KEEP=1 ...                           leave the home and the core up at the end
#   SIM_VIA=menu|command|both ...            how a look is picked: the ◐ menu's popup, the theme command, or alternating rounds (default)
# Exits non-zero if any look is wrong; prints PASS or FAIL per look.
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd)
for tool in hc herdr-app python3 lsof; do command -v "$tool" >/dev/null || { echo "need $tool"; exit 2; }; done
LOGS=/tmp/inherit-test
mkdir -p "$LOGS"
W=$(mktemp -d "$LOGS/themes.XXXXXX")
SA=simthemes$$a
H=$W/home
ROUNDS=${SIM_ROUNDS:-2}
SPACES=${SIM_SPACES:-"2 3"}
SHOTS=${SIM_SHOTS:-}
FAILS=0
ok() { echo "PASS  $*"; }
bad() { echo "FAIL  $*"; FAILS=$((FAILS + 1)); }
cleanup() {
  if [ "${SIM_KEEP:-0}" = 1 ]; then echo "kept: home $H, core $SA (HC_SESSION=$SA hc server stop; rm -rf ~/.local/state/herdr-core/$SA $W)"; return; fi
  p=$(lsof -t "$H/herdr-app.sock" 2>/dev/null | head -n 1)
  [ -n "$p" ] && kill "$p" 2>/dev/null
  sleep 2
  HC_SESSION=$SA hc server stop >/dev/null 2>&1
  rm -rf "$HOME/.local/state/herdr-core/$SA"
  rm -rf "$W"
}
trap cleanup EXIT
export HC_SESSION=$SA HERDR_APP_HOME=$H

# The copy of the mod in the throwaway home, with a hook that writes what the floor drew.
mkdir -p "$H/mods" "$H/layouts"
SRC=${SIM_MODS_FROM:-$HERE}   # another copy of the repo, to run the same cycle against old code
cp -R "$SRC/mods/office" "$SRC/mods/office-peek" "$H/mods/"
cp "$SRC/layouts/office.json" "$SRC/layouts/office.svg" "$H/layouts/"
printf '{"frame.welcomed":true,"layout":"office"}' > "$H/shared.json"
# Where the window sits: Herdr draws a window only while macOS shows it (a window fully covered by
# others is not redrawn, and then the floor is not either). The top-right corner of the main display is
# the place least likely to be covered. SIM_WINDOW="x y" overrides.
python3 - "$H" "${SIM_WINDOW:-}" <<'PY'
import json,subprocess,sys
home,given=sys.argv[1:3]
x,y=240.0,40.0
if given.strip():
    x,y=[float(v) for v in given.split()[:2]]
else:
    try:
        out=subprocess.run(["osascript","-e",'tell application "Finder" to get bounds of window of desktop'],capture_output=True,text=True,timeout=5).stdout
        w=float(out.split(",")[2]); x=max(0.0,w-1280-20)
    except Exception:
        pass
json.dump({"state":"windowed","bounds":[x,y,1280.0,820.0]},open(home+"/window.json","w"))
PY
python3 - "$H" "$W" <<'PY'
import sys
home,w=sys.argv[1:3]
m=home+'/mods/office/main.js'; s=open(m).read()
s=s.replace('import { officeStatus, C, applyTheme,','import { arrangement } from "./src/theme.js";\nimport { officeStatus, C, applyTheme,',1)
k="    cx.timer.every(2000, (cx2) => this.tick(cx2));"
hook=k+'''
    if (this.role === "floor") {
      this.simSerial = 0;
      cx.timer.every(300, async () => {
        try {
          const c = JSON.parse(String(await readTextFile("'''+w+'''/cmd")).trim());
          if (c.cmd === "menu" && Date.now() - c.at < 4000 && c.n !== this.simMenu) { this.simMenu = c.n; this.openThemes(cx); }
        } catch { /* no command */ }
      });
      cx.timer.every(500, () => {
        try {
          if (this.scene !== this.simScene) { this.simScene = this.scene; this.simSerial += 1; this.simAt = Date.now(); }
          const sc = this.scene;
          const people = this.model ? this.model.visible : [];
          setShared("office.simDump", {
            theme: shared("office.theme") || null, arrange: arrangement(), serial: this.simSerial, at: this.simAt || 0, now: Date.now(),
            bridged: !!sc && sc.rugs.some((r) => !!r.screen),
            desks: sc ? sc.rugs.reduce((n, r) => n + r.desks.length, 0) : 0,
            visible: people.length,
            placed: sc ? people.filter((p) => sc.spots[p.address]).length : 0,
            seated: sc ? people.filter((p) => sc.spots[p.address] && sc.spots[p.address].where === "desk").length : 0,
            vis: (osWindow() || {}).visible, act: (osWindow() || {}).active,
          });
        } catch { /* not ready */ }
      });
    }'''
assert k in s
s=s.replace(k,hook,1)
k2="    // The Agent Graph window (graph.js)."
assert k2 in s
s=s.replace(k2,'''    // The ◐ menu is a popup with a view of its own: the script opens it and picks a look in it (pickTheme),
    // the same calls a click makes. (Only the floor goes on to the timers further down, so this sits before them.)
    if (this.role === "themes") {
      cx.timer.every(250, async () => {
        try {
          const c = JSON.parse(String(await readTextFile("'''+w+'''/cmd")).trim());
          if (c.cmd === "pick" && Date.now() - c.at < 4000 && c.n !== this.simPicked) { this.simPicked = c.n; this.pickTheme(c.id); }
        } catch { /* no command */ }
      });
    }
'''+k2,1)
open(m,'w').write(s)
PY

dq() { python3 - "$H/shared.json" "$1" <<'PY' 2>/dev/null
import json,sys
d=json.load(open(sys.argv[1])).get('office.simDump')
if d is None: sys.exit(1)
print(eval(sys.argv[2],{'json':json,'d':d}))
PY
}
expect_bridge() { [ "$1" = starship ] && echo True || echo False; }

( nohup herdr-app >"$W/app.log" 2>&1 & )
# Poll, never a fixed sleep: up to 60 s for the app to answer, then up to 40 s for the floor
# to draw its first scene (its dump's serial counts scenes). Either returns as soon as it is true.
i=0; while [ $i -lt 300 ]; do herdr-app status >/dev/null 2>&1 && break; sleep 0.2; i=$((i + 1)); done
herdr-app do overlay.close '{"id":"frame-welcome"}' >/dev/null 2>&1
i=0; while [ $i -lt 160 ]; do [ "$(dq "d['serial'] > 0")" = True ] && break; sleep 0.25; i=$((i + 1)); done
[ "$(dq "d['serial'] > 0")" = True ] || { echo "the floor never drew a scene (no office.simDump with a serial)"; exit 1; }

VIA=${SIM_VIA:-both}
CN=0
cmd() { # cmd <name> [<json fields>]
  CN=$((CN + 1))
  python3 -c "import json,sys,time;print(json.dumps(dict(n=$CN,cmd=sys.argv[1],at=int(time.time()*1000),**json.loads(sys.argv[2] or '{}'))))" "$1" "${2-}" > "$W/cmd.tmp"
  mv "$W/cmd.tmp" "$W/cmd"
}
switch_to() { # switch_to <theme> <round>: through the ◐ menu's popup, or the theme command
  if [ "$VIA" = menu ] || { [ "$VIA" = both ] && [ $(($2 % 2)) = 1 ]; }; then
    cmd menu; sleep 1.5; cmd pick "{\"id\":\"$1\"}"; sleep 1
  else
    herdr-app do "office.theme-$1" >/dev/null 2>&1
  fi
}
# How many pixels of the floor differ between two screenshots (a plain PNG reader, no libraries).
# Things that move by themselves (bobbing people, steam, a blinking cursor) differ by a few thousand;
# desks and people in another place differ by tens of thousands.
STALE_PIXELS=${SIM_STALE_PIXELS:-12000}
pixels_differing() {
  python3 - "$1" "$2" <<'PY' 2>/dev/null
import struct,sys,zlib
def read(path):
    b=open(path,'rb').read(); assert b[:8]==b'\x89PNG\r\n\x1a\n'
    i=8; idat=b''; w=h=ct=None
    while i<len(b):
        n,t=struct.unpack('>I4s',b[i:i+8]); d=b[i+8:i+8+n]; i+=12+n
        if t==b'IHDR': w,h,bd,ct,_,_,il=struct.unpack('>IIBBBBB',d); assert bd==8 and il==0
        elif t==b'IDAT': idat+=d
    bpp={2:3,6:4}[ct]; raw=zlib.decompress(idat); stride=w*bpp
    rows=[]; prev=bytearray(stride); p=0
    for y in range(h):
        f=raw[p]; line=bytearray(raw[p+1:p+1+stride]); p+=1+stride
        for x in range(stride):
            a=line[x-bpp] if x>=bpp else 0; up=prev[x]; c=prev[x-bpp] if x>=bpp else 0
            if f==1: line[x]=(line[x]+a)&255
            elif f==2: line[x]=(line[x]+up)&255
            elif f==3: line[x]=(line[x]+((a+up)>>1))&255
            elif f==4:
                pa=abs(up-c); pb=abs(a-c); pc=abs(a+up-2*c)
                pr=a if pa<=pb and pa<=pc else (up if pb<=pc else c)
                line[x]=(line[x]+pr)&255
        rows.append(line); prev=line
    return w,h,bpp,rows
w,h,bpp,A=read(sys.argv[1]); w2,h2,bpp2,B=read(sys.argv[2])
if (w,h)!=(w2,h2): print(10**9); sys.exit()
n=0
for y in range(70,min(h,430)):
    a,b=A[y],B[y]
    for x in range(0,w*bpp,bpp):
        if abs(a[x]-b[x])+abs(a[x+1]-b[x+1])+abs(a[x+2]-b[x+2])>120: n+=1
print(n)
PY
}
SKIPS=0
look() { # look <label> <theme> <serial before the switch> [<shot file>] : one look at the floor
  # Herdr draws a window only while macOS shows it, and a hidden window is redrawn only when asked (a
  # screenshot asks). So each look takes a screenshot first, as a person checking would, and judges
  # what that redraw shows. A shown window has been redrawing all along.
  herdr-app shot "${4:-$W/last.png}" >/dev/null 2>&1
  sleep 2
  want=$(expect_bridge "$2")
  d=$(dq "json.dumps(d)") || { bad "$1 no dump from the floor"; return 1; }
  line=$(dq "'theme=%s arrange=%s bridged=%s redraws=%s desks=%s visible=%s placed=%s seated=%s vis=%s' % (d['theme'],d['arrange'],d['bridged'],d['serial']-$3,d['desks'],d['visible'],d['placed'],d['seated'],d.get('vis'))")
  good=$(dq "d['theme']=='$2' and d['bridged']==$want and (d['arrange']=='bridge')==$want and d['serial']>$3 and d['visible']>0 and d['desks']==d['visible'] and d['placed']==d['visible'] and d['seated']==d['visible']")
  if [ "$good" = True ]; then ok "$1 $line"; else bad "$1 $line"; fi
  [ "$good" = True ]
}

for N in $SPACES; do
  echo "== $N spaces"
  # Spaces with two plain terminals each: a desk and a person per terminal.
  while [ "$(hc ls 2>/dev/null | python3 -c 'import json,sys;print(len(json.load(sys.stdin)["terminals"]))')" -lt $((N * 2)) ]; do
    OUT=$(herdr-app do space.new "{\"name\":\"room$N$(date +%s)\",\"folder\":\"/tmp\",\"machine\":\"\"}")
    SP=$(echo "$OUT" | python3 -c 'import json,sys;print(json.load(sys.stdin)["space"])')
    herdr-app do tab.new "{\"space\":\"$SP\",\"folder\":\"/tmp\",\"focus\":false}" >/dev/null 2>&1
    sleep 2
  done
  sleep 5
  # The first time a theme's pictures are used they load a moment late, and a window nobody is
  # looking at is not redrawn when they arrive: that first frame shows desks without art and no
  # people (a separate matter, see the notes in the issue). One unmeasured pass loads them all.
  for th in dark starship cyberpunk retro dark; do
    switch_to "$th" 2
    herdr-app shot "$W/warm.png" >/dev/null 2>&1; sleep 3; herdr-app shot "$W/warm.png" >/dev/null 2>&1
  done
  r=1
  while [ $r -le "$ROUNDS" ]; do
    for th in dark starship cyberpunk retro dark; do
      before=$(dq "d['serial']" || echo 0)
      switch_to "$th" "$r"
      sleep 4
      [ -n "$SHOTS" ] && mkdir -p "$SHOTS"
      look "[$N spaces, round $r] $th at 4s:" "$th" "$before" "$W/s4.png"
      [ -n "$SHOTS" ] && cp "$W/s4.png" "$SHOTS/${N}sp-r$r-$th-4s.png"
      sleep 4
      look "[$N spaces, round $r] $th at 10s:" "$th" "$before" "$W/s10.png"
      [ -n "$SHOTS" ] && cp "$W/s10.png" "$SHOTS/${N}sp-r$r-$th-10s.png"
      # The first frame after the switch must already be the final picture: desks and people where the
      # 10 s one has them (what differs is only what moves by itself).
      moved=$(pixels_differing "$W/s4.png" "$W/s10.png")
      if [ -n "$moved" ] && [ "$moved" -lt "$STALE_PIXELS" ]; then ok "[$N spaces, round $r] $th first frame = settled frame ($moved px differ, limit $STALE_PIXELS)"; else bad "[$N spaces, round $r] $th first frame is not the settled frame ($moved px differ, limit $STALE_PIXELS)"; fi
    done
    r=$((r + 1))
  done
done

echo
if [ "$FAILS" = 0 ]; then echo "all looks right ($SKIPS skipped: window not shown)"; else echo "$FAILS look(s) wrong ($SKIPS skipped)"; fi
[ "$FAILS" = 0 ]
