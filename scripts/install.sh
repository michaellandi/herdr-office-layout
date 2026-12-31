#!/bin/sh
# Install herdr-office from a git checkout by linking it into the Herdr app home,
# so updating is "git pull" and then running this again.
#
#   scripts/install.sh [--reload] [checkout-dir]
#                                         link the office (--reload: also load new code in the open window)
#   scripts/install.sh --uninstall [checkout-dir]
#                                         remove the links, put the newest backup back
#
# The home is $HERDR_APP_HOME, else ~/.config/herdr-app. The checkout is the
# directory given, else the one this script is in.
#
# What it links (each is one link into the checkout):
#   layouts/office.json, layouts/office.svg, mods/office, mods/office-peek
# Herdr loads a linked mod folder fine and sees edits to layout files at once,
# but it does not notice changes made behind a linked mod folder. After a pull,
# run this with --reload: if the office layout is showing, it switches to
# another layout and back (your terminals keep running), which loads the new
# code. Without --reload it only links, and the new version shows the next time
# you switch layouts or restart Herdr.
#
# Never overwrites: a real file or folder in the way is moved to
# <home>/data/office-backups/<date>/mods/<name> (or .../layouts/<file>) first, and
# --uninstall puts the newest one back. A second backup on the same day goes to
# <date>-2, then -3. Backups are never kept inside mods/, because Herdr loads
# every folder there as a mod; one an older version of this script left there
# is moved out. If the layout file moved aside differs from every released
# office.json, a notice says so: your edits must be redone in the new layout.
# POSIX sh, no dependencies (git is used, when there, to compare layouts).

set -eu

MODE="link"
RELOAD=0
while [ "${1:-}" = "--uninstall" ] || [ "${1:-}" = "--reload" ]; do
  if [ "$1" = "--uninstall" ]; then MODE=uninstall; else RELOAD=1; fi
  shift
done
if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then sed -n '2,/^set -eu/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; exit 0; fi

here=$(cd "$(dirname "$0")/.." && pwd)
CHECKOUT=$(cd "${1:-$here}" 2>/dev/null && pwd) || { echo "install: no such directory: ${1:-}" >&2; exit 1; }
HOME_DIR=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
TODAY=$(date +%Y%m%d)

# Refuse anything that is not this repo.
if [ ! -f "$CHECKOUT/layouts/office.json" ] || [ ! -f "$CHECKOUT/mods/office/main.js" ] || [ ! -f "$CHECKOUT/mods/office-peek/mod.json" ] \
  || ! grep -q "herdr-office-layout" "$CHECKOUT/README.md" 2>/dev/null; then
  echo "install: $CHECKOUT is not a herdr-office-layout checkout" >&2
  exit 1
fi
if [ ! -d "$HOME_DIR" ]; then
  echo "install: $HOME_DIR does not exist; open the Herdr desktop app once first" >&2
  exit 1
fi
mkdir -p "$HOME_DIR/layouts" "$HOME_DIR/mods"

say() { printf '%s\n' "$*"; }

BK="$HOME_DIR/data/office-backups"

# A free backup place for <kind>/<name> (kind: mods or layouts): the day's folder,
# else <date>-2, -3... Existing backups are never overwritten.
backup_path() { # backup_path <kind> <name> [<day>]
  d="${3:-$TODAY}"; day="$d"; n=2
  while [ -e "$BK/$day/$1/$2" ] || [ -L "$BK/$day/$1/$2" ]; do day="$d-$n"; n=$((n + 1)); done
  printf '%s' "$BK/$day/$1/$2"
}

# The layout files of every release, to tell a stock office.json from an edited one.
# Lines with the send and enforce props are ignored (settings.js carries those over)
# and so is white space.
norm() { sed '/"send"/d;/"enforce"/d' | tr -d ' \t\r\n'; }
is_stock_layout() { # is_stock_layout <file>: 0 if it equals the office.json of some release
  mine=$(norm < "$1")
  [ "$mine" = "$(norm < "$CHECKOUT/layouts/office.json")" ] && return 0
  command -v git >/dev/null 2>&1 || return 2
  tags=$(git -C "$CHECKOUT" tag 2>/dev/null) || return 2
  [ -n "$tags" ] || return 2
  for t in $tags; do
    old=$(git -C "$CHECKOUT" show "$t:layouts/office.json" 2>/dev/null | norm) || continue
    [ -n "$old" ] && [ "$mine" = "$old" ] && return 0
  done
  return 1
}

