# Changelog

The version is in `mods/office/mod.json`. Update with `git pull`, then `scripts/install.sh --reload` (see the README).

## Unreleased

- **A theme switch no longer leaves desks and people at the old theme's places** (#59). Switching between a grid theme and Starship's bridge moves every desk and person, and Herdr slides an element that it has seen before from its old place to its new one. In a window that was not being redrawn (covered by other windows, or just after the switch) the first frame showed the new theme's rooms and art with desks and people still where the old theme had them, and sometimes nobody drawn. A desk or a person is now a new element for each look, so it starts in place. `scripts/sim-themes.sh` cycles the themes with 2 and 3 spaces and compares the first frame after each switch with the settled one. Not changed: pictures of a theme that has not been used yet load a moment late (a window nobody is looking at draws desks without art for that one frame), and the "could not be re-rendered" banner on a first launch was not reproduced.
- **The agent graph in the office's place.** A one-click button in the header, left of the look menu, switches the main area between the office and the agent graph: it reads **Graph** in the office and **Office** in the graph. The rail's Graph button is gone; the pop-out in the graph's bar moves the graph into a window of its own (the main area goes back to the office, and a desk card open over the graph is put away).
- **Clicks in the graph.** A click on a desk focuses its terminal and stays in the graph; a double-click opens its card as a panel under the graph's bar.
- **Labels in the graph.** An agent's labels show as small chips under its status, as many as fit, then **+N**.
- **No budget line on graph nodes.** A desk's budget stays on its card; the **over budget** and **not allowed** tags on the agents stay.
- **Pan and zoom.** Drag the graph's background or scroll to move around; Cmd (Ctrl) and the wheel, or a pinch, zoom toward the pointer. The bar has **−**, a slider and **+** with the percentage (25 to 200 percent) and **Fit**, which a double-click on the background also does; the first open fits. The 1:1 / Fit toggle is gone. Zoom and place are kept separately for the graph in the office's place and for its window (`office.graph.views`), and a new agent does not move them.

## 1.3.0

Agent graphs: helpers that start helpers, switches that follow the whole tree, and a window that draws it.

- **Helpers of helpers** (#53). A helper stands for its whole subtree on the floor: it is ranked by the most active agent below it, shows as busy while anything below it works, and wears a small tree badge with how many agents are below it (`+N` stays for hidden helpers). Its window lists the tree, each row with the agent's sprite, name, status and how long, joined by connector lines, and the desk's card lists its helpers' trees too. A plain terminal with no agent status says SHELL.
- **Permissions follow the tree** (#55). A desk's Hire and Talk switches apply to every helper below it, at any depth, as they change; a helper's window shows where its switches come from ("Inherited from Ada") and can only narrow them. The hire limit is one budget per tree, counted over every level, spent oldest first, so the newest extras are flagged (or ended with **End extra helpers** on); the card says "4 of 6 helpers", or "7 of 6 helpers, 1 over". The office writes each helper's effective switches to its labels and tells it when the tree above changes them. Upgrading changes nothing you set: your cards' records and labels read as before, and nothing is ended until your first change to a switch after the upgrade (the card says extras are only flagged for now). A helper whose old card gave it more than its desk now has is held to its desk, and the agents below it that the old card allowed are flagged, never ended by surprise; allow hiring on the desk, or **Allow this one** on them, to keep them.
- **Talk family is the whole tree** (#56). Family means the desk and every helper at every level, so helpers can report sideways and to the desk. The office writes the desk of each tree as a label, `office.root`, on every terminal it tracks (a promoted helper starts its own tree), and `office-say` reads it when it checks a mention against Talk, also on a second machine.
- **Agent Graph** (#57). The rail's **Graph** button opens a window with every live agent as a tree: desks on top, helpers below, grouped by machine and then by space, with elbow lines, each agent's status and how long, the desk's budget line, and a mark on anyone over budget or started against the rules. Click a helper for its window, a desk to focus it (double-click for its card); fold a subtree, **Fit** it to the window, and resize the window from any edge or corner like the Threads window. The README has a new Agent graphs section with screenshots.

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
