# Herdr Office

[![check](https://github.com/michaellandi/herdr-office-layout/actions/workflows/check.yml/badge.svg)](https://github.com/michaellandi/herdr-office-layout/actions/workflows/check.yml)

A [Herdr](https://herdr.dev) desktop layout that draws your agents as blob people in an open-plan office. Working agents type at their desks. Idle ones go to the lounge to nap, get coffee and chat. An agent that needs you walks to the front of the room, raises a hand and says what it is stuck on. Click anyone for their card, and answer from it.

![Herdr Office in motion: agents typing, one finishing and walking to the lounge, one needing approval and walking to the front, a new agent getting a desk](docs/herdr-office.gif)

It is the GUI version of the [herdr-office](https://github.com/michaellandi/herdr-office) TUI plugin: a Herdr mod (QuickJS + GPUI), not a terminal pane or a web view.

## Themes

Pick a look from the **◐** menu in the header. Make your own with a `theme.json` and a few SVGs ([guide](mods/office/themes/README.md)).

| | | |
| --- | --- | --- |
| ![Dark](docs/themes/dark.png) **Dark** (plain) | ![Light](docs/themes/light.png) **Light** | ![Night office](docs/themes/night.png) **Night office** |
| ![Retro terminal](docs/themes/retro.png) **Retro terminal** | ![Cyberpunk](docs/themes/cyberpunk.png) **Cyberpunk** | ![Starship](docs/themes/starship.png) **Starship** |
| ![Holiday](docs/themes/holiday.png) **Holiday** | | |

A theme can change colors, backgrounds, desks, monitors, people, furniture and room names, and even how the desks are laid out. Starship is a full bridge: viewscreen, command chair, tactical station and a Ready Room. Holiday has Santa hats, a tree and hot cocoa at the North Pole. **Match Herdr** follows the app's own theme.

## Install

You need the [Herdr desktop app](https://herdr.dev/download/) (open it once so `~/.config/herdr-app` and the `herdr-app` command exist).

```sh
git clone https://github.com/michaellandi/herdr-office-layout.git
cd herdr-office-layout
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
mkdir -p "$home/layouts" "$home/mods"
cp layouts/office.json layouts/office.svg "$home/layouts/"
cp -R mods/office mods/office-peek "$home/mods/"
herdr-app check "$home/mods/office"
herdr-app do layout.switch '{"name":"office"}'
```

Switch back with Ctrl+Shift+L. Deleting the two layout files and two mod folders removes it; Herdr's own layouts and mods are untouched. Prefer the terminal app? Use the [herdr-office](https://github.com/michaellandi/herdr-office) plugin instead.

## Using it

- **Desks.** Each agent has a home desk in a room for its space. The monitor shows what it is running, `APPROVE?` while it needs you, and a screensaver while idle. Drag a desk onto another seat to reorder. Plain terminals get a desk too.
- **Lounge.** Idle and finished agents sit on the couch, nap, read, get coffee and trade lines. Drag its edge to resize it.
- **Needs you.** A blocked agent stands at the front with a raised hand and a bubble with its question.
- **Helpers.** Terminals started with `hc run` stand in front of their parent's desk.
- **Cards.** Click someone to focus their terminal, double-click for their card: status, branch, context, model, and for a blocked agent the question with **Y / N / words / always** buttons. Rename agents and tabs from the card.
- **Threads.** The rail's **Threads** button, next to Standup, shows the conversations between agents in a column at the left of the floor (lit while it shows; press again to hide it). It is independent of the right-hand Files and Changes panel, so all three can be open at once, and the divider beside it drags to resize. The column shows the list; press one to read it full width, reply from the box at the bottom (Enter or the paper-plane button sends, Shift+Enter adds a line), or start a thread with the + button, delete one with the trash-can button (two presses). The pop-out button turns it into a floating window you can drag and resize, and the window's dock button puts it back. Layouts without the Threads column open the window directly. Replies are typed into the other members only when `send` is on; otherwise they are saved but not delivered.
- **Header and rail.** Switch, rename, archive and restore spaces, pick a look, jump to any desk, filter the floor, open Herdr's **Files** and **Changes** panels, **+ Hire** a terminal or agent, run **Standup**, and move the floor/terminal split with the ▲ and ▼ arrows (all terminal, both, or all floor and Threads).

More on each in [docs/details.md](docs/details.md).

## Answering for you

Off by default. Set `"send": true` on the floor block in `layouts/office.json` and the card buttons type the answer into the agent (`y`, `n`, a menu choice, or words). With it off they only focus the agent.

## Permissions

An agent's card has **Hire** and **Talk** switches, saved as labels on its terminal (`office.hire`, `office.hire_max`, `office.talk`). Herdr has no permission system for `hc run` or `hc send`, so these cannot block anything on their own: the office tells the agent, flags helpers started against the rules (or ends them with `"enforce": "end"`), and notices when an agent labels itself more power than you gave it. See [docs/details.md](docs/details.md) and the [plan](docs/plans/agent-hire-and-talk.md).

## Settings

| Prop | Where | Default | Effect |
| --- | --- | --- | --- |
| `send` | floor block, `layouts/office.json` | `false` | card buttons type answers into agents |
| `demo` | floor block | `false` | draws a made-up floor |
| `enforce` | floor block | `"show"` | `"end"` removes helpers started against their parent's permissions |

Looks, desk order, lounge seats and width, the punch clock and card permissions are kept in the mod's local storage.

## Demo floor

`layouts/office-demo.json` draws seven made-up agents in two spaces. It reads no screen, runs no `git` or `ps`, sends nothing and focuses nothing, so it is safe to screenshot (the panes under the floor still show your real terminals, so crop to the floor). The screenshots above are this floor.

```sh
cp layouts/office-demo.json layouts/office-demo.svg "$home/layouts/"
herdr-app do layout.switch '{"name":"office-demo"}'
```

## Privacy

- Git runs read-only (`git status --porcelain`) and the floor shows counts, never paths.
- The context gauge keeps a percent and a model name from a fixed list.
- What a desk is running comes from `ps`: a program name and at most one short sub-command. Arguments never reach the screen.
- A blocked agent's question and last few lines show in its bubble and card. Nothing else off a screen is drawn or stored.

## Limits

No shepherd mode or escalation toasts (Herdr already toasts when an agent needs you). Looks repeat after seven agents. Tabs an agent opens with `tab.new` are separate desks; only `hc run` helpers are linked to their parent.

## Develop

```sh
node --experimental-default-type=module scripts/check-logic.js
node --experimental-default-type=module scripts/check-process.js
node --test scripts/check-ask.js
```

The checks cover the ported logic (counters, notices, punch clock, seating, the send gate, the approval reader, process allowlist, archive and restore) and the themes. The theme art is generated by `scripts/make-*-art.mjs` and `scripts/make-theme-backdrops.mjs`.

## Credits

The office logic is ported from [herdr-office](https://github.com/michaellandi/herdr-office) (MIT, like this layout). `mods/office-peek` is a clone of Herdr's own `peek` mod. Built against the layout guide in [herdr-app](https://github.com/herdrdev/herdr-app) and the [pasture example](https://github.com/herdrdev/herdr-layout-examples/tree/main/pasture).
