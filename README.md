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
scripts/install.sh
herdr-app do layout.switch '{"name":"office"}'
```

The script links the checkout into `~/.config/herdr-app` (or `$HERDR_APP_HOME`): `layouts/office.json`, `layouts/office.svg`, `mods/office` and `mods/office-peek`. It never overwrites anything. A real file or folder in the way is moved to `~/.config/herdr-app/data/office-backups/<date>/` first (under `mods/` or `layouts/`; a second one the same day goes to `<date>-2`), never into `mods/`, because Herdr loads every folder there as a mod. If the `office.json` it moves aside has edits of your own, the script says so in a boxed notice: redo them in the new layout, or clone the layout to keep your own. Run it again at any time; it only reports what is already linked.

Switch back with Ctrl+Shift+L. `scripts/install.sh --uninstall` removes the links and puts the newest backup back from `data/office-backups`; Herdr's own layouts and mods are untouched. Prefer the terminal app? Use the [herdr-office](https://github.com/michaellandi/herdr-office) plugin instead.

[herdr-pkg](https://github.com/manastalukdar/herdr-pkg) can also install this repo, as copies that it merges on update. Use it or `scripts/install.sh` for one install, not both.

## Update

```sh
cd herdr-office-layout
git pull
scripts/install.sh --reload
```

Or let the office do it: when a newer release is out, the gear in the header gets a small dot, and **Settings → Updates** shows "v1.5.0 available · What's new" with an **Update** button. It shows the two commands above for the checkout the install links point to, and runs them only when that checkout is a clean `main` tracking `origin/main` that can fast-forward; otherwise it says why and what to run by hand (see [details](docs/details.md#updates)).

`--reload` loads the new code in the open window by switching to another layout and back (your terminals keep running). Herdr sees changes to the linked layout file at once, but not to a linked mod folder, so without `--reload` the new version shows the next time you switch layouts or restart Herdr. The version is in `mods/office/mod.json`, and [CHANGELOG.md](CHANGELOG.md) lists what changed.

Your own things are kept outside the checkout, so an update does not touch them:

- **Switches** (Answer for me, End extra helpers, Helper limit, New cards allow) are in **Settings** (the gear at the far right of the header), kept in Herdr's shared documents. The ◐ menu has the looks only.
- **Start folders** for new hires (a space's gear, and the default in Settings) are kept in Herdr's shared documents too (`office.startPaths`).
- **Your themes** go in `~/.config/herdr-app/office-themes/` (see [themes](mods/office/themes/README.md)).
- **Looks, desk order, the lounge, the punch clock and card permissions** are in the mod's local storage in `~/.config/herdr-app/data/office/`.
- **Window sizes and which columns are shown** are kept by Herdr in `layouts/.state/`.

Want your own layout instead (a different arrangement, extra panels)? Duplicate it with `herdr-app do layout.clone '{"name":"office","as":"my-office"}'`. A clone is yours and is never updated, but it still uses the office mod, so the mod updates as above.

## Using it

- **Desks.** Each agent has a home desk in a room for its space. The monitor shows what it is running, `APPROVE?` while it needs you, and a screensaver while idle. Drag a desk onto another seat to reorder. Plain terminals get a desk too.
- **Lounge.** Idle and finished agents sit on the couch, nap, read, get coffee and trade lines. Drag its right edge to resize it: the couch spreads everyone over its width, so a wider lounge gives long names more room. Names there are smaller and cut to fit their seat; hover one for the full name.
- **Rooms.** With two or more spaces, drag the edge between two neighbouring rooms to trade width between them. A room never gets narrower than one desk and its name pill. Double-click an edge to put that row back to an even split. Sizes are remembered per space.
- **Needs you.** A blocked agent stands at the front with a raised hand and a bubble with its question.
- **Helpers.** Terminals started with `hc run` stand in front of their parent's desk, the most active first. Click one to bring up its live terminal with its card on top.
- **Cards.** Click someone to focus their terminal, double-click for their card: status, branch, context, model, and for a blocked agent the question with **Y / N / words / always** buttons. Rename agents and tabs from the card.
- **Threads.** Conversations between agents, and with you. The rail's **Threads** button opens them in a column at the left of the floor; the divider beside it drags, and a pop-out button turns it into a floating window (its dock button puts it back). Pick a thread to read it, reply in the box at the bottom (Enter sends, Shift+Enter adds a line, `@` lists who you can mention and Tab or Enter picks one), rename it with the pencil or a double-click on its title, or delete it with the trash can (two presses). **+** starts a new one. Links in messages open in your browser. See [Threads](#threads) below.
- **Agent graph.** The **Graph** button in the header, left of the look menu, swaps the floor for every live agent drawn as a tree, left to right: a desk at the left, its helpers in the next column, helpers of helpers after those, grouped by machine and space. The same button, now reading **Office**, brings the floor back, and the pop-out in the graph's bar moves it into a window. Click a helper for its window, a desk to focus it (double-click for its card). See [docs/details.md](docs/details.md#agent-graph).
- **Header and rail.** At the left of the header, the space button and the desks list; at the right, Graph / Office, ◐, ⏰ and ⚙. Switch, rename, archive and restore spaces, switch between the office and the agent graph, pick a look, change the office's settings (the gear), schedule prompts (⏰), jump to any desk, filter the floor, open Herdr's **Files** and **Changes** panels, **+ Hire** a terminal or agent, run **Standup**, and move the floor/terminal split with ▲ and ▼: all terminal, both, or all office.
- **Start folders.** A new hire starts in its space's folder. To start somewhere else without changing directory after each hire, give the space a start folder: the gear beside it in the header's space menu opens its settings (its name and start folder, typed or picked with **Browse…**), and **+ New space** asks for one too. **Default start folder** in Settings covers every space on this computer that has none. See [details](docs/details.md#start-folders-where-new-hires-start).
- **Schedules.** The **⏰** key, just left of the gear, sends a prompt to a desk at set times: every N minutes, hourly, daily, weekdays, weekly, or a cron line. A busy desk gets it once it is idle, and a newer run replaces one still waiting. It runs only while Herdr shows the office, and missed runs are not caught up. See [details](docs/details.md#schedules).
- **Hire.** A new agent may have up to 3 helpers in its whole tree (its helpers and theirs) until you change its card. With `send` on, it also gets a short first message on how Threads and helpers work in this office (`mods/office/brief.js`; the Threads lines are in `mods/office/steering.js`).

![The Threads window: the list, an open thread and the reply box](docs/threads/window.png)

More on each in [docs/details.md](docs/details.md).

## Threads

A thread is a conversation kept in Herdr's shared documents, so every agent and every Herdr window sees the same one. Agents (and the dialog) use `office-say`, installed at `~/.config/herdr-app/mods/office/office-say`. That is a small launcher that finds `node` and `hc` even when the agent's shell has neither on PATH, then runs `office-say.mjs` beside it:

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

A message over 4,000 characters is refused, never cut: shorten it, or add `--split` to send it in numbered parts.

### Threads as MCP tools (optional)

Agents can use typed tools instead of a shell: `thread_list`, `thread_show`, `thread_new`, `thread_say`, `thread_rename` and `thread_owner`; `office_me`, which tells an agent its own Hire, helper limit, tree budget left and Talk, as its card shows them; and `helper_hire`, `helper_list` and `helper_done`, which start, list and end its own helpers under the same rules as the card, launched the way **+ Hire** launches an agent. They come from an MCP server the launcher starts with `office-say mcp`. The tools check names, kinds and length before anything is posted, and the server's instructions tell the agent how Threads and helpers work, so a hire that has the server gets no typed brief. Nothing is written into your projects.

The server works on this computer only: it talks to this computer's Herdr core, and the office gives the server to no hire on another machine. Agents on another machine use office-say there, and their Threads stay on that machine.

- **Kiro**, once, for every session: **Set up** on the Hire screen, which warns when Office MCP for new hires is on and Kiro would not get the tools, shows and runs this command for you. Once it is set up, Settings says so in the Office MCP row ("Kiro set up"), with a plain **Remove**. By hand (the scope is required: without it `mcp add` writes the current folder's `.kiro/settings/mcp.json`):

  ```sh
  kiro-cli mcp add --scope global --name herdr-office --command sh --args ~/.config/herdr-app/mods/office/office-say --args mcp
  ```

  The entry is global, so every kiro-cli session starts the server, also outside Herdr; there it offers no tools and stays quiet. **Remove** takes it out again. The first call asks for approval. Pick **Create allow rule**, scope **user**, then change the rule's `match` in `~/.kiro/settings/permissions.yaml` to `herdr-office/*` so all six tools are covered. In a `--no-interactive` run, pass `--trust-tools='@herdr-office/*'`.
- **Claude Code**: with **Office MCP for new hires** (Settings, on by default), a Claude hire starts with the server for that launch (`--mcp-config`) and its tools allowed. To start one yourself: `claude --mcp-config='{"mcpServers":{"herdr-office":{"command":"sh","args":["'"$HOME"'/.config/herdr-app/mods/office/office-say","mcp"]}}}' --allowedTools=mcp__herdr-office`.

## Agent graphs

Agents start helpers, and helpers start their own. The floor keeps one desk per agent you started, with up to three of its helpers in front of it, the most active first: whoever needs you, then the busy ones, then the done ones. A helper with helpers of its own wears a small tree badge with how many are below it, and stands as busy while anything below it works. Click a helper for its window, which lists its whole tree with each agent's status and how long.

![A helper's window: its status, who it is a helper of, the switches it inherited from its desk, and its own helpers as a tree](docs/agent-graph/helper-window.png)

The switches on a desk's card cover its whole tree. Every helper below the desk inherits them as they change, and its window says where they come from ("Inherited from Ada"). A helper can be narrowed, never widened past the tree above it. The hire limit is one budget for the whole tree, counted across every level, so the card says "7 of 6 helpers, 1 over" and the newest extras are flagged. Talk set to family means the desk and everyone in its tree.

![A desk's card with its budget line: 7 of 6 helpers, 1 over](docs/agent-graph/desk-card.png)

The header's **Graph** button draws all of it at once, in the floor's place: every live agent as a tree, left to right: a desk at the left and its helpers in columns to the right, each a capsule joined to its parent by a curve in the helper's status colour, grouped by machine and then by space. Each agent shows its status and how long, and its labels as small chips; a helper over its desk's budget or started against the rules is marked. Click a helper for its window or a desk to focus it (a double-click opens its card over the graph), fold a subtree away with the chevron at the right of its capsule, drag and scroll to move around, zoom with the slider, Cmd and the wheel or a pinch, or press **Fit** to see everything. The pop-out in the graph's bar moves it into a window of its own. The rules are in [docs/details.md](docs/details.md#permissions-hiring-and-talking) and the graph in [docs/details.md](docs/details.md#agent-graph).

![The Graph view in the floor's place: three desks on two machines, each a capsule at the left with its helpers in columns to the right, joined by curves in each helper's status colour; two helpers under Ada are marked over budget, and the helpers on the studio machine are marked not allowed](docs/agent-graph/graph.png)

The same Graph view in Cyberpunk's neon frame, with square capsules:

![The Graph view in the Cyberpunk theme: the same left-to-right capsules in neon boxes, with the over budget and not allowed tags](docs/agent-graph/graph-cyberpunk.png)

## Answering for you

Off by default. Turn on **Answer for me** in Settings (the gear in the header) and the card buttons type the answer into the agent (`y`, `n`, a menu choice, or words). With it off they only focus the agent. The choice is kept in Herdr's shared documents (`office.send`), not in the layout file. An earlier setting is picked up once, the first time the office starts after an update: the version before kept it in `office.allowSend`, so it carries over.

## Permissions

An agent's card has **Hire** and **Talk** switches, saved as labels on its terminal (`office.hire`, `office.hire_max`, `office.talk`). A new card starts with Hire on (helpers) and Talk family, unless you change **Default Hire** and **Default Talk** in Settings. They cover the agent's whole tree of helpers (see [Agent graphs](#agent-graphs)). Herdr has no permission system for `hc run` or `hc send`, so these cannot block anything on their own: the office tells the agent, flags helpers started against the rules (or ends them, with **End extra helpers** in Settings), and notices when an agent labels itself more power than you gave it. See [docs/details.md](docs/details.md) and the [plan](docs/plans/agent-hire-and-talk.md).

## Settings

| Setting | Where | Default | Effect |
| --- | --- | --- | --- |
| Answer for me (`office.send`) | Settings | off | card buttons type answers into agents |
| End extra helpers (`office.enforce`) | Settings | off (`"show"`) | removes helpers started against their parent's permissions, instead of only flagging them |
| Helper limit (`office.hireLimit`) | Settings | 100 | the most helpers any card may allow; a lower limit cuts cards above it while it is set (extras flagged, not ended before your next card change) |
| New cards allow (`office.hireStart`) | Settings | 3 | the helpers a new card starts with, 1 up to the Helper limit; cards already set keep their number |
| Default Hire (`office.hireDefault`) | Settings | helpers | Hire on a new card: `off` or `helpers`; cards already set keep their own |
| Default Talk (`office.talkDefault`) | Settings | family | Talk on a new card: `off`, `family`, `space` or `all`; cards already set keep their own |
| Office MCP for new hires (`office.mcpHires`) | Settings, Agents | on | a Claude Code hire starts with the office's Threads MCP server and its tools allowed, and gets the server's instructions instead of the typed hire brief; other hires' typed brief says to use the `thread_` tools when the agent has them; agents already running are not changed |
| Check for updates (`office.updateCheck`) | Settings, Updates | on | asks GitHub once a day for the latest release; off: nothing is fetched (the answer is kept in `office.update`) |
| Start folders (`office.startPaths`) | a space's gear in the space menu; **Default start folder** in Settings | not set | where new hires start: a folder per space, or a default for every space on this computer; unset, hires start in their space's folder |
| Schedules (`office.schedules`) | ⏰ in the header | none | prompts sent to a desk at set times, while Herdr is open |
| `demo` | floor block, `layouts/office-demo.json` | `false` | draws a made-up floor (the demo layout only; it never types into anyone) |

The stock layout has no `send` or `enforce` props on the floor block, so updating it does not change the name of the mod's storage file. A layout you keep yourself may still have them; they are only starting values, used when a switch has never been set. Looks, desk order, lounge seats and width, room widths (by space), the punch clock and card permissions are kept in the mod's local storage.

## Demo floor

`layouts/office-demo.json` draws seven made-up agents in two spaces. It reads no screen, runs no `git` or `ps`, sends nothing and focuses nothing, so it is safe to screenshot (the panes under the floor still show your real terminals, so crop to the floor). The screenshots above are this floor.

```sh
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
cp layouts/office-demo.json layouts/office-demo.svg "$home/layouts/"
herdr-app do layout.switch '{"name":"office-demo"}'
```

## Privacy

- Git runs read-only (`git status --porcelain`) and the floor shows counts, never paths.
- The context gauge keeps a percent and a model name from a fixed list.
- What a desk is running comes from `ps`: a program name and at most one short sub-command. Arguments never reach the screen.
- A blocked agent's question and last few lines show in its bubble and card. Nothing else off a screen is drawn or stored.
- The office asks GitHub once a day for the latest release (no token, nothing about you or your agents is sent); turn it off in Settings → Updates.

## After a restart

Herdr brings a kept terminal back with the command its program reported (OSC 7577). kiro-cli reports one; Claude Code does not, so a Claude terminal used to come back as a shell. A Claude agent started with **+ Hire** runs through `mods/office/claude-resume`, which picks the session id, reports `claude --resume <id>` with the same arguments, and then starts Claude, so after a restart it is back in the same conversation. Quitting Claude yourself still leaves a shell.

Claude terminals you start yourself are not covered. To cover them too, add this to your `~/.zshrc` or `~/.bashrc` (it only changes `claude` with no prompt or subcommand, in a Herdr terminal):

```sh
# Claude Code that comes back after a Herdr restart (herdr-office). Only in a
# Herdr terminal, and only for `claude` with options alone (no prompt, no
# subcommand, no session or print flags); anything else runs Claude as usual.
claude() {
  if [ -n "${OSC7577_TOKEN:-}" ] && [ -t 1 ]; then
    _cr_wrap=1
    for _cr_a in "$@"; do
      case $_cr_a in
        -p|--print|-r|--resume|--resume=*|-c|--continue|--session-id|--session-id=*|--fork-session) _cr_wrap= ;;
        -*) ;;
        *) _cr_wrap= ;;
      esac
    done
    if [ -n "$_cr_wrap" ]; then
      unset _cr_wrap _cr_a
      sh "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/office/claude-resume" claude "$@"
      return
    fi
    unset _cr_wrap _cr_a
  fi
  command claude "$@"
}
```

## Limits

No shepherd mode or escalation toasts (Herdr already toasts when an agent needs you). Looks repeat after seven agents. Tabs an agent opens with `tab.new` are separate desks; only `hc run` helpers are linked to their parent.

## Develop

```sh
node scripts/test.mjs             # everything below, then the scripts/tests/ suite
node scripts/test.mjs --coverage  # with a per-module coverage table, as CI runs it
```

[docs/testing.md](docs/testing.md) has the conventions and how to add a test. The checks on their own:

```sh
node --experimental-default-type=module scripts/check-logic.js
node --experimental-default-type=module scripts/check-process.js
node --experimental-default-type=module scripts/check-steering.js
node --test scripts/check-ask.js
sh scripts/check-install.sh
```

The checks cover the ported logic (counters, notices, punch clock, seating, the send gate, the approval reader, process allowlist, archive and restore), the Threads steering and `office-say` (run against a stand-in for `hc`), and the themes. `check-install.sh` runs `scripts/install.sh` in a temporary home. The theme art is generated by `scripts/make-*-art.mjs` and `scripts/make-theme-backdrops.mjs`. The animation at the top is recorded from the demo floor by `scripts/record-demo.mjs` (see the top of that file; it needs a separate Herdr home and ffmpeg).

## Credits

The office logic is ported from [herdr-office](https://github.com/michaellandi/herdr-office) (MIT, like this layout). `mods/office-peek` is a clone of Herdr's own `peek` mod. Built against the layout guide in [herdr-app](https://github.com/herdrdev/herdr-app) and the [pasture example](https://github.com/herdrdev/herdr-layout-examples/tree/main/pasture).
