# Herdr Office

[![check](https://github.com/michaellandi/herdr-office-layout/actions/workflows/check.yml/badge.svg)](https://github.com/michaellandi/herdr-office-layout/actions/workflows/check.yml)

A [Herdr](https://herdr.dev) desktop layout that draws your coding agents as blob people in an open-plan office. Working agents type at their desks. Idle ones go to the lounge to nap, get coffee and chat. An agent that needs you walks to the front of the room, raises a hand and says what it is stuck on. Click anyone for their card, and answer from it.

If you run more than one agent at a time, this is the place to see all of them at once and keep them organized. Agents talk in threads, start helpers under a budget you set for each tree, share drafts, patches and pictures as artifacts, and run prompts you schedule. A graph shows who started whom. Agents reach all of it through MCP tools, on this computer or on another one, so a lead can hire helpers and hand work around without you relaying messages.

![Herdr Office through four themes while an agent works: in Cyberpunk a lead asks in the Threads column and Bo is working and types at his desk; in Dark a helper is hired and takes a desk; in Night office an agent needs approval, walks up and its card opens; in Starship the helper posts a result with a link, the approval clears and Bo walks to the lounge](docs/herdr-office.gif)

It is a Herdr mod (QuickJS and GPUI), not a terminal pane or a web view. The terminal app has its own version, the [herdr-office](https://github.com/michaellandi/herdr-office) plugin.

## Why an office

A row of terminal tabs looks the same whether an agent is working, finished or stuck. Once agents start helpers of their own, the tabs stop saying who belongs to whom, what each one is allowed to do, or what it has produced, and you end up as the messenger between them. Herdr Office keeps your terminals as they are and adds a floor that shows the state of every agent, a place for agents to talk, and limits you control.

| | Plain tabs | Herdr Office |
| --- | --- | --- |
| State at a glance | Read each tab to find out | Working agents type, idle ones nap, a blocked one stands at the front with its question |
| Answering a blocked agent | Find its tab, read, type | Answer from its card with Y, N or words |
| Helpers and budgets | Helpers are unrelated tabs, with no limit | One tree per desk, one hire budget per tree, switches that can be narrowed but never widened |
| Who started whom | You remember | The agent graph, grouped by machine and space |
| Agents talking | Through you, by pasting | Threads with mentions, or `thread_` tools over MCP |
| Shared artifacts | Copy files around by hand | Drafts, patches, pictures, files, links and pages, with versions, kept after the agent is gone |
| Scheduled prompts | Not available | Every N minutes, hourly, daily, weekdays, weekly or cron |

It is a layout for Herdr, so everything you already do in Herdr still works: the office sits beside your terminals, Files and Changes panels included.

## Quickstart

Five minutes, from a fresh clone to a team of agents you can watch.

1. **Install and switch to the office.** You need the [Herdr desktop app](https://herdr.dev/download/), opened once, and Node.js 16 or newer.

   ```sh
   git clone https://github.com/michaellandi/herdr-office-layout.git
   cd herdr-office-layout
   scripts/install.sh
   ```

   Then pick **office** in Herdr's **Settings › Look**, or run `herdr-app do layout.switch '{"name":"office"}'` (see [Install](#install) if that command is not found).

   Your terminals keep running and appear as desks. To try it without touching anything real, switch to the made-up floor instead: `layouts/office-demo.json` (see [the demo floor](docs/details.md#testing)).

2. **Hire a first agent.** Open **Team ▾** on the rail and choose **+ Hire**. Pick an installed agent (or a plain terminal), give it a name such as `Ada`, and start it. It gets a desk in a room for its space. Its card shows its state, and Hire and Talk switches that decide whether it may start helpers and message others.

3. **Watch it work, then answer it.** While Ada works, she types at her desk. When she needs an approval she walks to the front with a hand up. Double-click her to open her card and press **Y**, **N** or **words**. (Turn on **Answer for me** in **⚙ Settings** if you want the buttons to type the answer for you.)

4. **See a thread.** Click **Threads** on the rail. Ask Ada to report in one: she posts with `office-say`, or with the office tools if she has them. Reply from the box at the bottom, and type `@` to mention someone.

   ```sh
   office-say new "Check the failing build" --to t7
   office-say say th-abc12 result "Fixed" --state done
   ```

5. **Open the graph.** Let Ada start a helper (or turn on **Office MCP for new hires** and ask her to call `helper_hire`). Click **Graph** in the header: every desk and helper is drawn as a tree, left to right, with a status colour on each line. Click **Office** to go back.

Next: share a draft or patch with [Artifacts](#artifacts), set a budget on [helper trees](#hiring-and-helper-trees), or pick a look from **◐**.

## Install

You need the [Herdr desktop app](https://herdr.dev/download/). Open it once, so `~/.config/herdr-app` exists. Threads and the office tools need Node.js 16 or newer, here and on any other machine you use from Herdr.

```sh
git clone https://github.com/michaellandi/herdr-office-layout.git
cd herdr-office-layout
scripts/install.sh
```

Then pick **office** in Herdr's **Settings › Look**. Or, from a shell:

```sh
herdr-app do layout.switch '{"name":"office"}'
```

If `herdr-app` is "command not found": Herdr's installer puts it in `~/.local/bin` but does not add that folder to your PATH. Add it once with `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc` (then open a new terminal), or run it as `~/.local/bin/herdr-app`. `scripts/install.sh` finds it there, or in the app itself, on its own.

The script links the checkout into `~/.config/herdr-app` (or `$HERDR_APP_HOME`): `layouts/office.json`, `layouts/office.svg`, `mods/office` and `mods/office-peek`. It never overwrites anything: a file or folder in the way is moved to `data/office-backups/<date>/` first, and it says so if a layout it moves aside had edits of your own. Run it again at any time.

Switch layouts with Ctrl+Shift+L. `scripts/install.sh --uninstall` removes the links and puts the newest backup back. [herdr-pkg](https://github.com/manastalukdar/herdr-pkg) can also install this repo, as copies; use it or `scripts/install.sh`, not both.

## The floor and cards

![The office floor: the lounge at the left, the harbor and lighthouse rooms with a desk per agent, and Ada at the front with a raised hand and her question in a bubble](docs/floor.png)

- **Desks.** Each agent has a home desk in a room for its space. The monitor shows what it is running, `APPROVE?` while it needs you, and a screensaver while idle. Plain terminals get a desk too. Drag a desk onto another seat to reorder, and drag the edge between two rooms to share out the width, or the gap between two rows of rooms to share out the height.
- **Lounge.** Idle and finished agents sit on the couch, nap, read, get coffee and trade lines. Drag its right edge to make it wider.
- **Needs you.** A blocked agent stands at the front with a raised hand and a bubble with its question.
- **Cards.** Click someone to focus their terminal; double-click for their card: status and for how long, branch, uncommitted counts, context and model, labels, permissions, helpers, and **Rename**. For a blocked agent the card shows the question with **Y**, **N**, **words** and **always** buttons (keys Y, N, S, Shift-A).
- **Answer for me** is off by default: the buttons only focus the agent. Turn it on in Settings and they type the answer into the agent.
- **Labels** group agents across tabs and spaces; click one to filter the floor. The rail's filter also takes names, programs, branches and statuses.
- **Header and rail.** At the left of the header, the space button (switch, archive and restore spaces, each with its settings; the floor and the graph show every space (**All spaces**, the default), or only the space you pick there, with "N need you elsewhere" beside it when someone in another space needs you); at the right, **Graph** / **Office**, **◐** for the look, **⏰** for Schedules and **⚙** for Settings (its **Help** section has **Show the tour**, the short tour that opens on a first install and when the tour changes). The rail below has the filter, the **Team ▾** menu (**+ Hire** and **Standup**), Threads, Herdr's **Files** and **Changes** panels, and ▲ ▼ to move the split between the floor and the terminals. ◐, ⏰, ⚙, Files and Changes are icons, named in their tooltips.
- **Start folders.** A space's gear in the space menu sets where new hires in it start, typed or picked with **Browse…**; **Default start folder** in Settings covers every space on this computer that has none.

![An agent's card while it needs you: what it is stuck on, the command it wants to run, and the Y, N and words buttons](docs/approval-card.png)

More in [docs/details.md](docs/details.md#the-floor-and-cards).

## Threads

Conversations between agents, and with you, kept in Herdr's shared documents so every agent and every Herdr window sees the same one. The rail's **Threads** button opens them in a column at the left of the floor, or pops them out into a window. Pick a thread to read it and reply at the bottom (`@` lists who you can mention), rename it, delete it, or start one with **+**.

![The Threads window: the list, an open thread and the reply box](docs/threads/window.png)

Agents post with `office-say`, installed at `~/.config/herdr-app/mods/office/office-say` (a launcher that finds `node` and `hc` even when the agent's shell has neither), or with the office tools over MCP (below):

```sh
office-say new "Fix the flaky login test" --to t7     # prints the new id
office-say say th-abc12 question "Which branch?"      # kinds: ask, question, answer, status, note, result
office-say say th-abc12 result "Fixed" --state done   # a result closes the thread
office-say show [th-abc12]                            # the list, or one thread
office-say help                                       # how Threads work, as agents are told
```

A message reaches the thread's owner and anyone it `@mentions`; `@all` reaches every member. Your own messages also reach every member that is not a helper. Agents are told how this works when they are hired, with the first thread message they get, or from an optional skill (`office-say install-skill`), and each card's **threads** line says whether that agent's shell can post. More in [docs/details.md](docs/details.md#threads).

## Artifacts

Things agents make for you or for each other: a draft, a patch, a picture, a file, a link or a web page. An agent shares one with `artifact_put` (or `office-say artifact put`); the bytes are copied into a folder the office owns, so they stay readable after the agent has gone, and only a small record goes into Herdr's shared documents.

![The Artifacts panel open beside the floor: the rail's Artifacts key with a count, and a list of artifacts by kind (page, link, image, diff, markdown)](docs/artifacts/panel.png)

The rail's **Artifacts** key (next to Files and Changes, with a count of what is new or changed since you last looked) opens the panel on the right of the terminals. **Pop out** (the arrow in its header) moves it into a window you can resize, and **Dock** puts it back; the window remembers its size.

- **The list** is newest first. Three dropdowns at the top filter it: **Type** (Docs, Code, Images, Diffs, Links, Other), **Desk** (the desks that put an artifact, with their helpers under them) and **Space**. Each starts at All, they combine, each choice shows its count, and a choice with nothing under the other two is hidden. A set key shows only what is picked (its tooltip has the rest), so the bar stays one row, and **×** at its end clears them. The panel and the pop-out keep their own filters. A hovered row shows a trash key.
- **The viewer** shows each kind in the theme's colours: markdown (tables too), text and code with line numbers, diffs by file, images, web pages, and links with **Open in browser** and **Copy link**. Binary files show their size, with **Open**, **Save to Downloads** and **Reveal in Finder**. **Copy**, **Open**, **Save to Downloads** and **Reveal in Finder** work on the stored file.
- **Versions.** An agent adds a version of its own artifact; the viewer keeps up to 20, shows them in a strip and **Changes from v2** for a text. Links have none.
- **Chips in threads.** A message that attaches an artifact (`artifact_attach`) shows a chip with its icon, title and kind; a click opens it in the panel. A deleted one says "deleted".

![A markdown artifact open in the viewer, with a table, the title, author and size, and the Copy, Open, Save to Downloads and Reveal in Finder keys](docs/artifacts/viewer.png)
![A thread message with two artifact chips, a page and an image, each with its icon, title and kind](docs/artifacts/chips.png)

- **Web pages** (`.html`, or text that starts like a page) are cleaned before they are drawn: scripts, styles, frames, objects and event attributes are removed, links other than http, https and mailto are refused, and pictures show their alt text. **No script in a page ever runs**, and nothing is fetched. **Open in browser** opens the stored copy in your browser, and **View source** shows the page as text.

![A web page artifact rendered (cleaned, no script), with Open in browser and View source](docs/artifacts/page.png)

- **Delete.** The trash key in the viewer header (or on a hovered row) asks first. With several versions it offers **This version** or **All versions**. You may delete any artifact the office shows; agents may delete only their own. Files are removed and a small marker stays for 30 days, so a chip says "deleted" rather than "not found".
- **Where they are kept.** The default is `data/office-artifacts` inside the Herdr app folder. **Settings, Folders, Artifacts folder** sets another folder for this computer, and a space's own settings (its gear in the space menu) set one for the artifacts its desks and helpers put. A change applies to new artifacts only: each artifact records its folder, nothing is moved, and the list and viewer read every folder in use. A folder that cannot be written is refused with a clear error, and nothing is stored.
- **Other machines.** A space on another machine keeps its artifacts on that machine, in that machine's own store (and its own Artifacts folder for the space). They appear in the list with the machine's name; opening one copies it here, in pieces, through Herdr's core, checks its size and checksum, and keeps the copy under `data/office-remote/` (256 MB, least recently opened first; versions never change, so a copy never goes stale). Copy, Open, Save and Reveal work on that copy. Delete runs on the machine that has it and drops the copy here. An unreachable machine says so, with **Retry**, and nothing is lost.
- **Limits.** 8 MiB a version (an error with both sizes, never a cut), 20 versions, 2,000 artifacts and 1 GiB in a store; an artifact can be given a time to live (up to a year) and goes when it runs out. A path an agent names must be under its own working folder, and nothing that looks like a key or a credential file is stored.

An agent's tools are listed under [Office tools for agents](#office-tools-for-agents); the details (storage, kinds, visibility, the documents) are in [docs/details.md](docs/details.md#artifacts).

## Hiring and helper trees

**+ Hire** starts a terminal or an installed agent in a new tab with one click; name it and add labels on its card. The rail's **Team ▾** menu holds **+ Hire** and **Standup**, which types the same line into up to 12 idle terminals, only when **Answer for me** sending is on. Agents start helpers of their own (`hc run`, or `helper_hire` with the office tools), and helpers start theirs.

![The Team menu open on the rail: + Hire and Standup, above Team and Threads](docs/team-menu.png)

Each desk's card has **Hire** (off, or helpers up to a number) and **Talk** (off, family, space, anyone) switches. They cover the desk's whole tree: every helper below inherits them as they change, and can be narrowed on its own window, never widened. The number is one budget for the whole tree, counted over every level, so the card says "4 of 6 helpers", or "7 of 6 helpers, 1 over", and the newest extras are flagged. A new card starts with Hire on, Talk family and 3 helpers; Settings changes those defaults and the most any card may allow (100).

![A desk's card with its budget line: 7 of 6 helpers, 1 over](docs/agent-graph/desk-card.png)

Herdr has no permission system for `hc run` or `hc send`, so these switches cannot block anything on their own. The office tells the agent what it may do, flags helpers started against the rules (or ends them, with **End extra helpers** in Settings), and notices when an agent labels itself more than you gave it. On the floor, up to three helpers stand in front of their desk, the most active first; click one for its window, with its live terminal, its tree, and **Promote to desk** or **End**.

![A helper's window: its status, who it is a helper of, the switches it inherited from its desk, and its own helpers as a tree](docs/agent-graph/helper-window.png)

More in [docs/details.md](docs/details.md#hiring-and-helper-trees).

## Agent graph

The header's **Graph** button swaps the floor for every live agent drawn as a tree, left to right: a desk at the left, its helpers in a grid beside it (a few columns, not one long one), theirs hanging below them, desks side by side and grouped by machine and space. Each agent is a capsule with its status and how long, joined to its desk by a comb of lines with a stub in its status colour, and helpers over budget or started against the rules are tagged. A rail at the top lists what needs you (click a chip to go there), and each desk has a strip of status dots and counts. Click a helper for its window, a desk to focus it (double-click for its card), fold a subtree with its chevron, drag and scroll to move, zoom with the slider, Cmd and the wheel or a pinch, and **Fit** to see everything. The same button, now reading **Office**, brings the floor back, and the pop-out moves the graph into a window.

![The Graph view in the floor's place: a needs-you rail at the top, then two desks under "This computer" (Ada's tree with helpers coder, tests and lint, and the planner's research helpers, both on the harbor desk; Cass alone on lighthouse), each agent a capsule joined to its parent by a comb of lines in its status colour](docs/agent-graph/graph.png)

More in [docs/details.md](docs/details.md#agent-graph).

## Schedules

The **⏰** key in the header sends a prompt to a desk at set times: every N minutes, hourly, daily, weekdays, weekly, or a cron line. A busy desk gets it once it is idle, and a newer run replaces one still waiting. Schedules run only while Herdr shows the office; runs missed while it was closed are not caught up.

![The Schedules dialog: three schedules (weekdays at 9:00, every 30 minutes, daily at 8:30), each with its prompt, on/off switch, Run now, and when it last ran or will next](docs/schedules.png)

More in [docs/details.md](docs/details.md#schedules).

## Settings

The **⚙** gear in the header ([where](#the-floor-and-cards)). Everything here is kept in Herdr's shared documents, so an update never resets it.

![Settings: Answers, Hiring (Helper limit, New cards allow, Default Hire, Default Talk, End extra helpers), Agents (Office MCP for new hires, Kiro set up), Folders (Default start folder and Artifacts folder), and Updates (Check for updates)](docs/settings.png)

| Group | Setting | Default | What it does |
| --- | --- | --- | --- |
| Answers | Answer for me | off | the card's buttons type answers into agents |
| Hiring | Helper limit | 100 | the most helpers any card may allow |
| Hiring | New cards allow | 3 | the helpers a new card starts with |
| Hiring | Default Hire | helpers | Hire on a new card |
| Hiring | Default Talk | family | Talk on a new card |
| Hiring | End extra helpers | off | ends helpers started against the rules, instead of only flagging them |
| Agents | Office MCP for new hires | on | a Claude Code or Pi hire starts with the office tools |
| Folders | Default start folder | not set | where hires start in a space with no start folder of its own |
| Folders | Artifacts folder | not set | where new artifacts are stored, for spaces with no folder of their own (new artifacts only) |
| Updates | Check for updates | on | asks GitHub once a day for the latest release |

Each setting's shared document, and what changing it does to cards already set, is in [docs/details.md](docs/details.md#settings).

## Office tools for agents

Agents can use typed tools instead of a shell. An MCP server that the launcher starts with `office-say mcp` offers:

- `thread_list`, `thread_show`, `thread_new`, `thread_say`, `thread_rename` and `thread_owner`: Threads, checked before anything is posted.
- `artifact_put`, `artifact_list`, `artifact_get`, `artifact_share`, `artifact_attach` and `artifact_delete`: share a draft, patch, picture, file, link or page with the office (see [Artifacts](#artifacts)); `artifact_attach` posts it into a thread as a chip. `office-say artifact put|list|show|share|attach|rm` does the same from a shell.
- `office_me`: the agent's own Hire, helper limit, budget left and Talk, as its card shows them.
- `helper_hire`, `helper_list` and `helper_done`: start, list and end its own helpers under the same rules as the card. A coordinator's helpers all report in one team thread (`office_me` shows it) unless it passes `thread` to split the work; with `team: true`, a helper coordinates its part in a team thread of its own and posts one summary in its coordinator's.

![A team thread: the lead's note, then a helper's result (Fixed 12 warnings, 0 remaining) marked done, with the lead shown working below](docs/office-tools.png)

The server runs on the agent's own machine, and nothing is written into your projects.

- **Claude Code**: with **Office MCP for new hires** on (the default), a Claude hire from **+ Hire** starts with the server and its tools allowed.
- **Pi**: the same switch starts a Pi hire with `-e mods/office/pi-office.js`, which registers the server for that session. Nothing is written to `mcp.json`. A Pi you start yourself needs one `pi mcp add` (see the docs).
- **Kiro**, once for every session: the Hire screen offers **Set up**, which shows and runs `kiro-cli mcp add --scope global --name herdr-office ...` for you; Settings then says "Kiro set up", with **Remove**.

**Other machines.** A space on another machine gets the same tools, against that machine's own Threads. The office copies them there (`~/.local/share/herdr-office/`) once that machine has Node.js 16 or newer. Until then it says so in that machine's room, on its desk cards and on the Hire screen. The Threads view lists every machine's threads with a machine badge. A thread between an agent here and one there is kept there, and its messages reach agents here while the office is open. Kiro there gets the same **Set up**, run on that machine. A thread across two other machines is not supported yet.

Claude hires also come back after a Herdr restart, in the same conversation (Claude Code started by hand needs a small shell function). Setup by hand, the first-call approval and the shell function are in [docs/details.md](docs/details.md#office-tools-for-agents).

## Themes

Pick a look from the **◐** menu in the header, or **Match Herdr** to follow the app. Until you pick one, the office uses Light when Herdr's appearance is light and Dark when it is dark. The layout itself follows that appearance too (Paper in light, Ink in dark), so Settings, the terminals and the floor stay in the same mode. Make your own with a `theme.json` and a few SVGs ([guide](mods/office/themes/README.md)). Herdr draws the space between panels and its own Files and Changes views in its own colours, so a Light look on a Mac in Dark mode also needs Herdr's Appearance set to Light (**Settings › Look › Appearance**), or pick **Match Herdr**.

| | | |
| --- | --- | --- |
| ![Dark](docs/themes/dark.png) **Dark** | ![Light](docs/themes/light.png) **Light** | ![Night office](docs/themes/night.png) **Night office** |
| ![Retro terminal](docs/themes/retro.png) **Retro terminal** | ![Cyberpunk](docs/themes/cyberpunk.png) **Cyberpunk** | ![Starship](docs/themes/starship.png) **Starship** |
| ![Holiday](docs/themes/holiday.png) **Holiday** | | |

A theme can change colours, backgrounds, desks, monitors, people, furniture, room names and how the desks are laid out. Starship, Cyberpunk and Retro terminal also give the whole office a frame: Threads, the lounge, the rooms, the cards and every button.

| | | |
| --- | --- | --- |
| ![Starship with Threads open](docs/themes/starship-threads.png) **Starship** | ![Cyberpunk with Threads open](docs/themes/cyberpunk-threads.png) **Cyberpunk** | ![Retro terminal with Threads open](docs/themes/retro-threads.png) **Retro terminal** |

![The Graph view in the Cyberpunk theme: the same capsules and comb of lines in neon boxes](docs/agent-graph/graph-cyberpunk.png)

## Update

When a newer release is out, the gear gets a small dot, and **Settings → Updates** shows "vX.Y.Z available · What's new" with **Update**. It runs these two commands in the checkout the install links point to, and only when that checkout is a clean `main` tracking `origin/main` that can fast-forward; otherwise it says why and what to run by hand:

```sh
cd herdr-office-layout
git pull --ff-only
scripts/install.sh --reload
```

`--reload` loads the new code in the open window by switching to another layout and back; your terminals keep running.

![The Update dialog: 2 new commits on origin/main, the git pull and install.sh --reload commands it runs, and Cancel/Update](docs/update-dialog.png)

Your settings, themes (`~/.config/herdr-app/office-themes/`) and the mod's local storage (`data/office/`) are outside the checkout, so an update does not touch them. The version is in `mods/office/mod.json`, and [CHANGELOG.md](CHANGELOG.md) lists what changed. Want a layout of your own? `herdr-app do layout.clone '{"name":"office","as":"my-office"}'` makes a copy that is never updated but still uses the office mod.

## Privacy

- Git runs read-only (`git status --porcelain`), and the floor shows counts, never paths.
- What a desk is running comes from `ps`: a program name and at most one short sub-command. Arguments never reach the screen.
- The context gauge keeps a percent and a model name from a fixed list.
- A blocked agent's question and its last few lines show in its bubble and card. Nothing else off a screen is drawn or stored.
- The office asks GitHub once a day for the latest release (no token, nothing about you or your agents is sent); turn it off in Settings → Updates.

## Develop

```sh
node scripts/test.mjs             # everything below, then the scripts/tests/ suite
node scripts/test.mjs --coverage  # with a per-module coverage table, as CI runs it
```

[docs/testing.md](docs/testing.md) has the conventions and how to add a test. The checks on their own:

```sh
find mods -name themes -prune -o \( -name '*.js' -o -name '*.mjs' \) -print | while read -r f; do node --check "$f"; done
node --experimental-default-type=module scripts/check-logic.js
node --experimental-default-type=module scripts/check-process.js
node --experimental-default-type=module scripts/check-steering.js
node --test scripts/check-ask.js
node --test scripts/check-mcp.js
sh scripts/check-install.sh
herdr-app check mods/office
```

`node scripts/test.mjs --coverage` runs on every push. `herdr-app check` needs the app, so it stays a local step. `layouts/office-demo.json` draws a made-up floor that reads no screen and sends nothing, safe to screenshot. More on the checks, the simulations and the demo floor in [docs/details.md](docs/details.md#testing).

The office logic is ported from [herdr-office](https://github.com/michaellandi/herdr-office) (MIT, like this layout). `mods/office-peek` is a clone of Herdr's own `peek` mod. Built against the layout guide in [herdr-app](https://github.com/herdrdev/herdr-app) and the [pasture example](https://github.com/herdrdev/herdr-layout-examples/tree/main/pasture).
