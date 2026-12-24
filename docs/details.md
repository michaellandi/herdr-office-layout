# Herdr Office: the details

The short version is in the [README](https://github.com/michaellandi/herdr-office-layout#readme). This is the full reference, in the README's order: install, the floor and cards, Threads, hiring and helper trees, the agent graph, Schedules, Settings, the office tools for agents, themes, updates and testing.

## Install

`scripts/install.sh [--reload] [checkout-dir]` links the checkout into the Herdr app home (`$HERDR_APP_HOME`, else `~/.config/herdr-app`): `layouts/office.json`, `layouts/office.svg`, `mods/office` and `mods/office-peek`, one link each. It refuses a folder that is not this repo, and a home that does not exist yet (open the app once).

- **Never overwrites.** A real file or folder in the way is moved to `<home>/data/office-backups/<date>/mods/<name>` (or `.../layouts/<file>`) first; a second backup on the same day goes to `<date>-2`, then `-3`. Backups never go inside `mods/`, because Herdr loads every folder there as a mod, and one an older version of the script left there is moved out.
- **Your own layout edits.** If the `office.json` it moves aside differs from every released one, a boxed notice says so: redo your edits in the new layout, or clone the layout to keep your own (`herdr-app do layout.clone '{"name":"office","as":"my-office"}'`; a clone is never updated, but it still uses the office mod).
- **`--reload`** also loads new code in the open window: if the office layout is showing, it switches to another layout and back (your terminals keep running). Herdr sees changes to a linked layout file at once, but not to a linked mod folder, so without it the new version shows the next time you switch layouts or restart Herdr.
- **`--uninstall`** removes the links and puts the newest backup back. Herdr's own layouts and mods are untouched.
- [herdr-pkg](https://github.com/manastalukdar/herdr-pkg) installs the repo as copies that it merges on update. Use it or `scripts/install.sh` for one install, not both.

What an update leaves alone: the switches in Settings and the start folders are in Herdr's shared documents; your themes are in `<home>/office-themes/`; looks, desk order, the lounge, room widths, the punch clock and the card's permission records are in the mod's local storage in `<home>/data/office/`; window sizes and which columns are shown are kept by Herdr in `layouts/.state/`.

## The floor and cards

### Desks, the lounge and rooms

Each agent has a home desk in a room for its space; plain terminals get one too. The monitor shows what the desk is running (from `ps`: a program name and at most one short sub-command), `APPROVE?` while it needs you, and a screensaver while idle. Drag a desk onto another seat to reorder.

- **Lounge.** Idle and finished agents sit on the couch, nap, read, get coffee and trade lines. Drag its right edge to resize it: the couch spreads everyone over its width, so a wider lounge gives long names more room. Names there are smaller and cut to fit their seat; hover one for the full name.
- **Rooms.** With two or more spaces, drag the edge between two neighbouring rooms to trade width between them. A room never gets narrower than one desk and its name pill. Double-click an edge to put that row back to an even split. Sizes are remembered per space.
- **Needs you.** A blocked agent stands at the front with a raised hand and a bubble with its question.
- **Names.** The pill under a person shows their name, and `?` when their labels give them more than their card set (see [Hiring and helper trees](#hiring-and-helper-trees)). There is no mark for Hire or Talk: with the defaults nearly every agent has both, and the card shows them.

### Cards

Click a person or a desk to focus their terminal; double-click to open their card (it opens by itself for someone who needs you, and follows your clicks while it is open). Click empty floor, or anywhere outside the card, to close it. The card shows the person's name (with **Rename**: Herdr's own prompt, filled in with the current name, stored as the pane's name, so the floor, the card, the pane header and every other client and layout use it; an empty name gives the cast name back, and the cast name still matches in the filter), status and for how long, time on shift, labels (the tab is not shown on the card or the desks for now; renaming an agent that is alone in a tab nobody named also names the tab, and a tab with its own name keeps it), branch, uncommitted counts, context percent and model when the status line has one.

**Labels** group agents across tabs and spaces, several per agent (up to 8, 24 characters each). On the card, **+ label** opens a box: Enter adds, commas add several (`auth, ui`), Esc cancels; a label's × removes it. They are saved on the agent's terminal as `office.labels` (comma-separated), so they last and the agent can read them with `hc get $HC_TERMINAL_ID`. Labels also show under each desk's name, on up to three lines; when they don't all fit, a `+N` chip opens the card, where all of them are. Click a label, on the card or a desk, to show only agents with it; click more to narrow to agents with all of them, and click a lit one to drop it. A label is one word of letters, numbers, `-` and `_` (`code-review`, `bug_42`), so the card, the desks and the filter show it the same way. A label with a space or any other character, or one past the eighth, is not added: the box keeps what you typed and says why, right under it, and its hint turns red while something typed breaks the rule (in the Hire dialog such labels are left out). Labels saved some other way are read leniently: spaces show as dashes and other characters are dropped. In the filter a label is a `#word` (`#code-review`), and plain words match labels too.

For a blocked agent it adds what they are stuck on, the tool call it is about (for example `Shell npm test -- --run login.spec.ts`), and buttons:

| Key | Button | Does |
| --- | --- | --- |
| Y | Y | approve |
| N | N | deny |
| S | S words | answer in words (a text field, then **Send words**) |
| Shift-A | A always | "yes, and don't ask again", only when the menu offers it; press twice to confirm |
| Esc | × | close the card |

Clicking someone who needs you switches the pane below to their terminal, like any other agent, and keeps the keyboard on the card, so a bare Y or N answers them. The line under the buttons says exactly which keys each one sends.

A card lists its agent's helpers (name, command, status, how long). Click one there, or the helper itself on the floor, and its live terminal comes up at once in a window over the office, with its card along the top: name, status and for how long, its parent, its branch and what it runs (or what it asks, when it needs you), and **Promote to desk** (gives it its own tab, and so its own desk), **End** (stops and removes it, after a confirm), **Allow this one** for a helper started against the rules, and **×**. Click in the terminal to type into it. The window sits over the layout, so closing it leaves the layout as it was; drag it by the card. It takes the look's frame, and one helper window is open at a time (another click replaces it in place).

In front of a desk stand up to three helpers, the most active first: one that needs you, then busy ones (working, or running a command), then done, then the rest. Within each group they keep the order they started in, so a helper only moves when its status changes, and the ones left out (the **+N**) are the least active.

### Answering for you

**Off by default.** While **Answer for me** in Settings (the gear in the header) is off, the answer buttons and keys only focus the agent. The choice is kept in the Herdr shared document `office.send`, so a layout update never resets it. The first time the office runs after an update, the switch starts from what the last version had (`office.allowSend`), else from a `"send"` prop on the floor block if your own layout has one; the stock layout has none, so that its storage file keeps its name from one update to the next.

The keys are read off the agent's screen the way herdr-office reads them (`mods/office/ask.js`, ported from its `src/summary.mjs`, with its tests):

| Prompt shape | Y sends | N sends |
| --- | --- | --- |
| `(y/n)` / `[y/n]` | `y` | `n` |
| numbered menu, 1 is a yes | `1` | `esc` |
| cursor menu (`❯ Yes` / `No`) | downs or ups to the yes row, then `enter` | the same walk to the no row |
| anything else | `enter` | `esc` |

A cursor-menu walk is recomputed off a fresh read right before sending, and nothing is sent if the rows changed. Keys go out through `hc keys`; a written answer through `hc send`. Standup, when sending is on, types the same line into up to 12 idle terminals.

### Header and rail

- The header reads, from the left: the space button, named after the shown space (there is no desk list: desks are on the floor, the filter finds terminals, and the graph jumps across spaces); at the right, the **Graph** / **Office** button (see [Agent graph](#agent-graph)), the **◐** look menu (the looks only; an icon, with the current look in its tooltip), **⏰** for [Schedules](#schedules) and, last, the gear for [Settings](#settings) (Answers, Hiring, Agents, Folders and Updates). The space button opens a list of spaces with their shortcuts (a long name ends in … there and on the button, with the whole name on hover; past 8 rows the list gets 80% of the window's height and scrolls, with **+ New space** kept in view): click one to switch, the gear for its settings (its name, empty going back to its folder name, and its start folder for new hires), **archive** to put it away (its tabs are settled and the office stops drawing it, but its terminals keep running; it comes back by itself if an agent there needs you), and **+ New space** to start one with a name and, optionally, a start folder. Archived spaces are listed under **Archived** with the days left: **restore** brings one back as it was, **delete** closes it now (Herdr asks first). After 30 days an archived space is closed for good, ending its terminals; the notice comes once it is really gone, and a close that fails is tried again a minute later. An agent waiting on you wins over expiry: the space comes back instead of closing. If one of its tabs has been shown again (say from another layout) it is no longer treated as archived and is never closed. A new space's first terminal starts in the header block's `spaceFolder` prop when it is set (`"props": { "role": "header", "spaceFolder": "/Users/you/workspace" }`, this computer only), else in the focused terminal's folder; a layout of your own that sets it keeps working as before. That is separate from a space's start folder (its gear, or the New space form), which is where later hires in it start (see [Start folders](#start-folders-where-new-hires-start)).
- The rail has the filter (name, program, tab, space, status, branch, directory name or label; `#label` for an exact label), the **Team ▾** menu (**+ Hire** and **Standup**; a dropdown under the button, or above it when the window is too short), the current notice, **Files** and **Changes** (icons, named in their tooltips, lit while their panel shows), and two arrows (▲ ▼) at the far right. Type a status (needs you, working, idle, done) in the filter to show only those people.
- **Files** and **Changes** open Herdr's own panels in a column at the right of the window, from under the header to the bottom; press the lit one again to close it. They follow the focused terminal's folder, as in Herdr's main layout. On macOS Herdr needs Full Disk Access to read protected folders such as Desktop, Documents and Downloads; without it the panels show "No files" and "Not a git repository" there. When that happens the Files and Changes buttons give way to a warning, **Herdr can't read** and the folder's name, and an open panel is put away. A click on the warning opens a dialog with the steps (turn on Herdr in System Settings, Privacy & Security, Full Disk Access, then restart Herdr) and a button for each. The buttons come back within half a minute of Herdr getting access. A copy of the layout from before this column has no buttons; copy `layouts/office.json` again to get them.
- **+ Hire** (in the rail's **Team ▾** menu) starts a new tab. Its optional fields come first, in this order: the agent's name (where the cursor starts), its labels (`auth, ui`) and the tab's name. Then **Open with** is one row of choices: a plain **Terminal** (so you pick the directory) and each installed agent. Agents not installed are listed under it (six, then **+ N more** for all of them); click one to see the command Hire runs for it and **Open install page** (a web search for the few without a known page). Hire checks what is installed each time it opens, so a newly installed agent shows up the next time; the agent name and labels are set once the tab appears, as the card's Rename and **+ label** would. The agent list is cached, so the dialog opens at once.
- **Exit agent**, at the bottom of an agent's card, is the other end of Hire: it closes the agent's pane, which ends its program. It asks first, on the card, and says if the agent is working, has uncommitted changes (they stay on disk) or has helpers (they end with it, unless started with `--outlive-parent`). If it is the last pane in its space, the card says the space closes too and the button reads **Exit and close the space**: Herdr won't close a space from `pane.close` without confirming, so the office closes it with `space.close` after your second press. That press does only what the confirm showed. If other panes in the space have closed since, so the agent is now the last one, the press does not close the space: the card asks again, the button changes to **Exit and close the space**, and a line says to press again. The other way around (the confirm already said the space closes, and it no longer would) just closes the pane. A space whose tab list is missing or empty is not treated as its last pane, so Exit will not close it from here.
- The boundary between the floor and the panes below can be dragged. The two arrows at the right of the rail move it between three positions, one step at a time: the floor collapsed (all terminal), both, and the terminal collapsed (all floor and Threads). ▲ (tooltip **More terminal**) moves up a step and ▼ (**More office**) moves down; at an end the arrow that cannot go further is greyed out. Collapsing the floor pins its band to the rail (34px, the rail's own height; a drag stops at 24px, so this is as far up as the split can go while the bar stays). Collapsing the terminal pins the terminal strip to 24px. The header and the rail stay, because they sit outside the terminal. Going back to the middle puts back the split that was remembered when you left it, kept in the rail's local storage (`office.floor.v1`); a collapsed size is never remembered as the open one. Herdr stores the collapsed height with the layout's other divider positions, so a restart comes back collapsed. Dragging the divider still works, and a drag stores weights on both sides, which count as the middle position.

### Collapse shortcut

The button is also the command `office.floor` (command palette: **Collapse or expand the office floor**). To put it on a key, add a `layout:office` binding in `~/.config/herdr-app/keys.json`. A layout section wins over `global` only while that layout is showing, so this does not take the sidebar shortcut away from Herdr's other layouts (the office has no sidebar, and that shortcut does nothing here):

```json
"layout:office": { "ctrl-shift-b": "office.floor" }
```

On macOS use `"cmd-b"` instead of `"ctrl-shift-b"` (those are the sidebar keys: Ctrl+Shift+B on Linux and Windows, Cmd+B on macOS). Add the same entry under `"layout:office-demo"` if you want it on the demo floor. As with the folder keys above, editing `keys.json` makes the file yours.

### Spaces

**+ New space** opens the office's own form: a name, an optional start folder for new hires (see [Start folders](#start-folders-where-new-hires-start)), and with more than one machine (`hc machine ls`) a choice of machine (this computer first, then each machine by the name Herdr gives it; one that is offline or still connecting is shown but cannot be picked). It starts on the machine of the shown space, else this computer. `space.new` gets that `machine` (empty for this computer), and the header's `spaceFolder` only goes with a space on this computer: a remote space starts in its machine's home. A space's gear in the same menu opens its settings (name and start folder) in the same kind of form, instead of Herdr's rename prompt.

### Start folders: where new hires start

A hire from **+ Hire** (a Terminal or an agent) opens a new tab in its space's folder: where the space's first terminal started. If that is not where you work, you end up changing directory after every hire. A start folder sets it once:

- **A space's own.** The gear beside a space in the header's space menu opens its settings: its **Name** (it opens with the name Herdr shows now, also one taken from the folder; empty names it after its folder again, and a name saved unchanged is left as it was) and its **Start folder for new hires**. **+ New space** has the same optional field.
- **The default.** **Default start folder** in [Settings](#settings), under Folders, is used for hires in any space on this computer that has no start folder of its own.
- Hires take the space's own start folder, else the default (spaces on this computer only), else the space's folder, as before.
- Type a full path, or one starting with `~` for your home folder. **Save** (or Enter in either box) checks it first: `~` is expanded, and a path that does not exist, is not a folder, or is relative is shown in red under the box and nothing is saved. A folder under Desktop, Documents or Downloads that cannot be found may be macOS keeping the Herdr app out of it (the app checks the folder itself), so the message then says how to let it in, as the Files and Changes warning does. **Browse…** opens the system's folder picker and puts the folder it gives in the box (a folder in your home is shown with `~`); cancelling the picker changes nothing. It browses this computer, so a box for a space on another machine has no Browse…, and when the picker cannot open (no picker on this computer, say Linux without a desktop portal) the form says so and drops the button. **Clear** empties the box, and Save then removes the start folder.

The Hire dialog's line under its title shows the name of the folder the new tab will start in, and its tooltip says where that came from. Start folders are kept in the shared document `office.startPaths`, so they survive restarts and updates. Archived spaces keep theirs; the entry of a space that is closed is dropped (one on a machine that is offline is kept until the machine is back).

Spaces on another machine: a space's own start folder is a folder on that machine, checked there, and `~` is that machine's home. The default is a folder on this computer, so it is not used for a remote space, which starts as before (its machine's folder, else its home).

### Optional: start new spaces and tabs in one folder

By default a new space or tab starts in the folder of the terminal you have selected, else your home folder. To always start somewhere else, bind the new-space and new-tab keys with a `folder` in `~/.config/herdr-app/keys.json` (replace the existing `cmd-n` / `cmd-t` entries under `"global"`; on Linux and Windows use the keys you have there). The app applies it at once:

```json
"cmd-n": { "command": "space.new", "args": { "folder": "/Users/you/workspace" } },
"cmd-t": { "command": "tab.new", "args": { "folder": "/Users/you/workspace" } }
```

Use an absolute path that exists: `folder` does not expand `~`, and a missing folder makes the key fail with an error instead of opening the tab.

Once you edit `keys.json` it is yours: Herdr stops updating it, so new default shortcuts from later releases have to be added by hand. Keep a copy of the file before editing. The menu bar shows only plain string bindings, so these keys no longer appear next to New Space and New Tab there, but they still work. The tab bar's **+** and **+ Hire** keep their own folders.

The desktop app does not read the terminal app's `~/.config/herdr/config.toml`. If you use both, set the same folder there for `herdr`:

```toml
[terminal]
new_cwd = "~/workspace"
```

`herdr config check` validates it; `herdr server reload-config` applies it to a running session.

### About office-peek

`mods/office-peek` is a clone of Herdr's `peek` mod (made with `mod.clone`) whose button reads "Promote to desk" instead of "keep". The office used it to peek at a helper; a helper's own window (see Cards) has taken its place, so nothing in the office opens it now.

## Threads

A thread is one shared document in Herdr Core, `office.thread.<id>`, with a topic, an owner, its members and an ordered list of messages. Each message has a sender, a time, the text and a kind: `ask`, `question`, `answer`, `status`, `note`, or `result`, which closes the thread as done, failed or blocked (a later message opens it again). `office.threads` lists the ids, since the core cannot list documents, with each thread's document version as `office-say` last wrote it (`v`). Every four seconds the floor reads that index and only the threads that are new or have a newer version, and shares a short summary of each with the views (the topic, state, members, the count and the last message, never the messages; at most 256 KB). The thread that is shown is read by the Threads view itself, when it is opened and again when its version changes. If a read fails, the log says why once and the Threads title shows "Threads couldn't refresh" until one works. A core document holds at most 1 MiB, so a thread that long can take no more messages. `office-say` also stores the sender's display name on each message (`name`, plus `helper: true` for a helper) and in the thread's `names` map for members, so a helper that is gone (`hc rm`) keeps its name: the view looks the terminal up live first, then uses the stored name, then a name on a message they sent. A member that is not a terminal address (`t7`, `t3b`, `studio/t2`) was given by name (`office-say new --to docs`, the demo's `lead`) and is shown as it is; a gone terminal with no known name reads "someone" rather than the address. A name learned from a live terminal or from a message is written onto the thread, so it is still there after the terminal is removed. Older messages without a name show the address on the message itself. The participant line under a thread title (and on its list row) groups helpers under one `helpers:` prefix and ends in `+N` when there are many members; hover for the full list. On the demo floor only the made-up `demo-` threads show.

### office-say

`mods/office/office-say.mjs` is the command agents and the dialog use, run through the launcher beside it, `mods/office/office-say`, which finds `node` on PATH or in nvm, Homebrew, `/usr/local/bin`, `~/.local/bin` or Volta, and finds `hc` on PATH or in `~/.local/bin`, `~/.local/share/herdr-core`, Homebrew or `/usr/local/bin`. It is not on anyone's PATH, so every delivered message ends with the launcher's full path and how to reply.

- `new "<topic>" --to <terminal> [--to ...]` starts a thread and prints its id. The creator owns it.
- `say <id> <kind> "<text>"` adds a message. `--state done|failed|blocked` goes with a result, `--link <url>` attaches links, `--all` sends to every member, `--quiet` saves without delivering, and `-` as the text reads it from stdin, for long messages with line breaks. Text over 4,000 characters (`MAX_TEXT` in threads.js) is an error and nothing is sent; with `--split` it goes as numbered parts, each ending `(1/3)` and so on, cut at a blank line, else a line break, else a space. The parts before the last of a `result` are posted as `status`, and the state and links go with the last part, so the thread closes once. The dialog's reply box and the first message of a new thread always split. Delivery runs in the background and the command prints "delivering to t39, t3b"; `--wait` waits for each `hc send` and prints how it went.
- `show [<id>]` prints the list, or one thread.
- `rename <id> "<topic>"` gives a thread a new topic (1 to 80 characters) and posts a note saying so.
- `owner <id> <terminal>` makes another terminal the owner, adding it as a member if needed.
- `rm <id>` deletes a thread. A later message brings it back, named after its id and owned by the sender's parent.
- `demo` and `demo-clear` add and remove three made-up threads.
- `mcp` runs the Threads MCP server on stdin and stdout (see [Office tools for agents](#office-tools-for-agents)).
- `check` tests, from the agent's own shell, that it can use Threads, and marks its card (see [Agents on different CLIs](#agents-on-different-clis)).
- `help` prints the steering agents get. `skill` prints it as a SKILL.md, and `install-skill` / `uninstall-skill` [`--for claude,codex,...`] [`--dry-run`] put it in, or take it out of, each agent CLI's skills folder.

The sender is `$HC_TERMINAL_ID` in a Herdr terminal; `--from` overrides it. Without either it is `you` only at an interactive prompt; from a script or an agent's shell tool it refuses (the dialog always passes `--from you`). Every write goes through the core's version check and retries on a conflict, so two writers at once both land.

### Who receives what

There is no implicit broadcast. A message goes to the thread's owner (unless the owner sent it) and to the members it `@mentions`; a live terminal that is mentioned joins the thread. `@all` in the text, or `--all`, reaches every member. A message from you (the dialog) also reaches every member that is not a helper, so you talk to the coordinators and each one passes work to its own helpers. A rename note reaches every member. The sender never gets their own message, and you are never typed to: you read threads in the view. A mention outside the sender's **Talk** permission still goes through, flagged on the message.

### The Threads view

`layouts/office.json` has a column `threads-dock` as the first child of the `office-main` row (hidden at the start, 400 px, 300 to 800), holding the `threads` block (`{"mod": "office", "props": {"role": "threads", "docked": true}}`). The rail's **Threads** button shows or hides it and is lit while it shows; the divider beside it drags. It is independent of the Files and Changes column on the right, so all three can be open. Without the column the button opens the floating window instead.

- **Docked.** The column is narrow, so it shows one thing at a time: the list, then a thread full width with a ← back arrow. Everything in it acts on the thread it shows. Its × closes the column, as the rail's **Threads** button does.
- **Floating window.** The pop-out button hides the column and opens a Herdr window (key `office-threads`) with the list beside the chosen thread. Drag it by any part that is not a control; it remembers where it was dropped. Any edge or corner resizes it (560 × 360 up to 1800 × 1200; the ◢ grip marks the bottom-right one), since Herdr windows have no resize option of their own: drag, and on release it reopens at the new size. Dragging a left or top edge moves the window's top-left with it, so the opposite side stays where it was; the outline shows where it will land. Its dock button puts the column back.
- **Reading.** A thread opens at its newest message and follows new ones unless you have scrolled up. Only the newest 30 messages are drawn, with **Show older** at the top, and a message over 24 lines folds with **Show all**. Line breaks, blank lines, `- ` bullets and `1.` or `(1)` numbered items are kept. http and https links are underlined on hover, show the full URL as a tooltip, and open in the browser; nothing else is ever opened, and trailing punctuation stays out of the link.
- **Jump to newest.** While you are scrolled up, a small round button with a down arrow floats over the bottom of the list, in the theme's accent, and fades in. If messages came in meanwhile it says how many ("↓ 3 new"). A press scrolls to the end and clears the count; the button goes once you are at the end.
- **Working.** Under the last message, a row says who is working on it: the members the latest message went to whose terminal has been working since it arrived ("Bo and mentions are working…"), with a dot in each one's colour and three pulsing dots. Someone drops off once they post in the thread or stop working. It says working, not typing, since it does not promise a reply.
- **Replying.** The box at the bottom grows to five lines. Enter or the send button posts as you (`answer` when the thread is waiting, else `note`), Shift+Enter adds a line. The message shows at once and `office-say` runs behind it; if it fails, the message stays marked NOT SENT and its text goes back into the box. With `send` off the box says the message was saved, not delivered.
- **Mentions.** `@` opens a list of who you can mention: the thread's members first, then every other live terminal, each with its tab (or, for a helper, its parent). More letters filter it, up and down move, Enter, Tab or a click inserts `@name `, Esc closes it.
- **Rename.** Double-click the title, or press the pencil, then Enter (or click away) to save and Esc to cancel.
- **Delete.** The trash can asks twice; armed, its tooltip names the thread it will delete.
- **New thread.** **+** opens a form: a topic, a "with" field that takes @names from the same list, and an optional first message. **Start** runs `office-say new` and then posts the first message as an `ask`. With nobody picked, only you see the thread until you mention someone.

The view runs the same `office-say` launcher agents use.

### Agents on different CLIs

How an agent learns about Threads, and whether it can act on it, depends on its CLI. The office does not edit any CLI's settings or instruction files on its own. Here is what each one needs. It comes from each CLI's public docs and from [Are we OSC 7501 yet?](https://areweosc7501yet.com/) as of December 2026, and is not tested on every CLI.

- **Told how.** All three ways use the same lines (`mods/office/steering.js`):
  - **Hire brief.** Typed in once the hired agent reports **idle**. Herdr only counts a terminal as an agent when its program reports status (OSC 7501), so a CLI that reports none never gets the brief.
  - **First message.** `office-say` adds the steering to the first thread message it delivers to a terminal that has neither `office.briefed` nor a passing check, then labels it `office.briefed`. This reaches helpers started with `hc run`, agents started outside **+ Hire**, and CLIs without status, as soon as anyone writes to them.
  - **Skill.** `office-say install-skill` writes `<skills folder>/herdr-office-threads/SKILL.md` for each CLI set up in your home folder. It only writes when you run it. It only touches that folder, and it skips a `SKILL.md` that is not its own. `office-say skill` prints it.
- **Can act on it.** The agent runs `office-say` with its own shell tool, so its approval rules and sandbox apply. `office-say check` tests exactly that: it needs `node` (the launcher finds it), `$HC_TERMINAL_ID`, `hc` (the launcher finds it on PATH or in the usual Herdr install places), the core's socket, and a label write. It puts the result on the agent's terminal as `office.threads` (`ok:<ms>` or `fail:<ms>:<reason>`), and the card's **threads** line shows it. A check that cannot even run `hc` cannot write the label, so the card keeps saying **not checked**.
- **Sender.** Without `$HC_TERMINAL_ID` or `--from`, `office-say` only posts as **you** when a person runs it at a prompt. From an agent's shell tool it refuses and says why, so a sandbox that drops the variable can't make an agent post under your name.

| CLI | Reports status (gets the hire brief) | Skills folder | Running office-say |
| --- | --- | --- | --- |
| Claude Code | yes | `~/.claude/skills` | Asks before a new command unless allowed (`Bash(<path>/office-say:*)` in `permissions.allow`). Its optional sandbox needs the core's socket allowed. |
| Codex CLI | yes (Herdr starts it with `--no-daemon`) | `~/.agents/skills` | The default `workspace-write` sandbox has no network and may refuse the core's socket. Codex then asks to run it outside the sandbox. |
| Kiro CLI | yes (since 2.32) | `~/.kiro/skills` | Asks before shell commands unless trusted (`/tools trust`). |
| Gemini CLI | no, so no hire brief or card status | `~/.gemini/skills` | Asks unless allowed. Its Docker or Podman sandbox has no `hc` and no app folder, so Threads can't work there. |
| opencode | only opencode 2 | `~/.config/opencode/skills` | Runs commands unless its permissions say ask. |
| Cursor CLI (`agent`) | no | `~/.cursor/skills` | Asks unless the command is allowed in its CLI config. |
| Amp | yes | `~/.config/agents/skills` | Runs most commands. Some need approval. |
| goose | yes | `~/.agents/skills` | Runs commands in its default autonomous mode. |
| Copilot CLI | not listed | `~/.copilot/skills` | Asks before shell commands. |
| pi, Grok Build, Crush, Qoder | yes | the shared `~/.agents/skills` where they read it, otherwise their own | Varies |
| Aider | no | none (only `--read` files) | It doesn't run commands on its own, only suggests them. It can receive thread messages but can't post. |

Things that still need care:

- Remote machines: an agent on `studio/t7` can't run this computer's `office-say`. It uses the office-say on its own machine, and its Threads stay there.
- Duplicate skills: opencode, Cursor and Amp also read `~/.claude/skills`. A CLI may then list the skill twice. `--for` limits where it goes.

## Hiring and helper trees

**+ Hire** is described under [Header and rail](#header-and-rail), and the budget line and helper windows under [Cards](#cards).

Nothing needs configuring for helpers: the office reads Herdr's own `terminals()` and each one's `parent`. Herdr's agent skill (`hc --skill`) already tells agents to start helpers with `hc run --bg --name <name>`. If your agents open new tabs for side work instead, a line in your agent instructions such as "start helpers with `hc run --bg --name <short-name>`, never a new tab" keeps them at the right desk and labelled.

### Permissions: hiring and talking

An agent's card has a **permissions** section. **Hire** (off, or helpers up to a number) says whether it may start helper agents; **Talk** (off, family, space, anyone) says whom it may message with `hc send`; family is the whole helper tree, from the desk down to the deepest helper (see below). A new card starts with Hire on and Talk family: **Default Hire** (`helpers` unless you change it in Settings, under Hiring; the shared document `office.hireDefault`, `off` or `helpers`) and **Default Talk** (`family` unless you change it; the shared document `office.talkDefault`, `off`, `family`, `space` or `all`). Cards already set keep their own switches when a default changes; a new or unset card picks up the values in force. A new card allows up to **New cards allow** helpers (3 unless you change it in Settings, under Hiring; the shared document `office.hireStart`, 1 up to the limit; cards already set keep their number when it changes), at most the **Helper limit** in Settings (100 unless you change it; the shared document `office.hireLimit`). The count has **−** and **+**, and a click on the number lets you type it: Enter, or leaving the box, sets it, from 1 up to the limit, and anything that is not a number leaves it as it was. Lowering the limit is a narrowing like any other: each card keeps its own number, the number in force is cut to the limit while it is set, and the tree budget flags the extras (the newest first). None are ended, even with **End extra helpers** on, until your next change on a card, as after the upgrade to tree rules. Changing another switch on such a card keeps its own number, so raising the limit again gives it back. They are saved as labels on the agent's terminal (`office.hire`, `office.hire_max`, `office.talk`), which the agent can read with `hc get $HC_TERMINAL_ID`. A card left at the default may have no `office.hire` or `office.talk` label yet; a missing label means the Settings default in force. Hire and Talk show only here, on the card: the name on the floor carries no mark for them, since almost every agent has both. An agent whose labels give it more than the card set shows `?` after its name (below).

The switches belong to a tree, not to one terminal. A desk is an agent with its own tab and pane, and what you set on its card applies to every helper below it, at any depth, as it changes: switch hiring off on the desk and its helpers, their helpers and theirs lose it at once. A helper's own switches are not stored anywhere else; they come from the nearest ancestor that has them, and the helper's window shows "Inherited from" that desk. The window also lets you narrow them for that helper (no hiring, a lower limit, less talk) and offers only choices at or below what is inherited, so a helper can never be given more than the tree above it. A choice you narrow stays narrowed; the switches you left alone keep following the desk. A helper you promote to its own desk keeps what it had inherited as its own switches from then on, and the desk it came from no longer reaches it.

The limit is one budget for the whole tree. With hire set to up to 6 on a desk, that is six agents in total below it, counting helpers, their helpers and every level beneath, not six at each level; the desk's card says "4 of 6 helpers" (and how many are over, "7 of 6 helpers, 1 over"; with hiring off, "hiring off · 2 helpers"), and the Agent Graph tags each agent that is over. A helper whose own card narrowed its limit has the same kind of budget for what is below it. Agents past the limit are the newest ones: the budget is spent oldest first, by the time each terminal was created, and the rest are flagged, or ended with **End extra helpers** on. A helper you kept with **Allow this one** is not counted. Trees are followed down to 6 levels below the desk; an agent deeper than that is over the limit whatever the number says, which also stops a runaway chain.

**Talk** set to family means the whole tree: the desk, every helper and every level, so research helpers can report sideways to each other and to the desk. A helper you promote to its own desk starts a tree of its own, and its subtree is no longer family of the tree it came from, even though Herdr still records the old parent. To tell which tree a terminal is in, the office writes a label, `office.root`, on every terminal it tracks: the address of the desk at the top of its tree (the terminal itself for a desk, a promoted helper, or a helper whose parent has ended), and it rewrites it when you promote, when a parent ends and whenever the tree changes. On a remote machine the label holds the address as that machine's own core names it (a bare `t1`, not `studio/t1`), because `office-say` run there only sees local addresses; `office-say` puts the machine back when it compares, so the same `t1` on two machines are two desks. `office-say` reads that label when it checks a mention against **Talk**. Without the label (another Herdr client, or an older office) it falls back to following each terminal's `parent` up to the top, which cannot see a promotion, so a promoted helper's subtree then still counts as part of the old tree until the office labels it. Space and anyone are unchanged. Reporting to its own parent is always allowed, and a mention outside the sender's **Talk** setting still goes through, flagged on the message (`office-say show` prints the flag).

Upgrading from a version before inheritance changes nothing you set, and ends nothing by itself. Your cards' records and the labels on your agents are read exactly as before. Two things differ, and the office says so rather than acting on them. First, with **End extra helpers** on, extras are only flagged after the upgrade: the desk's card says "Extras are only flagged for now" and ending starts after the next change you make to a switch, on any card, so the first run can never end work because of a rule you had not yet seen. Second, a helper whose own card used to be wider than its desk (for example you kept it with **Allow this one** while its desk may not hire, and gave it hiring) is now held to its desk. Its old record stays on disk, but what it may do is the narrower of the two, and the agents below it that the old record allowed are flagged with "hiring is off above its parent". That is the safer reading of the new rule that a helper never has more than the tree above it, and the alternative, honouring an old wider record as a grant for its subtree forever, would leave a hidden exception that no card shows and nothing expires. To keep such a subtree working, allow hiring on the desk (the helpers below follow at once), or press **Allow this one** on the agents below it. A helper kept with **Allow this one** is never flagged or ended for the tree's budget.

In a narrow Herdr window (the least it allows is 480 px wide) the helper window takes nearly the whole width and lays itself out in more lines: the buttons get a row under the title, the switches take two lines, and a message such as "Not allowed: ..." gets two lines too.

The office also writes each helper's effective switches to its own labels, and rewrites them when the tree above changes, so an agent that reads `hc get $HC_TERMINAL_ID` sees what it may do now, not a stale default. A helper's labels are an output of the tree, not a switch of their own: one that says more than the helper inherits is not counted, one that says less is stale, and either is written back to the effective value. A helper is narrowed on its card, never by its labels. When the tree above a helper changes what it may do, the helper gets one short line saying so, under the same rule as a card change (only with **Answer for me** on, and never into an agent waiting on you).

Herdr has no permission system for `hc run` or `hc send`, so these switches cannot block anything by themselves, and the card says so. What the office does:

- **Tells the agent.** With `send` on, changing a switch types a one-line `<hc from="office">` notice into that agent saying what it may now do. The notice fits the agent: one with the office MCP server (`office.mcp`) is told to start helpers only with `helper_hire`, which gives each a thread to report in, and to message others with @mentions in `thread_say`; one without it is told `hc run` plus a thread it starts with `office-say new "TOPIC" --to HELPER`, and `office-say say`. Neither is told to have helpers report with `hc send`. For a standing rule, add to your agent instructions: "Before starting a helper with `hc run` or messaging another agent with `hc send`, read your `office.*` labels with `hc get $HC_TERMINAL_ID` and stay within them. A missing `office.hire` or `office.talk` label means the office default (Hire on, Talk family, unless Settings says otherwise)."
- **Watches hiring.** A helper that sits below an agent that may not hire, or over the tree's limit, gets a red ring and a "not allowed" tag; its card offers **Allow this one** or **End it**. With **End extra helpers** on in Settings (the shared document `office.enforce`, kept from the last version or, in a layout of your own, started from a floor prop `"enforce"`), such helpers are stopped and removed at once instead.
- **Watches the labels.** Any program can write labels with `hc label`, including an agent giving itself permission. So the office keeps its own record of what you set on each card (in its local storage), and a label that gives more than that is not counted: the switches show what you set, the card names the extra grant ("Its labels also say: hire up to 3") with **Keep it** or **Undo it**, and helpers started under it are flagged. The same goes for a helper labelling itself kept (`office.allowed`). Undo writes the labels back and, with `send` on, tells the agent. A label asking for *less* than the card is honoured. `enforce: "end"` never ends a helper only because of such a grant, since it may be yours from another Herdr client; it is flagged instead. The first time this version runs, the record starts from the labels as they are.
- **Cannot watch talking.** hc does not publish messages, so the office shows who may talk, not who did.

The plan behind this, including blocking through each agent CLI's own tool permissions and a possible Herdr-side gate, is in [plans/agent-hire-and-talk.md](https://github.com/michaellandi/herdr-office-layout/blob/main/docs/plans/agent-hire-and-talk.md).

### Hire brief

Hire starts agents with Hire on, Talk family, and **New cards allow** helpers on their card (3 unless you change it; at most the Helper limit, 100 unless you change it), unless **Default Hire** or **Default Talk** in Settings says otherwise. With `send` on, a newly hired agent also gets one message once it is idle: a short **Threads** section (office-say by its full path, new, say, show, rename, who gets messages) and a **Helpers** section (`hc run --bg --name`, the limit in `office.hire_max`, Hire and Talk as `office.hire` and `office.talk` with a missing label meaning the office default, giving each helper an exact scope, reporting back, `hc rm` when done). The brief is decided when it would be sent: a hire whose terminal has `office.mcp` (it connected to the office MCP server, whatever the CLI, such as Kiro with its global entry) is not typed it, only labelled `office.briefed`, since the server's instructions carry it. Since the server can connect a moment after the agent first goes idle, the brief waits 3 seconds after the first idle (`briefAction`, `MCP_GRACE_MS`). With **Office MCP for new hires** on, a Claude Code hire that starts with the server gets no typed brief queued at all (the server's instructions say the same), and every other hire's Threads lines end with one more, `MCP_STEERING`: use the `thread_` tools instead of office-say when you have them. It goes out once, never on a resume, and is dropped if the agent is not idle within 90 seconds; once typed, the terminal gets the `office.briefed` label. It says it comes from the office layout, not another agent, since Herdr's own guide tells agents to treat `<hc from=...>` messages as reports. The Threads lines are in `mods/office/steering.js` (shared with `office-say`'s first message and the skill), the rest in `mods/office/brief.js`.

## Agent graph

The **Graph** button in the [header](#header-and-rail) shows the agent graph in the floor's place, under a slim bar; in the graph the button reads **Office** and brings the floor back (one click each way, kept in the shared document `office.view`). The pop-out at the right of the graph's bar moves the graph into a Herdr window (key `office-graph`; one at a time, a second press reopens it in place): the window opens and the floor comes back in the main area, and a desk card open over the graph is put away. Closing the window leaves the floor as it is; **Graph** in the header still shows the graph there too. Either way it draws every live agent:

- **Trees.** Left to right. Each desk is the root of a tree at the left; its helpers are in the next column, their helpers in the one after, each joined to its parent by a curve from the parent's right side to the child's left side, coloured by the child's status (native paths, a handful of elements for the whole forest). Children are listed top to bottom in the order they started, and a parent sits beside the middle of its first and last child. Desks are grouped by machine (this computer first, then each machine by the name Herdr gives it), then by space, each group with a small label; spaces of a machine are one under the other, and machines sit one under the other or side by side when that fits the window better. A helper whose parent has ended, or one caught in a loop of parents, is the top of its own tree in a "no desk" group, so nobody live is left out. A very wide fan-out (say fourteen helpers under one agent) makes the graph tall rather than wide: use **Fit**, or fold the branch.
- **Nodes.** A capsule: the agent's floor sprite in a ring of its status colour, its name, and its status (NEEDS YOU, BUSY, DONE, IDLE, SHELL) with how long. An agent that needs you also has a soft glow round its ring that pulses slowly. A desk is a little wider and taller than a helper and has the heavier frame; its tree's budget is on its card, not on the node. An agent's labels show as small chips under its capsule, as many as fit, then **+N** for the rest. A helper started against the hire rules, or over its desk's budget, has a red frame and a **not allowed** or **over budget** tag. In the framed looks the capsule takes the look's own box: square with hard neon lines in Cyberpunk, black with the look's bars in Starship, amber in Retro. Hover a node for its name, status and time.
- **Clicks.** A helper opens its own window, as on the floor. A desk focuses its terminal, as a click on the floor does, and you stay in the graph. A double-click opens its card: in the header's Graph view as a panel under the graph's bar, over the graph; from the window, on the floor.
- **Folding.** A node with helpers has a small chevron at the right of its capsule: it folds the subtree away, and a folded node shows how many are under it. Folds are kept in the shared document `office.graph.collapsed`.
- **Moving around.** Drag the background to move the graph (the pointer is a hand), and scroll with the trackpad or mouse wheel, both ways. Hold Cmd (Ctrl on Linux and Windows) while scrolling, or pinch, to zoom toward the pointer. The bar has a zoom control, **−**, a slider and **+** with the percentage (25 to 200 percent), and **Fit**, which zooms and moves the graph so the whole forest shows (never above 100 percent); a double-click on the background does the same. The first time it opens it fits. The zoom and place are kept, separately for the Graph view and the window (shared document `office.graph.views`, which carries `"v": 2` for the left-to-right layout: views kept by an older, top-down version are ignored once, so the first open after the upgrade fits the forest), and a new agent does not move them.
- **Size.** Drag any edge or corner of the window to resize it, as with the Threads window (600 × 400 up to 2400 × 1400; the ◢ grip marks the bottom-right corner): on release it reopens at the new size, and the size is kept for next time (in the rail's local storage, `office.graphSize.v1`). Positions never depend on status: children are in the order they started, so a node changing status moves nobody, and a new helper lands under its siblings (its parent re-centres; only what is below it and the trees after it move down). Past 160 agents the rest of the list is counted ("N more agents not drawn") and not drawn; the cut is the tail, so whole trees from the top stay.

The layout is `mods/office/graph-layout.js` (pure, tested in `scripts/check-logic.js`); the drawing is `mods/office/graph.js`.

## Schedules

The **⏰** key in the [header](#header-and-rail) opens **Schedules**: prompts typed into a desk at set times. A small count on the key says how many runs are waiting for their desk to be idle.

- **Only while Herdr is open on the office.** The office's floor sends them, so nothing runs while the app is closed, or while it shows a layout without the office floor (the demo floor included), and nothing is caught up afterwards: a run that came due meanwhile is shown as **missed while closed**, and the next run is counted from now. A run more than two minutes late while the app was open (the computer was asleep) is missed the same way.
- **The list.** Each row has the desk's name (and machine), the schedule in words ("Weekdays at 9:00"), the prompt's first line, the next run, the last result (**sent** with the time and how long it waited, **waiting for idle**, **target gone**, **missed while closed**, **send failed**), an on/off switch, **▶ Run now** (sends now, or once the desk is idle, even when the schedule is off), edit and delete (two presses). **Pause all** stops every schedule until you turn it off again; nothing waits while paused.
- **+ New schedule.** Pick a live desk (any machine), type the prompt (several lines are fine), and a schedule: **Every N minutes** (5 to 1440), **Every hour** at a minute, **Daily**, **Weekdays** or **Weekly** at a time (HH:MM, 24-hour), or **Custom (cron)**, a five-field line (minute hour day month weekday, with `*`, lists, ranges, steps and day and month names; as in cron, when both day fields are set a day matching either runs). The next three runs show as you type, and a line that is wrong says why.
- **Busy desks.** A prompt goes in only when its desk is idle: an agent that reports idle or done, or a plain terminal sitting at its shell prompt. A working agent, one that needs you (typing then would answer its question) or one whose status is unknown waits. A newer run of the same schedule replaces one still waiting, so a desk that was busy for an hour gets one prompt, and the row says how many were replaced.
- **Which desk.** A schedule keeps the desk's terminal address (`t4`, `studio/t1`), when that terminal was made, and its name and machine. The address is herdr-core's: it stays the same across a Herdr restart and a core restart (a kept terminal comes back under it), and the core does not give it to a new terminal. If the address is gone, the one live desk with the same name on the same machine takes over (say you closed the tab and hired a new one under that name); with none, or two of them, the row says **target gone** and nothing is sent. A desk on a machine that is offline or still loading keeps the run waiting.
- **Local time.** Times are this computer's. When clocks go forward, a time that does not exist that day (02:30 when 02:00 becomes 03:00) runs at the first minute after the change; when they go back, a time that happens twice runs once, the first time. **Every N minutes** counts real minutes from when you saved it, so a clock change neither adds nor drops a run.
- **Stored** in the shared document `office.schedules` (`"v": 1`), read leniently: entries that are not valid are dropped, and a document from a newer office is left alone. It is sent with `hc send`, like Standup and thread messages; it does not depend on **Answer for me**, since you set each schedule up yourself. The demo floor sends nothing; its ⚙ and ⏰ open the real Settings and Schedules, and the Schedules panel there lists your real desks (by name, or by address for one nobody renamed), never the demo's made-up ones.

The logic is `mods/office/schedule.js` (pure, tested in `scripts/check-logic.js`, including daylight saving changes).

## Settings

The gear (⚙) in the [header](#header-and-rail) opens Settings, in five groups. Each value is a Herdr shared document, so every window sees it and an update never resets it. A document that was never set reads as the default.

| Group | Setting | Shared document | Default | More |
| --- | --- | --- | --- | --- |
| Answers | Answer for me | `office.send` | off | [Answering for you](#answering-for-you) |
| Hiring | Helper limit | `office.hireLimit` | 100 | [Permissions](#permissions-hiring-and-talking) |
| Hiring | New cards allow | `office.hireStart` | 3 | [Permissions](#permissions-hiring-and-talking) |
| Hiring | Default Hire | `office.hireDefault` | `helpers` | [Permissions](#permissions-hiring-and-talking) |
| Hiring | Default Talk | `office.talkDefault` | `family` | [Permissions](#permissions-hiring-and-talking) |
| Hiring | End extra helpers | `office.enforce` | off (`"show"`) | [Permissions](#permissions-hiring-and-talking) |
| Agents | Office MCP for new hires | `office.mcpHires` | on | [Office tools for agents](#office-tools-for-agents) |
| Folders | Default start folder | `office.startPaths` | not set | [Start folders](#start-folders-where-new-hires-start) |
| Updates | Check for updates | `office.updateCheck` | on | [Updates](#updates) |

- **Cards already set keep their own.** Changing New cards allow, Default Hire or Default Talk changes only new or unset cards. A lower Helper limit, or a narrower default, is a narrowing: the cards' own values stay in their records, what is in force is cut while it is set, and the extras are flagged, not ended, until your next change on a card.
- **Agents** also shows the Kiro line ("Kiro set up · Remove") once Kiro has the office tools ([Setting up Kiro and Claude Code](#setting-up-kiro-and-claude-code)).
- **Updates** shows "v1.5.0 available · What's new" with **Update** when a newer release is out.
- Not in Settings: a space's own start folder (its gear in the space menu), Schedules (**⏰**, in `office.schedules`), the look (**◐**, `office.theme`) and the Graph / Office view (`office.view`).
- **Layout props.** The stock layout has no `send` or `enforce` props on the floor block, so updating it does not rename the mod's storage file. A layout you keep yourself may still have them; they are only starting values, used when a switch was never set. The floor block's `demo: true` draws the made-up floor (`layouts/office-demo.json`, see [Testing](#testing)), and the header block's `spaceFolder` sets where a new space's first terminal starts ([Spaces](#spaces)).
- The office mirrors what its tools need into one core document, `office.settings` ([Office tools for agents](#office-tools-for-agents)).

## Office tools for agents

`mods/office/office-mcp.mjs` is the same Threads as an MCP server over stdio (JSON-RPC 2.0, one message per line; protocol versions 2025-06-18, 2025-03-26 and 2024-11-05; `initialize`, `ping`, `tools/list`, `tools/call`). It is started as `office-say mcp`, through the launcher, which finds `node` and `hc`, so a client's config needs neither path: `{"command": "sh", "args": ["<app home>/mods/office/office-say", "mcp"]}`. Both it and office-say use `mods/office/office-core.mjs` for the documents, names, Talk, mentions and delivery, so they cannot drift apart. There are no dependencies.

- `office_me {}`: the caller's own setup, read only: address, name, machine, space and tab, desk (`office.root`) and parent; the Hire switch and helper limit, the tree's budget (used, limit, left, how many are over, whether the caller is), Talk and what it means, and where each comes from ("set on its own card", "inherited from Ada", or the Settings defaults); its labels; whether **Answer for me** is on (`office.send`); and the threads it is in. It runs the floor's own `effectiveAll` and `treeBudget` (permissions.js) on the same inputs: the live terminals of the caller's hc tree with their labels, and the card records and Settings values from `office.settings` (below). The floor knows desks from panes; `office_me` takes a terminal whose `office.root` names itself as a desk. A terminal with a parent and no `office.root` label could be a helper or a promoted desk, so `office_me` says so in `unknown` and returns no Hire, Talk or budget rather than guess. Other agents appear by name only.
- `helper_hire {name, task, agent?, thread?, team?}`: starts a helper of the caller. It refuses, with the reason and nothing started, when Hire is off for the caller, the tree's budget has none left, the name is not 1 to 32 of a-z, 0-9, - and _, a live sibling (or any live terminal, since hc names are unique) has it, `agent` is not an installed agent from the office's list (`office.catalog`, which the floor keeps from Herdr's catalog) or any other argument is passed, the caller has no `office.root` label, or the caller is on another machine. `agent` defaults to the caller's own CLI, found by the catalog's key, `match` names or command. The argv and start folder come from `mods/office/hire.js` (`hirePlan`), the same code the floor's **+ Hire** uses: the catalog's command with no trust flags (so the person's own agent settings, approve for me included, apply), the server for a Claude hire when **Office MCP for new hires** is on, and the space's start folder, else the Settings default, else the caller's own folder. Before that, the command is resolved to an absolute path on the caller's own PATH: `hc run` starts a program directly in the core's environment, and a core started at login may have a short PATH without the person's own bin folders (such as `~/.local/bin`), so `claude` would not be found there. The server runs inside the caller, so its PATH is the agent's. A command that does not resolve is refused (`not_found`, with the command) and nothing is started. The floor's **+ Hire** has no such gap: `tab.new` runs the command through the person's login shell. A Claude hire is wrapped by `claude-resume` inside `hirePlan` (`sh <app home>/mods/office/claude-resume CLAUDE ARGS`, resume.js), for **+ Hire** and `helper_hire` alike, so it comes back into its session after a restart; whether it got the server is worked out on the command before the wrap, the server flags stay inside it, and it is Claude itself that is made absolute. It runs `hc run --bg --keep --name NAME --parent CALLER --cwd FOLDER -- ARGV` (a helper, where the floor opens a tab for a desk), labels it `office.root` with the caller's desk (never `herdr.space`: Herdr opens a tab for a terminal labelled with a space, which would make the helper a desk; the space for the start folder is found through the caller's ancestors), and returns its address, name, agent, folder, whether it got the server and the budget left. The task is typed in once the helper is idle, as the hire brief is (`briefTarget` and `send.js` `deliver`, from a detached `hire-wait.mjs`), and dropped if it is not idle within 90 seconds. Every hired helper reports in a thread, one per coordinator unless it is split. `helper_hire` picks it in this order: the `thread` passed (it must exist, else `unknown_thread`); the caller's own report thread, the label `office.thread`; else it makes one team thread owned by the caller (topic "NAME's team", NAME being the caller's name on the floor, else its hc name, else its tab's name, else its address; only with none of those, "Team: " and the first few words of the task), labels the caller `office.thread` with it, and every later hire reuses it. Each helper joins the thread and is labelled `office.thread` with it, so its own `helper_hire` puts its helpers there too: a whole subtree reports in one place unless someone passes `thread`. Delivery is unchanged: a message reaches the owner and whoever it mentions, so helpers in one thread do not hear each other unless mentioned.
- `helper_list {}`: the caller's helpers and theirs, with parent, depth, agent, status, for how long, and `over_budget` or `not_allowed` with the reason, from the floor's `violations`. Read only.
- `helper_done {address}`: ends one of the caller's helpers, at any depth, with `hc kill` and `hc rm`; its own helpers end with it and are removed too (one started to outlive its parent is said to still run). The caller itself, its parent, and anything outside its tree are refused.
- `thread_list {mine?, limit?}`: threads, newest activity first, with state, owner, members and message count.
- `thread_show {id?, last?}`: one thread and its last messages (10 by default).
- `thread_new {topic, text, to?, kind?}`: a thread you own and its first message (kind ask, question, status or note), delivered to `to`.
- `thread_say {id?, kind, text, state?, links?, split?}`: a message; `state` only and always with a result; `split: true` sends long text in parts as `--split` does.
- `thread_rename {id?, topic}` and `thread_owner {id?, owner}`: as office-say's rename and owner. There is no tool to delete a thread: that is done in the view.
- The caller's report thread (`office.thread`) is the default `id` of `thread_say` and `thread_show` (then `HERDR_THREAD`), so a `thread_say` with no id posts there; `thread_list` marks it (`report_thread`), and `office_me` returns it as `report_thread` (id, topic, and "a team thread you own", "given by NAME" or "inherited from NAME"). The typed hire brief and office-say's first-contact block name it too when the label is set.

Work is a graph, not a flat list: any agent whose Hire allows it may hire, helpers included, so a coordinator can hand a part to a sub-coordinator that runs its own team. With `team: true`, `helper_hire` makes the new helper a sub-coordinator: it gets a new team thread it owns, labelled `office.thread` (where its own helpers go), and `office.report` names the caller's thread, where it posts one summary result; `office_me` shows both (`team_thread`, `report_thread`), and its typed task ends with both. The budget is one for the whole tree, so a sub-team spends the desk's helpers, and the depth is capped (`DEPTH_CAP` in subtree.js, 6 levels below the desk): `helper_hire` refuses a helper past it (`depth_cap`, with the depth and the cap). The steering says so, and that every direct helper's asks and results reach its coordinator, so a coordinator decides how wide is too wide and groups work under sub-coordinators when it gets more messages than it can act on. The typed task ends with one line: report in that thread with `thread_say`, or with office-say by its full path if the helper has no tools. The Helpers steering says the same (give each helper a thread; `hc send` only when Threads are not available). The instructions and the brief's Helpers lines also say never to answer a helper's approval or permission prompts, or type into its terminal to get past one: the person approves, and a helper stuck on one is reported in its thread. The floor cannot flag a parent doing it anyway: `hc events` reports no `hc send` or `hc keys` from another terminal.

The caller is `$HC_TERMINAL_ID`, which Herdr sets in every terminal and the agent passes to the server; there is no `from` argument. `$HERDR_THREAD`, when set, is the thread used when `id` is left out. Where office-say goes on, the server stops and returns an error result (`isError`, with a `code`) and posts nothing: text over the limit (`too_long`, with the limit and the length), an id that is no thread (`unknown_thread`; office-say would bring a deleted thread back), an @mention that is no live terminal (`unknown_mention`, with the names; mentions in quotes or backticks are text), a `state` on anything but a result or a result without one, and a write with no `HC_TERMINAL_ID` (`no_identity`). A mention outside the sender's Talk is delivered and flagged, as with office-say: the result has `flags` (`["@x: outside office.talk=family"]`) and a `warning` saying so. Delivered messages keep office-say's reply lines, since the recipient may not have the server, and a first contact carries the steering, as office-say's does. `initialize.instructions` is `mcpInstructions()` in `steering.js`, built from the same pieces as the typed hire brief (what Threads are, who a message reaches, the Helpers lines), with the tools where the brief has office-say commands and `office_me` where it says to read labels with `hc get`. It also covers each kind, owner etiquette, mentions and the length limit, in about 1.7 KB (Kiro keeps 2,048 characters). Placeholders in it and in all the steering are capitals (`ID`, `TOPIC`, `ADDRESS`), never angle brackets, since Claude Code shows instructions with `<` escaped as `&lt;`; check-steering fails on either bracket. Both kiro-cli and Claude Code put it in the model's context. On `initialize` the server labels the caller `office.mcp` (the time), not `office.briefed`: office-say's first-contact block, which is about office-say, is left out of messages to a terminal with `office.mcp`, since the server's instructions already cover Threads; a terminal without it still gets the block. The checks are `node --test scripts/check-mcp.js`, against a stand-in `hc` (`scripts/fake-hc.mjs`).

Setting it up is [below](#setting-up-kiro-and-claude-code): one global entry for Kiro, added with an explicit `--scope global`; for Claude Code, `--mcp-config` per launch, which Hire adds when **Office MCP for new hires** is on (`office.mcpHires`, `mods/office/mcp.js`). It is on by default: unset means on, and only an explicit off (the switch writes true or false) turns it off, so an update turns it on for anyone who never touched it. With it on, a hire in a space on this machine whose agent is Claude Code starts with `--mcp-config=<json>` and `--allowedTools=mcp__herdr-office`, and no typed brief is queued for it: the server's instructions replace it. Every other hire still gets the typed brief, with one more line, `MCP_STEERING` in `steering.js`, saying to use the `thread_` tools when it has them (a Kiro hire may have the server from a global entry the office cannot see). That line is not in the skill or in `office-say help`, which reach agents with or without the server. A hire on another machine is left alone, since the server's path is on this one. No `mcp.json` is written into any folder.

The office's settings reach the server through one core document, `office.settings` (`mods/office/settingsdoc.js`). Herdr keeps the values the office sets with `setShared` (Settings, the card records, the agent list) in the app home's `shared.json`, which nothing outside the app can read, and core document names may not have capitals. So the floor mirrors what the server and office-say need into `office.settings`: Office MCP for new hires, Answer for me, Helper limit, New cards allow, Default Hire and Talk, the start folders, the card records (`created`, `hire`, `max`, `talk`, `allowed` per address), the installed agents (key, name, command) and each desk's name on the floor (`names`, its pane name else its cast name, for team thread topics). It writes it once at start and again whenever one of them changes, with the core's version check. Nothing secret goes in. Without the document the office is not running: `office_me` and `helper_list` say "the office isn't open" and go by labels and defaults, and `helper_hire` refuses. The server never asks the core for a name hc would refuse.

Kiro gets the server only from one entry in kiro-cli's global MCP config (`mods/office/kiromcp.js`). The office asks kiro-cli itself, `kiro-cli mcp list` in the person's login shell (where **+ Hire** finds kiro-cli; kiro-cli 3.14 lists global entries under the default agent, and `mcp list global` shows none), never Kiro's files, and keeps the answer for a minute in the shared value `office.kiroTools`; it asks again when Settings or Hire opens and after Set up or Remove. With **Office MCP for new hires** on and Kiro installed, the Hire screen shows "Kiro won't get the office tools: not set up." with **Set up** while the entry is missing (not for a space on another machine). In Settings, Agents nothing about Kiro shows while it is not set up (or not installed): the Hire screen's warning is the one nudge. Once it is set up, the Office MCP row reads "New hires get the office tools" with "Kiro set up · Remove" on the line under it (a plain link, no colour). Set up and Remove open a small dialog that shows the exact command (`kiro-cli mcp add --scope global --name herdr-office --command sh --args <app home>/mods/office/office-say --args mcp`, or `kiro-cli mcp remove --scope global --name herdr-office`, one option a line since Geist Mono draws ` --` as one glyph) and what it changes, runs it on confirm, and shows what kiro-cli said, then: on the first office tool call, pick "Create allow rule".

Since the entry is global, every kiro-cli session starts the server, also outside Herdr. Without `HC_TERMINAL_ID`, or with no `office.settings` (the office is not running), it offers no tools, answers `initialize` with one line ("Herdr office tools: only inside a Herdr office terminal."), labels nothing, writes nothing to stderr, and without `HC_TERMINAL_ID` asks hc nothing (an hc call can start a core).

The server works on this computer only. office-core talks to this computer's Herdr core and never passes `on`, another machine may have no `node` to run it and its core cannot reach this one, and the office writes no MCP config for a hire on another machine. Agents on another machine use office-say there, and their Threads stay on that machine. `helper_hire`, `helper_list` and `helper_done` refuse a caller whose address or space names another machine (`remote`).

### Setting up Kiro and Claude Code

**Kiro**, once, for every session. With **Office MCP for new hires** on and Kiro installed, the Hire screen says "Kiro won't get the office tools: not set up." with **Set up**, which shows this command, runs it on confirm and shows what kiro-cli said. By hand (the scope is required: without it `mcp add` writes the current folder's `.kiro/settings/mcp.json`):

```sh
kiro-cli mcp add --scope global --name herdr-office --command sh --args ~/.config/herdr-app/mods/office/office-say --args mcp
```

Then Settings, Agents says "Kiro set up" with **Remove** (`kiro-cli mcp remove --scope global --name herdr-office`). The first office tool call asks for approval: pick **Create allow rule**, scope **user**, then change the rule's `match` in `~/.kiro/settings/permissions.yaml` to `herdr-office/*`, so every office tool is covered. In a `--no-interactive` run, pass `--trust-tools='@herdr-office/*'`.

**Claude Code**: with **Office MCP for new hires** on (the default), a Claude hire from **+ Hire** or `helper_hire` starts with the server for that launch (`--mcp-config`) and its tools allowed. To start one yourself:

```sh
claude --mcp-config='{"mcpServers":{"herdr-office":{"command":"sh","args":["'"$HOME"'/.config/herdr-app/mods/office/office-say","mcp"]}}}' --allowedTools=mcp__herdr-office
```

Other agent CLIs can run the same server if they take an MCP server over stdio: `{"command": "sh", "args": ["<app home>/mods/office/office-say", "mcp"]}`.

## After a restart

Herdr brings a kept terminal back with the command its program reported (OSC 7577). kiro-cli reports one; Claude Code does not, so a Claude terminal used to come back as a shell. A Claude agent started with **+ Hire** or `helper_hire` runs through `mods/office/claude-resume`, a small sh wrapper: it picks the session id (`claude --session-id <new id>`), reports `sh claude-resume --id <id> claude <same args>` (plus `env CLAUDE_CONFIG_DIR=<dir>` when one is set), takes the terminal's token out of Claude's environment, and starts Claude. On a restart the same command runs `claude --resume <id>` with the same arguments, so the hire is back in its conversation. Every start makes a new id, and a resume whose session is already open in another live Claude forks it (`--fork-session`) instead of sharing it. Quitting Claude yourself still leaves a shell. Left alone: other agents, hires in a space on another machine, and a Claude command that already names a session (`--resume`, `--continue`, `--session-id`, `-p`).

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

## Themes

Pick a look from the **◐** menu in the header: Dark, Light, Night office, Retro terminal, Cyberpunk, Starship and Holiday, or **Match Herdr**, which follows the app's own theme. The menu has the looks only; the switches are in [Settings](#settings). The choice is the shared document `office.theme`, and the command palette has **Next office look** (`office.theme-next`).

A theme can change colours, backgrounds, desks, monitors, people, furniture and room names, and even how the desks are laid out: Starship is a full bridge with a viewscreen, a command chair, a tactical station and a Ready Room, and Holiday has Santa hats, a tree and hot cocoa at the North Pole. Dark has a quiet woven texture behind the rooms. Your own go in `<app home>/office-themes/<id>/theme.json` with a few SVGs; see the [theme guide](https://github.com/michaellandi/herdr-office-layout/blob/main/mods/office/themes/README.md). The office reads the theme folders at start, when the menu opens and every few seconds, so an edited `theme.json` shows up on its own, and a theme of yours with a shipped theme's id replaces it.

### Frames, buttons and type

A theme's `threads.frame` (see the [theme guide](https://github.com/michaellandi/herdr-office-layout/blob/main/mods/office/themes/README.md)) is the frame of the whole office: Threads, the lounge, the rooms, the agent card and every button the office draws. Starship uses `console`, a panel console look with elbow bars and pills; Cyberpunk uses `neon`; Retro terminal uses `crt`, amber on dark glass. Other themes have no frame and keep their plain look. Message text stays in the normal font in every frame.

Buttons use the theme's `accent` colour for go buttons (Hire, Send, Start) and its `bad` colour for Delete. All of the office's own text uses one scale (11, 13, 14 and 16 px, the 13 matching Herdr's Files and Changes panels), the same in every theme; text inside the office picture keeps its own sizes and zooms with it.

## Updates

**The check.** About once a day, and at start when the last answer is more than a day old, the floor asks GitHub for the latest release: `GET https://api.github.com/repos/michaellandi/herdr-office-layout/releases/latest`, through `curl` with no token, a 10-second timeout and the last `ETag` as `If-None-Match` (an unchanged answer is a 304 and costs nothing). Drafts and prereleases are ignored, and the tag (`vX.Y.Z`) is compared with the version in `mods/office/mod.json` by semver. The answer is kept in the shared document `office.update` (the latest version, its release page, the ETag, when it was checked, and the newest version you have seen). A failed request is silent: no toast, one line in the log at most, and another try an hour later. **Check for updates** in Settings, under Updates, is on by default (the shared document `office.updateCheck`; only an explicit `false` is off), and with it off nothing is ever fetched. The demo floor never checks and never shows a notice.

**The notice.** With a newer release out, the gear in the header gets a small dot, and Settings, under Updates, shows "v1.5.0 available · What's new" (the release page) with an **Update** button. Opening Settings counts as seeing it: the dot goes away until the next version. There is no toast or banner.

**The Update button** opens a dialog that first looks at the checkout the install links point to: `mods/office` in the Herdr app home resolved to its real path, then that folder's git top level. It refuses, with the reason and the commands to run by hand, when
- `mods/office` is not a link into a checkout, or the folder is not a git checkout;
- its `origin` is not `github.com/michaellandi/herdr-office-layout` (https or ssh);
- `git status --porcelain` is not empty (untracked files count);
- `HEAD` is detached (as when testing a pull request from a commit: switch back with `git switch main`);
- it is on another branch than `main`, or `main` does not track `origin/main`;
- `git fetch origin main` fails, or `main` has commits that are not on `origin/main`, so it cannot fast-forward.

Otherwise it shows what it will run, `git -C <checkout> pull --ff-only` and `<checkout>/scripts/install.sh --reload`, and runs them on **Update**: each directly (argv, no shell) with a two-minute timeout, then shows their output and the new version. The fetch in the check only updates `origin/main`; nothing in your folder changes before you confirm. `--reload` switches layouts and back, which restarts the office, so the steps are kept in the shared document `office.updateRun` and the office shows how it went when it comes back.

## Testing

The checks need no Herdr app, and run on every push and pull request (`.github/workflows/check.yml`, Node 22):

```sh
for f in mods/*/*.js mods/*/*.mjs; do node --check "$f"; done
node --experimental-default-type=module scripts/check-logic.js     # the pure logic: counters, seating, the send gate, permissions, the graph layout, schedules, updates, text
node --experimental-default-type=module scripts/check-process.js   # the process allowlist, seats, helpers and looks
node --experimental-default-type=module scripts/check-steering.js  # the Threads steering and office-say, against a stand-in hc
node --test scripts/check-ask.js                                   # the approval reader (herdr-office's tests)
node --test scripts/check-mcp.js                                   # the office MCP server and office-say (scripts/fake-hc.mjs)
sh scripts/check-install.sh                                        # install.sh in a temporary home
```

`herdr-app check mods/office` loads the mod once and reports what is wrong; it needs the app, so it stays a local step. Use a throwaway home for it (`HERDR_APP_HOME=/tmp/some-home`), since it runs the mod's `init` for real.

The simulations drive a real Herdr window in a throwaway home with a private herdr-core session, and never touch your own:

- `scripts/sim-tree.sh` starts helper trees and checks the labels on every level, the budget and its flags, End extra helpers, Talk and promotion, across two machines (about 12 minutes; `SIM_PARTS=1` or `2` runs one part).
- `scripts/sim-upgrade.sh` installs v1.0.0 and v1.1.0 as their READMEs said, updates to this checkout, and checks that nothing you set is lost or reset; `--live` adds the scenarios that need a window (about 6 minutes).
- `scripts/sim-themes.sh` cycles the themes and compares the first frame after each switch with the settled one.

**The demo floor.** `layouts/office-demo.json` draws seven made-up agents in two spaces (harbor and lighthouse). It reads no screen, runs no `git` or `ps`, sends nothing and focuses nothing, so it is safe to screenshot (the panes under the floor still show your real terminals, so crop to the floor). Its ⚙ and ⏰ open the real Settings and Schedules. `office-say demo` adds three made-up threads, and `demo-clear` removes them.

```sh
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
cp layouts/office-demo.json layouts/office-demo.svg "$home/layouts/"
herdr-app do layout.switch '{"name":"office-demo"}'
```

The animation in the README is recorded from the demo floor by `scripts/record-demo.mjs` (see the top of that file; it needs a separate Herdr home and ffmpeg). The theme art is made by `scripts/make-*-art.mjs` and `scripts/make-theme-backdrops.mjs`.

## What this version does not do

- No shepherd mode, single-cubicle zoom, news slabs or escalation toasts (Herdr already toasts when an agent needs you).
- "Unsure" is only for a status outside working / blocked / done / idle, which today's app does not report.
- Looks repeat after seven agents; the tab name, or a name you give them (card **Rename**, or the Hire dialog), tells them apart.
- Tabs an agent opens with `tab.new` are separate desks with no link back to it. Only `hc run` helpers are linked.

## Screenshots still to take

The docs' images come from the demo floor in a separate Herdr home (`scripts/record-demo.mjs` shows how), with made-up names only. Images the docs would use and that do not exist yet:

1. `docs/settings.png`, Dark, about 560 × 1560 (the popup at 2x): Settings open, all five groups, with "v1.5.0 available · What's new" and **Update** under Updates. For the README's Settings section.
2. `docs/schedules.png`, Dark, about 1200 × 800: the Schedules panel with three schedules (say Weekdays at 9:00 for Ada, Every 30 minutes for Bo, one paused) and their last results. For the README's Schedules section.
3. `docs/update-dialog.png`, Dark, about 1200 × 1060: the Update dialog showing the two commands it will run. For the Updates section.
4. `docs/office-tools.png`, Dark, about 1200 × 700: a thread where a desk started a helper with `helper_hire` and the helper posted its result. For the README's Office tools section.
5. `docs/threads/mentions.png`, Dark: the reply box with `@` typed and the mention list open.
6. `docs/threads/new-thread.png`, Dark: the **+** form filled in (topic, a "with" mention, a first message).
7. `docs/rail-arrows.png` (retake): one of the ▲ ▼ arrows greyed at an end position.
