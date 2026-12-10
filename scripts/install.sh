#!/bin/sh
# Install herdr-office from a git checkout by linking it into the Herdr app home,
# so updating is "git pull" and then running this again.
#
#   scripts/install.sh [checkout-dir]     link (or refresh) the office
#   scripts/install.sh --uninstall [checkout-dir]
#                                         remove the links, put the newest backup back
#
# The home is $HERDR_APP_HOME, else ~/.config/herdr-app. The checkout is the
# directory given, else the one this script is in.
#
# What it links:
#   layouts/office.json, layouts/office.svg  -> the checkout's files
#   mods/office, mods/office-peek            -> a real folder holding one link per
#                                               file or folder of the checkout's mod
# The mod folders are real folders of links, not one link to the whole folder,
# because Herdr does not notice changes behind a linked folder. A file in the
# folder that is really there (update.stamp) is rewritten on every run, which
# makes Herdr reload the mod, so a new version shows without restarting.
#
# Never overwrites: a real file or folder in the way is moved to
# <name>.bak-<date> first, and --uninstall puts the newest one back.
# POSIX sh, no dependencies.

set -eu

MODE="link"
if [ "${1:-}" = "--uninstall" ]; then MODE=uninstall; shift; fi
if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then sed -n '2,/^set -eu/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; exit 0; fi

here=$(cd "$(dirname "$0")/.." && pwd)
CHECKOUT=$(cd "${1:-$here}" 2>/dev/null && pwd) || { echo "install: no such directory: ${1:-}" >&2; exit 1; }
HOME_DIR=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
STAMP=update.stamp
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

# Move whatever is at $1 out of the way, unless it is already one of our links.
make_room() {
  p="$1"
  if [ -L "$p" ]; then
    rm "$p"
  elif [ -e "$p" ]; then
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

# A real folder with one link per entry of the checkout's mod folder.
link_mod() { # link_mod <name>
  name="$1"; src="$CHECKOUT/mods/$name"; dest="$HOME_DIR/mods/$name"
  if [ -L "$dest" ] || { [ -e "$dest" ] && [ ! -f "$dest/$STAMP" ]; }; then
    make_room "$dest"
  fi
  mkdir -p "$dest"
  # Drop links that no longer point at something in the checkout.
  for e in "$dest"/* "$dest"/.[!.]*; do
    [ -L "$e" ] || continue
    base=$(basename "$e")
    [ -e "$src/$base" ] || { rm "$e"; say "removed $e (gone from the checkout)"; }
  done
  changed=0
  for e in "$src"/* "$src"/.[!.]*; do
    [ -e "$e" ] || continue
    base=$(basename "$e")
    [ "$base" = "$STAMP" ] && continue
    if [ -L "$dest/$base" ] && [ "$(readlink "$dest/$base")" = "$e" ]; then continue; fi
    if [ -e "$dest/$base" ] && [ ! -L "$dest/$base" ]; then make_room "$dest/$base"; fi
    rm -f "$dest/$base"
    ln -s "$e" "$dest/$base"
    changed=$((changed + 1))
  done
  # The stamp is a real file; writing it is what makes Herdr reload the mod.
  version=$(sed -n 's/.*"version"[^"]*"\([^"]*\)".*/\1/p' "$src/mod.json" | head -n 1)
  printf 'herdr-office-layout %s linked from %s at %s\n' "${version:-unversioned}" "$CHECKOUT" "$(date '+%Y-%m-%d %H:%M:%S')" > "$dest/$STAMP"
  say "linked $dest ($changed new links, version ${version:-unversioned}); Herdr reloads it by itself"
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

unlink_mod() { # unlink_mod <name>
  dest="$HOME_DIR/mods/$1"
  if [ -f "$dest/$STAMP" ]; then
    others=0
    for e in "$dest"/* "$dest"/.[!.]*; do
      [ -e "$e" ] || [ -L "$e" ] || continue
      [ "$(basename "$e")" = "$STAMP" ] && continue
      [ -L "$e" ] || others=$((others + 1))
    done
    if [ "$others" -gt 0 ]; then say "left   $dest ($others files of your own in it)"; return; fi
    rm -rf "$dest"
    say "removed $dest"
  elif [ -L "$dest" ] && [ "$(readlink "$dest")" = "$CHECKOUT/mods/$1" ]; then
    rm "$dest"; say "removed $dest"
  elif [ -e "$dest" ]; then
    say "left   $dest (not ours)"
  fi
  b=$(newest_backup "$dest")
  if [ -n "$b" ] && [ ! -e "$dest" ] && [ ! -L "$dest" ]; then mv "$b" "$dest"; say "restored $dest from $b"; fi
}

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
say "done. Check with: herdr-app check \"$HOME_DIR/mods/office\""
say "To update: git pull in $CHECKOUT, then run this script again."
