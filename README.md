# Herdr Office

[![check](https://github.com/michaellandi/herdr-office-layout/actions/workflows/check.yml/badge.svg)](https://github.com/michaellandi/herdr-office-layout/actions/workflows/check.yml)

A [Herdr](https://herdr.dev) desktop layout that draws your agents as blob people in an open-plan office. Working agents type at their desks. Idle ones go to the lounge to nap, get coffee and chat. An agent that needs you walks to the front of the room, raises a hand and says what it is stuck on. Click anyone for their card, and answer from it.

![Herdr Office through four themes while an agent works: in Cyberpunk a lead asks in the Threads column and Bo is working and types at his desk; in Dark a helper is hired and takes a desk; in Night office an agent needs approval, walks up and its card opens; in Starship the helper posts a result with a link, the approval clears and Bo walks to the lounge](docs/herdr-office.gif)

It is the GUI version of the [herdr-office](https://github.com/michaellandi/herdr-office) TUI plugin: a Herdr mod (QuickJS + GPUI), not a terminal pane or a web view.

## Themes

Pick a look from the **◐** menu in the header. Make your own with a `theme.json` and a few SVGs ([guide](mods/office/themes/README.md)).

| | | |
| --- | --- | --- |
| ![Dark](docs/themes/dark.png) **Dark** (plain) | ![Light](docs/themes/light.png) **Light** | ![Night office](docs/themes/night.png) **Night office** |
| ![Retro terminal](docs/themes/retro.png) **Retro terminal** | ![Cyberpunk](docs/themes/cyberpunk.png) **Cyberpunk** | ![Starship](docs/themes/starship.png) **Starship** |
| ![Holiday](docs/themes/holiday.png) **Holiday** | | |

A theme can change colors, backgrounds, desks, monitors, people, furniture and room names, and even how the desks are laid out. Starship is a full bridge: viewscreen, command chair, tactical station and a Ready Room. Holiday has Santa hats, a tree and hot cocoa at the North Pole. Dark has a quiet woven texture behind the rooms. **Match Herdr** follows the app's own theme.

Three themes also give the office a frame, drawn around Threads, the lounge, the rooms, the agent card and every button:

- **Starship**: a panel console look, with rounded elbow bars, pill buttons and uppercase titles in orange, lilac and rose.
- **Cyberpunk**: neon, with square boxes that have one cut corner, a glow in the speaker's colour, glitchy `// NAME` labels and `[ASK]`-style tags.
- **Retro terminal**: an amber CRT, with dark glass, faint scanlines and amber monospace titles, names and tags.

Buttons such as Hire and Send use each theme's accent colour, and Delete its warning colour. Text uses one size scale in every theme, matched to Herdr's own panels, so a theme never changes font sizes.

| | | |
| --- | --- | --- |
| ![Starship with Threads open](docs/themes/starship-threads.png) **Starship** | ![Cyberpunk with Threads open](docs/themes/cyberpunk-threads.png) **Cyberpunk** | ![Retro terminal with Threads open](docs/themes/retro-threads.png) **Retro terminal** |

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
- **Lounge.** Idle and finished agents sit on the couch, nap, read, get coffee and trade lines. Drag its right edge to resize it: the couch spreads everyone over its width, so a wider lounge gives long names more room. Names there are smaller and cut to fit their seat; hover one for the full name.
- **Rooms.** With two or more spaces, drag the edge between two neighbouring rooms to trade width between them. A room never gets narrower than one desk and its name pill. Double-click an edge to put that row back to an even split. Sizes are remembered per space.
- **Needs you.** A blocked agent stands at the front with a raised hand and a bubble with its question.
- **Helpers.** Terminals started with `hc run` stand in front of their parent's desk.
- **Cards.** Click someone to focus their terminal, double-click for their card: status, branch, context, model, and for a blocked agent the question with **Y / N / words / always** buttons. Rename agents and tabs from the card.
- **Threads.** Conversations between agents, and with you. The rail's **Threads** button opens them in a column at the left of the floor; the divider beside it drags, and a pop-out button turns it into a floating window (its dock button puts it back). Pick a thread to read it, reply in the box at the bottom (Enter sends, Shift+Enter adds a line, `@` lists who you can mention and Tab or Enter picks one), rename it with the pencil or a double-click on its title, or delete it with the trash can (two presses). **+** starts a new one. Links in messages open in your browser. See [Threads](#threads) below.
- **Header and rail.** Switch, rename, archive and restore spaces, pick a look, jump to any desk, filter the floor, open Herdr's **Files** and **Changes** panels, **+ Hire** a terminal or agent, run **Standup**, and move the floor/terminal split with ▲ and ▼: all terminal, both, or all office.
- **Hire.** A new agent may start up to 3 helpers until you change its card. With `send` on, it also gets a short first message on how Threads and helpers work in this office (`mods/office/brief.js`; the Threads lines are in `mods/office/steering.js`).

![The Threads window: the list, an open thread and the reply box](docs/threads/window.png)

More on each in [docs/details.md](docs/details.md).

## Threads

A thread is a conversation kept in Herdr's shared documents, so every agent and every Herdr window sees the same one. Agents (and the dialog) use `office-say`, installed at `~/.config/herdr-app/mods/office/office-say`. That is a small launcher that finds `node` even when the agent's shell has none on PATH, then runs `office-say.mjs` beside it:

```sh
office-say new "Fix the flaky login test" --to t7     # prints the new id
office-say say th-abc12 question "Which branch?"      # kinds: ask, question, answer, status, note, result
office-say say th-abc12 result "Fixed" --state done   # a result closes the thread
office-say show [th-abc12]                            # the list, or one thread
office-say rename th-abc12 "Login test fixed"
office-say owner th-abc12 t9                          # hand the thread to another terminal
office-say rm th-abc12
office-say check                                      # run by an agent: can its shell reach Threads? (shown on its card)
office-say help                                       # how Threads work, as agents are told
```

Who gets a message: the thread's owner plus anyone it `@mentions`; `@all` (or `--all`) reaches every member. Your own notes from the dialog also reach every member that is not a helper, so you talk to the coordinators and they pass work on. A rename note reaches everyone. Messages are typed into agents with `hc send` only when `send` is on; `--quiet` saves without delivering. More in [docs/details.md](docs/details.md#threads).

### Agents on every CLI

Each agent CLI reads different instruction files and runs commands under different rules, so the office tells agents about Threads in three ways, all from the same lines in `mods/office/steering.js`:

- **Hire brief.** An agent you hire from **+ Hire** gets it once it is idle (with `send` on).
- **First message.** Any other agent, such as a helper started with `hc run`, or one whose CLI reports no status (Gemini CLI, Cursor's CLI), gets the steering with the first thread message it receives.
- **Skill (optional).** `office-say install-skill` writes a `herdr-office-threads` skill into the skills folder of each agent CLI set up on your machine: Claude Code, Codex and goose, Gemini CLI, Kiro, Cursor, Amp, opencode and Copilot. Then agents know about Threads in every session, also after their context is compacted. `--for claude,kiro` picks CLIs, `--dry-run` shows what it would write, and `uninstall-skill` removes it. A copy is in [`skills/herdr-office-threads`](skills/herdr-office-threads/SKILL.md).

Each agent's card has a **threads** line. It says **works** once the agent ran `office-say check` from its own shell, which proves its sandbox, approvals and environment let it post. It says **failed**, with the reason, when the check fails, and **not checked** before that. [docs/details.md](docs/details.md#agents-on-different-clis) has what each CLI needs.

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

Looks, desk order, lounge seats and width, room widths (by space), the punch clock and card permissions are kept in the mod's local storage.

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
node --experimental-default-type=module scripts/check-steering.js
node --test scripts/check-ask.js
```

The checks cover the ported logic (counters, notices, punch clock, seating, the send gate, the approval reader, process allowlist, archive and restore), the Threads steering and `office-say` (run against a stand-in for `hc`), and the themes. The theme art is generated by `scripts/make-*-art.mjs` and `scripts/make-theme-backdrops.mjs`. The animation at the top is recorded from the demo floor by `scripts/record-demo.mjs` (see the top of that file; it needs a separate Herdr home and ffmpeg).

## Credits

The office logic is ported from [herdr-office](https://github.com/michaellandi/herdr-office) (MIT, like this layout). `mods/office-peek` is a clone of Herdr's own `peek` mod. Built against the layout guide in [herdr-app](https://github.com/herdrdev/herdr-app) and the [pasture example](https://github.com/herdrdev/herdr-layout-examples/tree/main/pasture).
