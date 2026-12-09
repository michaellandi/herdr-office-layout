# Herdr Office: the details

The short version is in the [README](../README.md). This is everything it leaves out.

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

Click a person or a desk to focus their terminal; double-click to open their card (it opens by itself for someone who needs you, and follows your clicks while it is open). Click empty floor, or anywhere outside the card, to close it. The card shows the person's name (with **Rename**: Herdr's own prompt, filled in with the current name, stored as the pane's name, so the floor, the card, the pane header and every other client and layout use it; an empty name gives the cast name back, and the cast name still matches in the filter), status and for how long, time on shift, tab (with **Rename**), branch, uncommitted counts, context percent and model when the status line has one.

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
- The rail has the filter (name, program, tab, space, status, branch or directory name), **+ Hire**, **Standup**, the current notice, **Files** and **Changes**, and two arrows (▲ ▼) at the far right. Type a status (needs you, working, idle, done) in the filter to show only those people.
- **Files** and **Changes** open Herdr's own panels in a column at the right of the window, from under the header to the bottom; press the lit one again to close it. They follow the focused terminal's folder, as in Herdr's main layout. On macOS Herdr needs Full Disk Access to read protected folders such as Desktop, Documents and Downloads; without it the panels show "No files" and "Not a git repository" there. When that happens the Files and Changes buttons give way to a warning, **Herdr can't read** and the folder's name, and an open panel is put away. A click on the warning opens a dialog with the steps (turn on Herdr in System Settings, Privacy & Security, Full Disk Access, then restart Herdr) and a button for each. The buttons come back within half a minute of Herdr getting access. A copy of the layout from before this column has no buttons; copy `layouts/office.json` again to get them.
- **+ Hire** starts a new tab: a plain **Terminal** (so you pick the directory), or any installed agent. Optional fields name the tab and the agent (the agent name is set on its pane once the tab appears, as the card's Rename would). The agent list is cached, so the dialog opens at once.
- **Exit agent**, at the bottom of an agent's card, is the other end of Hire: it closes the agent's pane, which ends its program. It asks first, on the card, and says if the agent is working, has uncommitted changes (they stay on disk) or has helpers (they end with it, unless started with `--outlive-parent`). If it is the last pane in its space, the card says the space closes too and the button reads **Exit and close the space**: Herdr won't close a space from `pane.close` without confirming, so the office closes it with `space.close` after your second press.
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

The plan behind this, including blocking through each agent CLI's own tool permissions and a possible Herdr-side gate, is in [plans/agent-hire-and-talk.md](plans/agent-hire-and-talk.md).

## What this version does not do

- No shepherd mode, single-cubicle zoom, news slabs or escalation toasts (Herdr already toasts when an agent needs you).
- "Unsure" is only for a status outside working / blocked / done / idle, which today's app does not report.
- Looks repeat after seven agents; the tab name, or a name you give them (card **Rename**, or the Hire dialog), tells them apart.
- Tabs an agent opens with `tab.new` are separate desks with no link back to it. Only `hc run` helpers are linked.

## Threads dialog

The rail's **Threads** button is always shown, right after Standup. In the dialog, the box under a thread posts as you with `office-say say <id> <kind> "<text>" --from you`: kind `answer` when the thread is waiting, else `note`. Enter or **Send** sends. The trash-can delete button asks twice (it turns red, with the tooltip "Press again to delete for good") and then runs `office-say rm <id>`. When `send` is off, the commands run with `--quiet`: the message is in the thread but no agent is typed to. The dialog runs office-say through `sh`, which looks for `node` on PATH and then in nvm, Homebrew, `/usr/local/bin`, `~/.local/bin` and Volta, and reads the script from `<app home>/mods/office/office-say.mjs`. A thread opens scrolled to its newest message and follows new ones unless you have scrolled up. The list refreshes right after each action and otherwise every four seconds.

The Threads view is a Herdr window (key `office-threads`), so it can be dragged by any part that is not a control and it remembers where it was dropped. Herdr has no resize option, so a grip in the bottom-right corner does it: dragging shows an outline and the new size, and on release the view saves the size (kept from 560 × 360 up to 1800 × 1200, since a mod cannot read the Herdr window's size) and reopens the same key at it. An outline larger than the current window is clipped to it, so the readout is the reliable guide when growing.

### Docked Threads

`layouts/office.json` has a column `threads-dock` as the first child of the `office-main` row, before `office-body` (hidden at the start, 400 px, min 300, max 800, padding [10,10]), holding the `threads` block (`{"mod": "office", "props": {"role": "threads", "docked": true}}`). The row's existing divider sits between it and the floor, so it drags. The rail's Threads button shows or hides that column and is lit while it is visible. It is independent of the right-hand `panel` (Files and Changes, as before), so all three can be open at once. Without the column the button opens the floating window as before. The docked view is narrow, so it draws one panel at a time: the list, then a press opens the thread full width with a ← back arrow, the reply box, the trash-can delete button and the scroll to the newest message. The pop-out button hides the column and opens the floating window; the window's dock button (shown only when the layout has the column) closes it and shows the column. The docked view and the window are separate views, so the chosen thread is shared as `office.threadChosen`, and the thread open in the docked view as `office.threadDockedOn`. To add it to an installed layout, insert the `threads-dock` column first in `office-main`'s children.

In the Threads reply box, an `@` before the cursor opens a list above the box of the people you can mention: the thread's members first, then every other live terminal, each with its address dimmed. More letters filter it, up and down move, Enter, Tab or a click inserts `@name ` and Esc closes it. Message text keeps its line breaks and blank lines, and lines starting with `- ` or `* ` draw as bullets and `1.` or `(1)` as numbered items.
The reply box is a multi-line text area that grows to five lines. Enter sends (or picks from the @ list when it is open) and Shift+Enter adds a new line.

A **+** button at the top of the Threads view (window and docked) opens a form in place of the list: a topic, a "with" field that takes @names from the same list as the reply box, and an optional first message. **Start** runs `office-say new "<topic>" --from you --to <each picked>` and then, if there is a first message, `office-say say <id> ask "<message>" --from you` (with `--quiet` when `send` is off), then opens the new thread. An empty topic is refused. With nobody picked, only the person sees the thread until they @mention someone. The owner is "you", so replies are read in the view, not typed into a terminal.

A message the person sends is shown at once, added locally until the four-second poll catches up, and the view scrolls to it: the scroll request is repeated every 150 ms until the last message is really in view.
Sending is immediate: the box clears, the message appears and is scrolled to in the same frame, and office-say runs behind it. If it fails the message stays, marked NOT SENT, and its text goes back into the box.
http and https links in a message (its text and its links field) are drawn as links: the done colour, underlined while hovered, the full URL as the tooltip. A click opens the link with `open` (macOS), `xdg-open` (Linux) or `rundll32 url.dll,FileProtocolHandler` (Windows). Only http and https are ever opened, and trailing punctuation (. , ; : ! ? and an unmatched closing bracket) is left out of the link. The logic is in `mods/office/links.js`.
Rename a thread from its header: double-click the title or press the pencil, type, then Enter (or click away) to save and Esc to cancel. The new title shows at once, and `office-say rename <id> "<topic>" --from you` writes it and posts a "you renamed the thread to …" note (with `--quiet` when `send` is off).