# Say loudly that a layout with edits was moved aside.
edited_layout_notice() { # edited_layout_notice <moved-from> <moved-to> <why>
  say ""
  say "**********************************************************************"
  say "* NOTICE: $1"
  say "* $3"
  say "* It was moved to: $2"
  say "* Your edits are NOT in the new layout. Redo them in a clone of it, which is yours"
  say "* and is never updated: ${APP_WORD:-herdr-app} do layout.clone '{\"name\":\"office\",\"as\":\"my-office\"}'"
  say "* (do not copy the backup over the new file: it is a link into the checkout)."
  say "**********************************************************************"
  say ""
}

# Move whatever is at $1 out of the way. Only a link into this checkout is removed;
# anything else, including a link to somewhere else, is moved to a backup.
make_room() { # make_room <path> <kind>
  p="$1"; kind="$2"
  if [ -L "$p" ] && case "$(readlink "$p")" in "$CHECKOUT"/*) true ;; *) false ;; esac; then
    rm "$p"   # a link into this checkout (an older install): ours to replace
  elif [ -e "$p" ] || [ -L "$p" ]; then   # a real file or folder, or someone else's link (a fork)
    b=$(backup_path "$kind" "$(basename "$p")")
    mkdir -p "$(dirname "$b")"
    stock=0   # 0: nothing to say; 1: edited layout; 2: could not tell
    if [ "$kind" = layouts ] && [ -f "$p" ] && [ ! -L "$p" ] && [ "$(basename "$p")" = office.json ]; then
      is_stock_layout "$p" && stock=0 || stock=$?
    fi
    mv "$p" "$b"
    say "moved $p to $b"
    case "$stock" in
      1) edited_layout_notice "$p was not a stock office.json (it differs from every released version)." "$b" "It had edits of your own." ;;
      2) edited_layout_notice "$p could not be compared with the released versions (git or its tags are missing)." "$b" "It may have edits of your own." ;;
    esac
  fi
}

# A backup an older version of this script left inside mods/ is loaded by Herdr as a
# mod, next to the new one. Move it out to the backup folder.
rescue_old_backups() {
  for p in "$HOME_DIR"/mods/office.bak-* "$HOME_DIR"/mods/office-peek.bak-*; do
    [ -e "$p" ] || [ -L "$p" ] || continue
    name=$(basename "$p"); base=${name%%.bak-*}; day=${name#*.bak-}
    b=$(backup_path mods "$base" "$day")
    mkdir -p "$(dirname "$b")"
    mv "$p" "$b"
    say "moved the old backup $p out of mods/ to $b (Herdr loads every folder in mods/ as a mod)"
  done
}

link_file() { # link_file <source> <dest> <kind>
  src="$1"; dest="$2"
  if [ -L "$dest" ] && [ "$(readlink "$dest")" = "$src" ]; then
    say "ok     $dest (already linked)"
    return
  fi
  make_room "$dest" "$3"
  ln -s "$src" "$dest"
  say "linked $dest -> $src"
}

link_mod() { link_file "$CHECKOUT/mods/$1" "$HOME_DIR/mods/$1" mods; }

# The Herdr app's command. Herdr's installer links ~/.local/bin/herdr-app to the
# app but does not put ~/.local/bin on PATH, so look there and in the app itself
# too: on PATH, ~/.local/bin, ~/Applications, /Applications. Empty when none is there.
find_app() {
  c=$(command -v herdr-app 2>/dev/null) && [ -n "$c" ] && { printf '%s\n' "$c"; return 0; }
  for c in "$HOME/.local/bin/herdr-app" "$HOME/Applications/Herdr.app/Contents/MacOS/Herdr" "/Applications/Herdr.app/Contents/MacOS/Herdr"; do
    [ -x "$c" ] && { printf '%s\n' "$c"; return 0; }
  done
  return 1
}
APP=$(find_app || true)
# How the hints name it: herdr-app when that is on PATH, else its path.
if command -v herdr-app >/dev/null 2>&1; then APP_WORD=herdr-app; else APP_WORD=$APP; fi
NO_APP="the herdr-app command was not found (not on PATH, nor in ~/.local/bin or the Herdr app); open Herdr and pick the office in Settings > Look"

# Load new code in the open window: show another layout, then the office again.
reload_office() {
  if [ -z "$APP" ]; then say "reload: $NO_APP, or switch layouts or restart Herdr to load the new code"; return; fi
  cur=$(HERDR_APP_HOME="$HOME_DIR" "$APP" status 2>/dev/null | sed -n 's/.*"layout": *"\([^"]*\)".*/\1/p' | head -n 1)
  if [ "$cur" != "office" ]; then say "reload: the office layout is not showing${cur:+ (showing $cur)}; the new code loads when you switch to it"; return; fi
  other=main
  [ -f "$HOME_DIR/layouts/main.json" ] || other=$(ls "$HOME_DIR/layouts" | sed -n 's/\.json$//p' | grep -v '^office' | head -n 1)
  [ -n "$other" ] || { say "reload: no other layout to switch through"; return; }
  HERDR_APP_HOME="$HOME_DIR" "$APP" "do" layout.switch "{\"name\":\"$other\"}" >/dev/null
  sleep 1
  HERDR_APP_HOME="$HOME_DIR" "$APP" "do" layout.switch '{"name":"office"}' >/dev/null
  say "reloaded the office (switched to $other and back)"
}

