# Herdr Office: the details

The short version is in the [README](https://github.com/michaellandi/herdr-office-layout#readme). This is everything it leaves out.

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

`mods/office-peek` is a clone of Herdr's `peek` mod (made with `mod.clone`) whose button reads "Promote to desk" instead of "keep". The office opens it when you peek at a helper.

## Cards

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

A card lists its agent's helpers (name, command, status, how long). Click one to drill into its own card (← goes back), with **Peek at terminal**, **Promote to desk** (gives it its own tab, and so its own desk) and **End** (stops and removes it, after a confirm).

## Header and rail

- The header has the space button, the **◐** look menu and the desks list (every desk, click one to focus it). The space button opens a list of spaces with their shortcuts: click one to switch, ✎ to rename it (Herdr's prompt, filled in with its name; empty goes back to its folder name), **archive** to put it away (its tabs are settled and the office stops drawing it, but its terminals keep running; it comes back by itself if an agent there needs you), and **+ New space** to start one with a name. Archived spaces are listed under **Archived** with the days left: **restore** brings one back as it was, **delete** closes it now (Herdr asks first). After 30 days an archived space is closed for good, ending its terminals; the notice comes once it is really gone, and a close that fails is tried again a minute later. An agent waiting on you wins over expiry: the space comes back instead of closing. If one of its tabs has been shown again (say from another layout) it is no longer treated as archived and is never closed. New spaces start in the header block's `spaceFolder` prop when it is set (`"props": { "role": "header", "spaceFolder": "/Users/you/workspace" }`), else in the focused terminal's folder.
- The rail has the filter (name, program, tab, space, status, branch, directory name or label; `#label` for an exact label), **+ Hire**, **Standup**, the current notice, **Files** and **Changes**, and two arrows (▲ ▼) at the far right. Type a status (needs you, working, idle, done) in the filter to show only those people.
- **Files** and **Changes** open Herdr's own panels in a column at the right of the window, from under the header to the bottom; press the lit one again to close it. They follow the focused terminal's folder, as in Herdr's main layout. On macOS Herdr needs Full Disk Access to read protected folders such as Desktop, Documents and Downloads; without it the panels show "No files" and "Not a git repository" there. When that happens the Files and Changes buttons give way to a warning, **Herdr can't read** and the folder's name, and an open panel is put away. A click on the warning opens a dialog with the steps (turn on Herdr in System Settings, Privacy & Security, Full Disk Access, then restart Herdr) and a button for each. The buttons come back within half a minute of Herdr getting access. A copy of the layout from before this column has no buttons; copy `layouts/office.json` again to get them.
- **+ Hire** starts a new tab: a plain **Terminal** (so you pick the directory), or any installed agent. Optional fields name the tab and the agent and give it labels (`auth, ui`); the agent name and labels are set once the tab appears, as the card's Rename and **+ label** would. The agent list is cached, so the dialog opens at once.
- **Exit agent**, at the bottom of an agent's card, is the other end of Hire: it closes the agent's pane, which ends its program. It asks first, on the card, and says if the agent is working, has uncommitted changes (they stay on disk) or has helpers (they end with it, unless started with `--outlive-parent`). If it is the last pane in its space, the card says the space closes too and the button reads **Exit and close the space**: Herdr won't close a space from `pane.close` without confirming, so the office closes it with `space.close` after your second press. That press does only what the confirm showed. If other panes in the space have closed since, so the agent is now the last one, the press does not close the space: the card asks again, the button changes to **Exit and close the space**, and a line says to press again. The other way around (the confirm already said the space closes, and it no longer would) just closes the pane. A space whose tab list is missing or empty is not treated as its last pane, so Exit will not close it from here.
- The boundary between the floor and the panes below can be dragged. The two arrows at the right of the rail move it between three positions, one step at a time: the floor collapsed (all terminal), both, and the terminal collapsed (all floor and Threads). ▲ (tooltip **More terminal**) moves up a step and ▼ (**More office**) moves down; at an end the arrow that cannot go further is greyed out. Collapsing the floor pins its band to the rail (34px, the rail's own height; a drag stops at 24px, so this is as far up as the split can go while the bar stays). Collapsing the terminal pins the terminal strip to 24px. The header and the rail stay, because they sit outside the terminal. Going back to the middle puts back the split that was remembered when you left it, kept in the rail's local storage (`office.floor.v1`); a collapsed size is never remembered as the open one. Herdr stores the collapsed height with the layout's other divider positions, so a restart comes back collapsed. Dragging the divider still works, and a drag stores weights on both sides, which count as the middle position.

### Collapse shortcut

The button is also the command `office.floor` (command palette: **Collapse or expand the office floor**). To put it on a key, add a `layout:office` binding in `~/.config/herdr-app/keys.json`. A layout section wins over `global` only while that layout is showing, so this does not take the sidebar shortcut away from Herdr's other layouts (the office has no sidebar, and that shortcut does nothing here):

```json
"layout:office": { "ctrl-shift-b": "office.floor" }
```

On macOS use `"cmd-b"` instead of `"ctrl-shift-b"` (those are the sidebar keys: Ctrl+Shift+B on Linux and Windows, Cmd+B on macOS). Add the same entry under `"layout:office-demo"` if you want it on the demo floor. As with the folder keys above, editing `keys.json` makes the file yours.

## Answering for you

**Off by default.** The floor block in `layouts/office.json` sets `"send": false`. While it is false, the answer buttons and keys only focus the agent. Set it to `true` and save; Herdr reloads the mod.

The keys are read off the agent's screen the way herdr-office reads them (`mods/office/ask.js`, ported from its `src/summary.mjs`, with its tests):

| Prompt shape | Y sends | N sends |
| --- | --- | --- |
| `(y/n)` / `[y/n]` | `y` | `n` |
| numbered menu, 1 is a yes | `1` | `esc` |
| cursor menu (`❯ Yes` / `No`) | downs or ups to the yes row, then `enter` | the same walk to the no row |
| anything else | `enter` | `esc` |

A cursor-menu walk is recomputed off a fresh read right before sending, and nothing is sent if the rows changed. Keys go out through `hc keys`; a written answer through `hc send`. Standup, when sending is on, types the same line into up to 12 idle terminals.

## Helpers and agents

Nothing needs configuring for helpers: the office reads Herdr's own `terminals()` and each one's `parent`. Herdr's agent skill (`hc --skill`) already tells agents to start helpers with `hc run --bg --name <name>`. If your agents open new tabs for side work instead, a line in your agent instructions such as "start helpers with `hc run --bg --name <short-name>`, never a new tab" keeps them at the right desk and labelled.

## Permissions: hiring and talking

An agent's card has a **permissions** section. **Hire** (off, or helpers up to a number) says whether it may start helper agents; **Talk** (off, family, space, anyone) says whom it may message with `hc send`. Both are off by default, and a new card allows up to 3 helpers (6 at most). They are saved as labels on the agent's terminal (`office.hire`, `office.hire_max`, `office.talk`), which the agent can read with `hc get $HC_TERMINAL_ID`. Agents allowed to hire show `+` after their name; allowed to talk, `⇄`; and `?` when their labels give them more than the card set (below).

Herdr has no permission system for `hc run` or `hc send`, so these switches cannot block anything by themselves, and the card says so. What the office does:

- **Tells the agent.** With `send` on, changing a switch types a one-line `<hc from="office">` notice into that agent saying what it may now do. For a standing rule, add to your agent instructions: "Before starting a helper with `hc run` or messaging another agent with `hc send`, read your `office.*` labels with `hc get $HC_TERMINAL_ID` and stay within them."
- **Watches hiring.** A helper started by an agent that may not hire, or over its limit, gets a red ring and a "not allowed" tag; its card offers **Allow this one** or **End it**. With the floor prop `"enforce": "end"`, such helpers are stopped and removed at once instead.
- **Watches the labels.** Any program can write labels with `hc label`, including an agent giving itself permission. So the office keeps its own record of what you set on each card (in its local storage), and a label that gives more than that is not counted: the switches show what you set, the card names the extra grant ("Its labels also say: hire up to 3") with **Keep it** or **Undo it**, and helpers started under it are flagged. The same goes for a helper labelling itself kept (`office.allowed`). Undo writes the labels back and, with `send` on, tells the agent. A label asking for *less* than the card is honoured. `enforce: "end"` never ends a helper only because of such a grant, since it may be yours from another Herdr client; it is flagged instead. The first time this version runs, the record starts from the labels as they are.
- **Cannot watch talking.** hc does not publish messages, so the office shows who may talk, not who did.

The plan behind this, including blocking through each agent CLI's own tool permissions and a possible Herdr-side gate, is in [plans/agent-hire-and-talk.md](https://github.com/michaellandi/herdr-office-layout/blob/main/docs/plans/agent-hire-and-talk.md).

## What this version does not do

- No shepherd mode, single-cubicle zoom, news slabs or escalation toasts (Herdr already toasts when an agent needs you).
- "Unsure" is only for a status outside working / blocked / done / idle, which today's app does not report.
- Looks repeat after seven agents; the tab name, or a name you give them (card **Rename**, or the Hire dialog), tells them apart.
- Tabs an agent opens with `tab.new` are separate desks with no link back to it. Only `hc run` helpers are linked.

## Threads

A thread is one shared document in Herdr Core, `office.thread.<id>`, with a topic, an owner, its members and an ordered list of messages. Each message has a sender, a time, the text and a kind: `ask`, `question`, `answer`, `status`, `note`, or `result`, which closes the thread as done, failed or blocked (a later message opens it again). `office.threads` lists the ids, since the core cannot list documents. The office reads them every four seconds. `office-say` also stores the sender's display name on each message (`name`, plus `helper: true` for a helper) and in the thread's `names` map for members, so a helper that is gone (`hc rm`) keeps its name: the view looks the terminal up live first, then uses the stored name, then the address. Older messages without a name show the address. On the demo floor only the made-up `demo-` threads show.

### office-say

`mods/office/office-say.mjs` is the command agents and the dialog use, run through the launcher beside it, `mods/office/office-say`, which finds `node` on PATH or in nvm, Homebrew, `/usr/local/bin`, `~/.local/bin` or Volta. It is not on anyone's PATH, so every delivered message ends with the launcher's full path and how to reply.

- `new "<topic>" --to <terminal> [--to ...]` starts a thread and prints its id. The creator owns it.
- `say <id> <kind> "<text>"` adds a message. `--state done|failed|blocked` goes with a result, `--link <url>` attaches links, `--all` sends to every member, `--quiet` saves without delivering, and `-` as the text reads it from stdin, for long messages with line breaks. Delivery runs in the background and the command prints "delivering to t39, t3b"; `--wait` waits for each `hc send` and prints how it went.
- `show [<id>]` prints the list, or one thread.
- `rename <id> "<topic>"` gives a thread a new topic (1 to 80 characters) and posts a note saying so.
- `owner <id> <terminal>` makes another terminal the owner, adding it as a member if needed.
- `rm <id>` deletes a thread. A later message brings it back, named after its id and owned by the sender's parent.
- `demo` and `demo-clear` add and remove three made-up threads.
- `check` tests, from the agent's own shell, that it can use Threads, and marks its card (see [Agents on different CLIs](#agents-on-different-clis)).
- `help` prints the steering agents get. `skill` prints it as a SKILL.md, and `install-skill` / `uninstall-skill` [`--for claude,codex,...`] [`--dry-run`] put it in, or take it out of, each agent CLI's skills folder.

The sender is `$HC_TERMINAL_ID` in a Herdr terminal; `--from` overrides it. Without either it is `you` only at an interactive prompt; from a script or an agent's shell tool it refuses (the dialog always passes `--from you`). Every write goes through the core's version check and retries on a conflict, so two writers at once both land.

### Who receives what

There is no implicit broadcast. A message goes to the thread's owner (unless the owner sent it) and to the members it `@mentions`; a live terminal that is mentioned joins the thread. `@all` in the text, or `--all`, reaches every member. A message from you (the dialog) also reaches every member that is not a helper, so you talk to the coordinators and each one passes work to its own helpers. A rename note reaches every member. The sender never gets their own message, and you are never typed to: you read threads in the view. A mention outside the sender's **Talk** permission still goes through, flagged on the message.

### The Threads view

`layouts/office.json` has a column `threads-dock` as the first child of the `office-main` row (hidden at the start, 400 px, 300 to 800), holding the `threads` block (`{"mod": "office", "props": {"role": "threads", "docked": true}}`). The rail's **Threads** button shows or hides it and is lit while it shows; the divider beside it drags. It is independent of the Files and Changes column on the right, so all three can be open. Without the column the button opens the floating window instead.

- **Docked.** The column is narrow, so it shows one thing at a time: the list, then a thread full width with a ← back arrow. Everything in it acts on the thread it shows. Its × closes the column, as the rail's **Threads** button does.
- **Floating window.** The pop-out button hides the column and opens a Herdr window (key `office-threads`) with the list beside the chosen thread. Drag it by any part that is not a control; it remembers where it was dropped. Any edge or corner resizes it (560 × 360 up to 1800 × 1200; the ◢ grip marks the bottom-right one), since Herdr windows have no resize option of their own: drag, and on release it reopens at the new size. Dragging a left or top edge moves the window's top-left with it, so the opposite side stays where it was; the outline shows where it will land. Its dock button puts the column back.
- **Reading.** A thread opens at its newest message and follows new ones unless you have scrolled up. Only the newest 40 messages are drawn, with **Show older** at the top, and a message over 24 lines folds with **Show all**. Line breaks, blank lines, `- ` bullets and `1.` or `(1)` numbered items are kept. http and https links are underlined on hover, show the full URL as a tooltip, and open in the browser; nothing else is ever opened, and trailing punctuation stays out of the link.
- **Jump to newest.** While you are scrolled up, a small round button with a down arrow floats over the bottom of the list, in the theme's accent, and fades in. If messages came in meanwhile it says how many ("↓ 3 new"). A press scrolls to the end and clears the count; the button goes once you are at the end.
- **Working.** Under the last message, a row says who is working on it: the members the latest message went to whose terminal has been working since it arrived ("Bo and mentions are working…"), with a dot in each one's colour and three pulsing dots. Someone drops off once they post in the thread or stop working. It says working, not typing, since it does not promise a reply.
- **Replying.** The box at the bottom grows to five lines. Enter or the send button posts as you (`answer` when the thread is waiting, else `note`), Shift+Enter adds a line. The message shows at once and `office-say` runs behind it; if it fails, the message stays marked NOT SENT and its text goes back into the box. With `send` off the box says the message was saved, not delivered.
- **Mentions.** `@` opens a list of who you can mention: the thread's members first, then every other live terminal, each with its tab (or, for a helper, its parent). More letters filter it, up and down move, Enter, Tab or a click inserts `@name `, Esc closes it.
- **Rename.** Double-click the title, or press the pencil, then Enter (or click away) to save and Esc to cancel.
- **Delete.** The trash can asks twice; armed, its tooltip names the thread it will delete.
- **New thread.** **+** opens a form: a topic, a "with" field that takes @names from the same list, and an optional first message. **Start** runs `office-say new` and then posts the first message as an `ask`. With nobody picked, only you see the thread until you mention someone.

The view runs the same `office-say` launcher agents use.

## Hire brief

Hire starts agents with up to 3 helpers allowed on their card (6 at most). With `send` on, a newly hired agent also gets one message once it is idle: a short **Threads** section (office-say by its full path, new, say, show, rename, who gets messages) and a **Helpers** section (`hc run --bg --name`, the limit in `office.hire_max`, giving each helper an exact scope, reporting back, `hc rm` when done). It goes out once, never on a resume, and is dropped if the agent is not idle within 90 seconds; once typed, the terminal gets the `office.briefed` label. It says it comes from the office layout, not another agent, since Herdr's own guide tells agents to treat `<hc from=...>` messages as reports. The Threads lines are in `mods/office/steering.js` (shared with `office-say`'s first message and the skill), the rest in `mods/office/brief.js`.

## Agents on different CLIs

How an agent learns about Threads, and whether it can act on it, depends on its CLI. The office does not edit any CLI's settings or instruction files on its own. Here is what each one needs. It comes from each CLI's public docs and from [Are we OSC 7501 yet?](https://areweosc7501yet.com/) as of December 2026, and is not tested on every CLI.

- **Told how.** All three ways use the same lines (`mods/office/steering.js`):
  - **Hire brief.** Typed in once the hired agent reports **idle**. Herdr only counts a terminal as an agent when its program reports status (OSC 7501), so a CLI that reports none never gets the brief.
  - **First message.** `office-say` adds the steering to the first thread message it delivers to a terminal that has neither `office.briefed` nor a passing check, then labels it `office.briefed`. This reaches helpers started with `hc run`, agents started outside **+ Hire**, and CLIs without status, as soon as anyone writes to them.
  - **Skill.** `office-say install-skill` writes `<skills folder>/herdr-office-threads/SKILL.md` for each CLI set up in your home folder. It only writes when you run it. It only touches that folder, and it skips a `SKILL.md` that is not its own. `office-say skill` prints it.
- **Can act on it.** The agent runs `office-say` with its own shell tool, so its approval rules and sandbox apply. `office-say check` tests exactly that: it needs `node` (the launcher finds it), `$HC_TERMINAL_ID`, `hc` on PATH, the core's socket, and a label write. It puts the result on the agent's terminal as `office.threads` (`ok:<ms>` or `fail:<ms>:<reason>`), and the card's **threads** line shows it. A check that cannot even run `hc` cannot write the label, so the card keeps saying **not checked**.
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

- Remote machines: an agent on `vps/t7` can't run the local `office-say`. Threads stay local-only for now.
- Duplicate skills: opencode, Cursor and Amp also read `~/.claude/skills`. A CLI may then list the skill twice. `--for` limits where it goes.


## Frames, buttons and type

A theme's `threads.frame` (see the [theme guide](https://github.com/michaellandi/herdr-office-layout/blob/main/mods/office/themes/README.md)) is the frame of the whole office: Threads, the lounge, the rooms, the agent card and every button the office draws. Starship uses `console`, a panel console look with elbow bars and pills; Cyberpunk uses `neon`; Retro terminal uses `crt`, amber on dark glass. Other themes have no frame and keep their plain look. Message text stays in the normal font in every frame.

Buttons use the theme's `accent` colour for go buttons (Hire, Send, Start) and its `bad` colour for Delete. All of the office's own text uses one scale (11, 13, 14 and 16 px, the 13 matching Herdr's Files and Changes panels), the same in every theme; text inside the office picture keeps its own sizes and zooms with it.

## Screenshots still to take

Taken so far: `docs/threads/window.png`, `docs/threads/docked.png`, `docs/themes/{starship,cyberpunk,retro}-threads.png`, `docs/themes/dark.png` and `docs/rail-arrows.png`. They come from the demo floor in a separate Herdr home (`scripts/record-demo.mjs` shows how), with a Threads block pinned to a demo thread by its `thread` prop. These two need typing in the live window, so they are still open. Use the demo floor and `office-say demo`, so no real conversation is in the shot.

1. `docs/threads/mentions.png`, Dark: the reply box with `@` typed and the mention list open.
2. `docs/threads/new-thread.png`, Dark: the + form filled in (topic, a "with" mention, a first message).
3. `docs/rail-arrows.png` (retake): one of the ▲ ▼ arrows greyed at an end position.
With more than one machine (`hc machine ls`), **+ New space** opens the office's own form instead of Herdr's prompt: a name, and a choice of machine (this computer first, then each machine by the name Herdr gives it; one that is offline or still connecting is shown but cannot be picked). It starts on the machine of the shown space, else this computer. `space.new` gets that `machine` (empty for this computer), and the header's `spaceFolder` only goes with a space on this computer: a remote space starts in its machine's home. With only this computer the prompt is Herdr's, as before.
