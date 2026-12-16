# Changelog

The version is in `mods/office/mod.json`. Update with `git pull`, then `scripts/install.sh --reload` (see the README).

## 1.2.0

- **Update model.** `scripts/install.sh` links a git checkout into the Herdr home and never overwrites: a real file or a link that is not ours is moved to `data/office-backups/<date>/` in the Herdr home (under `mods/` or `layouts/`, never inside `mods/`, where Herdr would load it as a mod), and `--uninstall` puts it back. An update is `git pull` and `scripts/install.sh --reload`, which loads the new code in the open window by switching layouts and back. The versions are in the `mod.json` files.
- **Backups out of `mods/`.** Backups used to be `mods/office.bak-<date>`, and Herdr loads every folder in `mods/`, so an old copy ran next to the new one. They now go to `data/office-backups/<date>/` (`-2`, `-3` if the day has one already). A backup an earlier install left in `mods/` is moved there too, and the script says so.
- **A layout with your edits.** If the `office.json` that `install.sh` moves aside is not the stock file of any release (differences in `send` and `enforce` do not count), it prints a boxed notice with the backup's place: your edits are not in the new layout and must be redone, or keep your own copy with `layout.clone`.
- **One last reset when you upgrade.** The stock layout no longer has the `send` and `enforce` props on the floor block. Herdr names the mod's storage file after a hash of the block's props, so removing them starts a new, empty file once, on this upgrade only (later updates keep it). Everything in that storage starts over: card permission records (Hire and Talk), the punch clock, lounge seats and width, room widths, desk order, and who looks like who. Themes, Answer for me and End extra helpers are in shared documents and carry over: Answer for me starts from what the last version had (`office.allowSend`).
- **Switches in the ◐ menu.** **Answer for me** and **End extra helpers** are kept in Herdr shared documents (`office.send`, `office.enforce`), so replacing `layouts/office.json` no longer resets them. The `send` and `enforce` props on the floor block are only the starting values, read once when a switch has never been set.
- **Landing page** (#38) in `docs/`, with link-preview tags (#39).
- **Threads links** (#40) wrap in short pieces, after a slash or in a long segment, never inside a word, and stay inside the card.
- **Labels on agents** (#45): several per agent, on the card and the desks, and a `#label` filter.
- **Threads window** (#42): a close key on the docked column, and the pop-out resizes from any side.
- **New space** (#47) asks which machine when Herdr knows more than one.
- **Lounge** (#46): names fit their seat, a wider lounge spreads the couch, and every couch seat is kept.
- **Rooms** (#49): drag the edge between neighbouring rooms to resize them, double-click resets, widths are kept per space; edge drags always end, following the pointer and the release window-wide.
- **Helper cards** (#50): helpers are listed most active first on the floor, and a click shows the helper's live terminal with its card on top.
- **Hire form** (#51): the agent name comes first, then labels and tab, and Open with is one row; a not-installed list expands and says how to install each, and the install box and list fit without scrolling.
- **Threads names** (#48): a message keeps its author's name when the helper is removed (`Helper: <name>` instead of an address), and the @ list shows live terminals only, with helpers right after their parent.
- **Desk order** survives the agent list being empty (#41), and Exit no longer closes a space the confirm did not name (#30).

## 1.1.0

- **Themes.** Dark, Light, Night office, Retro terminal, Cyberpunk, Starship and Holiday, picked from the ◐ menu with colour swatches. Cyberpunk, Starship and Retro also draw their own frame around the rooms, the lounge, the agent card and every button. Your own themes go in `office-themes/`.
- **Threads.** Agents talk to each other, and to you, in conversations stored in Herdr, in a docked column that can pop out into a window. @mentions with Tab completion, links, rename, delete, a new-thread form, a jump-to-newest button and a row showing who is working on the latest message. Agents use `office-say` (`new`, `say`, `show`, `rename`, `owner`, `rm`), and new agents from Hire get a short brief on how.
- **Files and Changes.** Herdr's own panels beside the office, with a warning and a fix-it dialog when macOS blocks them.
- **Hiring.** Agents may start up to 3 helpers by default.
- **Layout.** A slimmer header, ▲ / ▼ arrows that move the split between terminal and office, a desks menu that names each desk, cards that scroll, one type scale that matches Herdr's panels, and the office shrinking to 0.7 before it scrolls.
- **README.** A new animation, recorded from the demo floor, and a new gallery preview.

## 1.0.0

First tagged version: the office floor with desks, lounge and cards, answering blocked agents from the card, helpers, agent permissions (Hire and Talk), renamed agents and tabs, and archived spaces.