newest_backup() { # newest_backup <kind> <name>: the latest day's folder (shorter names first, so -10 follows -9)
  for d in "$BK"/*/"$1/$2"; do
    [ -e "$d" ] || [ -L "$d" ] || continue
    day=$(basename "$(dirname "$(dirname "$d")")")
    printf '%s %s\n' "$(printf '%s' "$day" | wc -c | tr -d ' ')" "$d"
  done | sort -k1,1n -k2 | tail -n 1 | cut -d' ' -f2-
}

unlink_file() { # unlink_file <dest> <kind>
  dest="$1"
  if [ -L "$dest" ]; then
    case "$(readlink "$dest")" in "$CHECKOUT"/*) rm "$dest"; say "removed $dest" ;; *) say "left   $dest (a link, but not into this checkout)" ;; esac
  elif [ -e "$dest" ]; then
    say "left   $dest (not ours)"
  fi
  b=$(newest_backup "$2" "$(basename "$dest")")
  if [ -n "$b" ] && [ ! -e "$dest" ] && [ ! -L "$dest" ]; then mv "$b" "$dest"; say "restored $dest from $b"; fi
}

unlink_mod() { unlink_file "$HOME_DIR/mods/$1" mods; }

if [ "$MODE" = "uninstall" ]; then
  say "uninstall from $HOME_DIR (checkout $CHECKOUT)"
  rescue_old_backups
  unlink_file "$HOME_DIR/layouts/office.json" layouts
  unlink_file "$HOME_DIR/layouts/office.svg" layouts
  unlink_mod office
  unlink_mod office-peek
  say "done"
  exit 0
fi

say "install into $HOME_DIR from $CHECKOUT"
rescue_old_backups
link_file "$CHECKOUT/layouts/office.json" "$HOME_DIR/layouts/office.json" layouts
link_file "$CHECKOUT/layouts/office.svg" "$HOME_DIR/layouts/office.svg" layouts
link_mod office
link_mod office-peek
version=$(sed -n 's/.*"version"[^"]*"\([^"]*\)".*/\1/p' "$CHECKOUT/mods/office/mod.json" | head -n 1)
if [ "$RELOAD" = 1 ]; then reload_office; fi
if [ -n "$APP" ]; then
  say "done (office ${version:-unversioned}). Switch to it in Herdr's Settings > Look, or with: $APP_WORD do layout.switch '{\"name\":\"office\"}'"
  say "Check with: $APP_WORD check \"$HOME_DIR/mods/office\""
else
  say "done (office ${version:-unversioned}). Note: $NO_APP."
fi
say "To update: git pull in $CHECKOUT, then run: scripts/install.sh --reload"
