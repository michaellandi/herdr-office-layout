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
# <name>.bak-<date> first, and --uninstall puts the newest one back.
# POSIX sh, no dependencies.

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

# A backup name that is free: <path>.bak-<date>, then -2, -3...
backup_name() {
  b="$1.bak-$TODAY"; n=2
  while [ -e "$b" ] || [ -L "$b" ]; do b="$1.bak-$TODAY-$n"; n=$((n + 1)); done
  printf '%s' "$b"
}

# Move whatever is at $1 out of the way. Only a link into this checkout is removed;
# anything else, including a link to somewhere else, is moved to a backup.
make_room() {
  p="$1"
  if [ -L "$p" ] && case "$(readlink "$p")" in "$CHECKOUT"/*) true ;; *) false ;; esac; then
    rm "$p"   # a link into this checkout (an older install): ours to replace
  elif [ -e "$p" ] || [ -L "$p" ]; then   # a real file or folder, or someone else's link (a fork)
    b=$(backup_name "$p")
    mv "$p" "$b"
    say "moved $p to $b"
  fi
}

link_file() { # link_file <source> <dest>
  src="$1"; dest="$2"
  if [ -L "$dest" ] && [ "$(readlink "$dest")" = "$src" ]; then
    say "ok     $dest (already linked)"
    return
  fi
  make_room "$dest"
  ln -s "$src" "$dest"
  say "linked $dest -> $src"
}

link_mod() { link_file "$CHECKOUT/mods/$1" "$HOME_DIR/mods/$1"; }

# Load new code in the open window: show another layout, then the office again.
reload_office() {
  if ! command -v herdr-app >/dev/null 2>&1; then say "reload: herdr-app is not on PATH; switch layouts or restart Herdr to load the new code"; return; fi
  cur=$(HERDR_APP_HOME="$HOME_DIR" herdr-app status 2>/dev/null | sed -n 's/.*"layout": *"\([^"]*\)".*/\1/p' | head -n 1)
  if [ "$cur" != "office" ]; then say "reload: the office layout is not showing${cur:+ (showing $cur)}; the new code loads when you switch to it"; return; fi
  other=main
  [ -f "$HOME_DIR/layouts/main.json" ] || other=$(ls "$HOME_DIR/layouts" | sed -n 's/\.json$//p' | grep -v '^office' | head -n 1)
  [ -n "$other" ] || { say "reload: no other layout to switch through"; return; }
  HERDR_APP_HOME="$HOME_DIR" herdr-app "do" layout.switch "{\"name\":\"$other\"}" >/dev/null
  sleep 1
  HERDR_APP_HOME="$HOME_DIR" herdr-app "do" layout.switch '{"name":"office"}' >/dev/null
  say "reloaded the office (switched to $other and back)"
}

newest_backup() { # newest_backup <path>: the last in name order, which is the newest date
  ls -d "$1".bak-* 2>/dev/null | sort | tail -n 1
}

unlink_file() { # unlink_file <dest>
  dest="$1"
  if [ -L "$dest" ]; then
    case "$(readlink "$dest")" in "$CHECKOUT"/*) rm "$dest"; say "removed $dest" ;; *) say "left   $dest (a link, but not into this checkout)" ;; esac
  elif [ -e "$dest" ]; then
    say "left   $dest (not ours)"
  fi
  b=$(newest_backup "$dest")
  if [ -n "$b" ] && [ ! -e "$dest" ] && [ ! -L "$dest" ]; then mv "$b" "$dest"; say "restored $dest from $b"; fi
}

unlink_mod() { unlink_file "$HOME_DIR/mods/$1"; }

if [ "$MODE" = "uninstall" ]; then
  say "uninstall from $HOME_DIR (checkout $CHECKOUT)"
  unlink_file "$HOME_DIR/layouts/office.json"
  unlink_file "$HOME_DIR/layouts/office.svg"
  unlink_mod office
  unlink_mod office-peek
  say "done"
  exit 0
fi

say "install into $HOME_DIR from $CHECKOUT"
link_file "$CHECKOUT/layouts/office.json" "$HOME_DIR/layouts/office.json"
link_file "$CHECKOUT/layouts/office.svg" "$HOME_DIR/layouts/office.svg"
link_mod office
link_mod office-peek
version=$(sed -n 's/.*"version"[^"]*"\([^"]*\)".*/\1/p' "$CHECKOUT/mods/office/mod.json" | head -n 1)
if [ "$RELOAD" = 1 ]; then reload_office; fi
say "done (office ${version:-unversioned}). Check with: herdr-app check \"$HOME_DIR/mods/office\""
say "To update: git pull in $CHECKOUT, then run: scripts/install.sh --reload"
