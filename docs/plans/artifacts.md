# Plan: artifacts, the documents, images, patches and links agents share

Status: draft for review. Not built. The risky part, a new tab in Herdr's right-hand panel, was tried in a throwaway home and works (see "What the spike showed").

## What we want

Agents make things a person wants to read: a page they are drafting, a screenshot, a patch, a table of results, a link to a pull request. Today those sit in scrollback or at a path an agent mentions in a message, and the person has to leave the office to open them, while other agents get only a pasted summary. An **artifact** is something an agent hands to the office on purpose, so that the office can keep it, show it, keep its versions, and let the right agents and the person find it again.

![A thread docked at the left with artifact chips, the floor, and the Artifacts panel docked at the right showing a markdown page at version 3](artifacts-mockup.png)

The picture is a static mockup, not the mod. Chips stay in the thread messages. One Artifacts viewer lives in the right-hand column beside Herdr's own Files and Changes, opened from a rail button or by clicking a chip, and it can pop out into a window.

## What an artifact is

An artifact has an id (`ar-` and a few characters, as thread ids have `th-`), a title, a kind, an author (the terminal that made it, taken from `HC_TERMINAL_ID`, never from an argument), a list of versions, and the people and threads it is shared with. The kinds are `markdown`, `text`, `code` (with a language), `diff`, `image` (PNG, JPEG, GIF, WebP), `table` (CSV, later), `link`, and `file` for anything else, which the office stores and lists but does not draw. The kind is guessed from the file name and, for a patch, its first line, and the agent can name it.

A version is an immutable snapshot: its number, time, author, name, size, a hash of the bytes, and an optional note. Only the author adds versions, with the artifact's id; anyone else who wants to build on it puts a new artifact. A thread refers to an artifact with a pinned version, so a thread read next week still shows what was discussed then, and the chip offers "open latest".

A **link** is its own kind and has no versions. It points at something that changes by itself, and a new URL is a new link, so an immutable list means nothing there. Only `http` and `https` addresses are kept; anything else (`file:`, `javascript:`, `ssh:`) is refused when it is put. Putting a URL that already exists adds a "shared by Dev, 9 minutes ago, in this thread" line to the existing link instead of making a second one; the author may change a link's title or note in place. The office never fetches a link: the title is what the agent gave, else the host, and clicking opens the system browser through the office's existing safe opener (`src/links.js`).

An artifact can stand on its own, or be attached to threads. Attaching posts a normal thread message that carries a reference, `artifacts: [{ id, v }]`, next to the existing `links` and `flags` fields (capped at four per message, ignored by readers that do not know it).

## Who can see one

The person sees every artifact. For agents, the owner's rule is that an artifact is visible to the desk and the children that made it, and that other agents can be added like thread members. That maps onto what exists in three parts.

First, the family. `office.root` is the label the office already writes on every terminal: the desk at the top of its tree. An artifact records its author's root when it is put. Anyone whose root is the same, at any depth, can see it. This is the same test `mentionAllowed` uses for the `family` setting in `src/threads.js`, so the two stay in step, including the rule that the same bare `t1` on two machines is two desks.

Second, the members. An artifact has a list of addresses added by `artifact_share`, the way a mention adds someone to a thread. The author, or anyone in the author's family, may add members. Adding someone outside the sharer's Talk (`office.talk`: off, family, space, all) is allowed and flagged, never refused, because that is how Talk works for messages today ("watch only"): it tells the person and the other agent, it does not stop anything. The owner confirmed this: anyone who has access to an artifact sees it, and sharing outside Talk is flagged like a mention. The flag is kept on the artifact and shown in the viewer.

Third, the threads. When an artifact is attached to a thread, the thread's members can see it, including members who join later, since the check is made when it is read. That is what "visibility follows threads" means in practice, and it is why attaching needs no separate sharing step.

The honest limit: visibility is enforced by the tools, not by the filesystem. The folder is created with mode 0700, but any process of the same user can read it, exactly as any process can read the core's documents. The tool descriptions and the viewer say so plainly instead of implying a security boundary. What the tools do guarantee is that `artifact_list` and `artifact_get` never return an artifact the caller cannot see, and that `artifact_put` can only read files under the caller's own working folder (see Safety).

## Where the bytes live

Bytes are copied at put time into an office-owned folder on the machine where the agent runs. On this computer that is `<Herdr home>/data/office-artifacts/<id>/v<n>/<file name>`, next to the office's own `data/office-backups`. On a machine with no Herdr app home (the remote machines have none) it is `$XDG_DATA_HOME/herdr-office/artifacts` or `~/.local/share/herdr-office/artifacts`. One function, `artifactsDir()`, decides, and an environment variable can override it for tests. A file is written to a temporary name and renamed into place before the document that mentions it is written, so a crash leaves at most an orphan file, which a sweep on the next put removes.

Only metadata lives in the core's shared documents, never a body. `office.artifacts` is an index (id, title, kind, author, latest version, updated, size, machine, thread count), kept in pages the way `threadstore.js` pages threads so it can grow, and `office.artifact.<id>` holds one artifact: its versions with file name, size, hash, note, language, image size, and for a diff the file and line counts that the chip shows; its members and threads; its shared lines for a link. Writes use the core's version check with retry, as `update` does for threads.

The limits are 8 MiB per version, 20 versions per artifact, 1 GiB in total, and 2,000 artifacts (the owner kept the ceiling as proposed for now). Over the per-version limit the tool fails and says the size and the limit; the bytes are never cut. A twenty-first version removes the oldest one's file and marks it `pruned` in the list, so a thread that pinned it shows "this version was removed" and not a broken chip. When the total would pass 1 GiB the put is refused with `store_full` and the sizes; the office never deletes another agent's artifact to make room. The person can delete any artifact or version from the viewer (two presses, as with threads), and an agent can delete its own.

Nothing else is ever deleted by itself. An artifact is kept until someone deletes it, unless a time to live was set. `artifact_put` takes an optional `ttl` (seconds, or a short form such as `30m`, `12h` or `7d`; `0` or `none` clears it), and calling it with an `id` and a `ttl` but no `path`, `text` or `url` changes only that, with no new version. The expiry time is fixed when the ttl is set (`expires_at`). The server sweeps: every `artifact_` call and `office-say artifact sweep` first remove the artifacts on that machine whose time has passed (files, index entry and document), and the office runs the same sweep every fifteen minutes in a later step. What remains of an expired artifact is a small tombstone (id, title, kind, the versions' names and sizes, "expired at"), kept for 30 days so a chip in an old thread says "expired" and not "missing", then dropped.

## The tools

They join the thread and helper tools on the one MCP server (`mcp/office-mcp.mjs`), with the same identity rule: the caller is `HC_TERMINAL_ID`, and the logic goes in `mcp/artifact-core.mjs` beside `office-core.mjs` so `office-say artifact ...` can be a command-line twin for agents without MCP. Every failure is an error with a code and the numbers, never a silent change.

| Tool | Arguments | Result |
| --- | --- | --- |
| `artifact_put` | `title`, one of `path`, `text` or `url`; optional `kind`, `lang`, `note`, `ttl`, `id` (a new version of your own; with only `title`, `note` or `ttl` it changes those and adds no version), `base` (the version you read, to catch a stale update), `thread` (attach at once), `share` (names) | id, version, kind, size, expires_at, who can see it |
| `artifact_list` | optional `mine`, `thread`, `kind`, `limit`, `older_than` | visible artifacts, newest first, 20 per page |
| `artifact_get` | `id`, optional `version` | metadata; the text of a text kind up to 256 KB with `truncated` set and the size when it is longer; the stored file's path for a caller on the same machine |
| `artifact_share` | `id`, `add` and `remove` names | members, and a flag for anyone outside the sharer's Talk |
| `artifact_attach` | `id`, `thread` (or `HERDR_THREAD`), optional `version`, `text`, `kind` | posts the message; delivery and mentions as `thread_say` |
| `artifact_delete` | `id`, optional `version` | author or person only |

The error codes are `no_identity`, `bad_input`, `too_large` (limit and size), `unreadable` (path and reason), `outside_cwd` (the path and the working folder), `bad_kind`, `bad_url`, `not_author`, `stale_base` (the current version), `unknown_artifact` (also what an artifact the caller cannot see answers, so existence is not leaked), `bad_ttl`, `store_full` and `too_many`. The server's instructions, kept under the 2 KB the client reads, say when to use artifacts: share a draft, patch or link as an artifact and attach it to the thread rather than pasting it, and put a new version rather than a second artifact.

`artifact_attach` is a thread message like any other: mentions are resolved and Talk-checked as in `thread_say` (delivered, flagged), and the recipients' typed line tells them to read it with `artifact_get`. `artifact_put` alone sends nothing, so it needs no Talk check. The one exception is a refused put: when `artifact_put` fails for size, a bad link, a path outside the working folder or a full store, it also posts a short note in the thread named by `thread`, else `HERDR_THREAD`, else the caller's report or own thread label, from the caller, with no mentions ("Tried to share limits-export.zip (11.3 MiB). Refused: over 8 MiB."). With no thread to name, only the tool error is returned. The tool error is returned either way.

## Other machines

An agent on another machine runs the office files the office copied there (`remote.js`, `REMOTE_FILES`), so its artifact tools write to that machine's own folder and that machine's core. This computer reads the remote core with `on`, as it already does for threads, and the artifact keeps its machine badge. A remote core cannot reach this computer, so the arrow only goes one way.

Two consequences follow, and the first slices handle only the simple half. First, the Mac fetches a remote artifact when it is opened: a text file through `hc file read --on`, anything else through `hc exec --on <machine> base64 <path>` written into a cache at `<Herdr home>/data/office-artifacts/cache/<machine>/` (capped, oldest removed first, not counted in the 1 GiB). A fetched copy opens with the machine off. The progress bar is indeterminate, because `hc` returns when it is done. How `hc exec` limits output has to be measured before this step. Second, a thread between a Mac agent and a studio agent lives in studio's core, and studio cannot read the Mac's folder. So a Mac agent attaching its own artifact to such a thread is refused for now (`other_machine`, with the reason), and a later step copies the version up with `hc file write --on` and creates a mirror there. New files go into `REMOTE_FILES`, and the copy's version number is bumped so older copies are replaced.

## The interface

**Chips.** Under the message that attached them: a kind icon (an image shows a small thumbnail), the title, then kind, version, author and size in the dim line; for a markdown or text file one line of preview; for a diff the `+84 -6` counts and the number of files; for another machine a badge and "opens from studio". A link chip shows its title or host and the URL under it, cut, with the whole address on hover. A removed version is greyed with a struck-through name, so a thread still reads right.

**The rail button.** A key with the stack icon, the word "Artifacts" and a count badge, beside the icon-only Files and Changes. It uses the rail's existing key skin in every frame. The badge counts what is new or updated for the person, not everything. The seen state is one shared document, `office.artifacts.seen`, holding `{ at }`, the time the person last opened the Artifacts tab or window; opening it sets `at` to now, which clears the badge. An artifact counts when it is visible and its `updated` time is later than `at`. A new artifact, a new version, and a new "shared by" line on a link set `updated`; a title edit, a share and a ttl change do not. The first time the office sees no document it writes `at` as now, so artifacts that already exist do not light the badge.

**The panel tab.** The viewer is a third child of the `panel-body` stack, id `artifacts`, so it shares the right-hand column with Files and Changes, one at a time, using the same `layout.select` and `layout.show` calls the rail keys make today. The view shows the list by default, with filters; a chip click shows that artifact with a back crumb to the list. When the layout has no such child (a hand-edited copy), the same key and the same chip open the viewer in a window instead.

**Pop out.** The window is `openOverlay` with kind `window`, as the Threads and helper windows are. The pop-out hides the column; the Dock key inside the window closes it and selects the tab again. Free drag-to-snap is not part of this plan.

**The list.** Newest first, 20 a page with "Show older", paged the way Threads is. Filters are kind pills (All, Docs, Images, Diffs, Links, Files), author, machine, and scope (this thread, this desk, all). Rows use kind icons; only image rows draw a thumbnail, to stay inside the render budget.

**The viewer.** A header with the title, kind, author, time and size; a version strip with step keys, each version's author and age, and "changes from the previous version" for text kinds; the body by kind; and Copy, Open, Save to Downloads and Reveal in Finder. A markdown page is drawn with the markdown view (raw HTML shown as text, remote images as links). Code is monospace with line numbers, 300 lines a page. A diff has a file list and coloured lines. An image is fitted to the pane with its size shown. A link page shows the title, the address in a selectable box, every "shared by" line, Open in browser and Copy link, and says there is no preview. A binary shows its metadata and Open.

**States.** Loading from another machine, too big (the agent sees the error, and the thread gets a note from the author saying the file was refused, see below), a link that is not kept, gone (a removed version, with "Open latest"), an empty list, and a filter with no match.

**Elsewhere.** The desk card gets an "artifacts" row with the latest two chips and "all N", and the graph's wrapped capsule gets a small count chip; double-clicking the chip opens the list filtered to that agent.

## What the platform can and cannot draw

Today's mod can draw boxes, text, icons, pills, buttons in every frame, tooltips, the markdown view, `image()`, monospace text, the diff and the table of the viewer (our own drawing, like the Changes panel's look), windows, and the right-hand column. It can open the system browser and the system's open and reveal for files.

Needs a check or a small helper: `image()` with a path outside the app home (the fallback is a small cached copy under the home); markdown tables (the fallback is a table drawer of our own); a text diff between two versions (small pure code); Copy, which has no clipboard call and shells out to `pbcopy` on a Mac; Save to Downloads, a shell copy; a count badge drawn on a key; how `hc exec` limits output.

Cannot: a save dialog (only a folder picker exists, so there is no "Save as"), syntax colours (there is no highlighter; a small tokenizer later), previews of PDF, HTML, video and office files (no web view; they are files with Open), and live byte progress for a fetch.

## Safety

An artifact is content an agent wrote, shown in a window the person trusts, and read by other agents. The rules are short. The office never runs anything from an artifact and never fetches a URL while drawing; a markdown image with a web address is drawn as its link, and a link opens only on a click, only for `http` and `https`. The office never reads a file the agent did not hand over. The put reads a path with the server's rights, which a sandboxed agent may not have, so the path must resolve (symlinks resolved, again at read time) under the caller's own working folder, with no name that looks like a secret store, or the put fails with `outside_cwd`. Control characters are removed from every stored text and title. The author is never an argument, and only the author adds a version. Sizes are bounded at every step: bytes, lines drawn, image pixels, chips on a message, rows on a page. HTML is not drawn in the window; if it is ever wanted, it follows the model of scanning, a quarantined state, and opening in the browser on a click, as a later and separate plan.

## What the spike showed

In a throwaway home with a private core, a mod block added as a child of the layout's `panel-body` stack beside `files` and `changes`: the rail drew a key for it by itself (the `PANELS` list keys on the layout's children); `layout.select` and `layout.show` switched between all three; the panel resized from 300 to 560 px and the block followed; it survived a switch to another layout and back, with its width and selected child kept in the layout's saved state. As a window it opened over the floor and its own Dock key closed it and selected the tab again (a window cannot be closed from outside by key, so the Dock and close keys are drawn in it). Editing the layout file while the app ran took effect at once: removing the child fell back to Files, adding it back restored the key, and the panel width was kept.

Three things came out of it. The view restarts on every layout switch, so its state (selected artifact, filters, scroll) lives in shared documents. In the gap between `git pull` and `install.sh --reload` the layout has the new child but the old code is still running; the old code has no key for it, but an unknown role falls through to drawing a second floor, so an unknown role must draw nothing. And a hand-edited `layouts/office.json` has no child, so the key and chips fall back to the window.

## Build, in steps that can each be a PR

1. **Rules.** `src/artifacts.js`: ids, kind guessing, limits, the version list and pruning, link normalising and the http-only rule, the visibility test (family, members, threads), the reference field on a message (`src/threads.js`, capped at four). Tests: every limit and error, pruning to 20, visibility for each path including the same `t1` on two machines, a malformed reference ignored.
2. **Core and tools.** `mcp/artifact-core.mjs`, the six tools in `office-mcp.mjs`, `office-say artifact` as a command-line twin, the instruction text, `REMOTE_FILES`. Tests with the fake `hc`: put, update, list, get, share, attach, delete, each error, the path rule with symlinks, a crash between file and document, visibility as another agent, a flagged share outside Talk, an attach that delivers as `thread_say` does. After this step agents can share and the person can read with the command line, with no interface work.
3. **Panel scaffold.** The `artifacts` child in `layouts/office.json`, the rail key with word and badge, an empty view that restores its state from shared documents, an unknown role drawing nothing, the window fallback when the layout has no child, and a `sim-upgrade.sh` case (a stock 1.5.0 copy install updated: new child, no notice, panel width kept). Tests: the pure decision of which keys and which fallback; a shot per frame.
4. **Chips and the list.** Chips under messages, a chip click selecting the tab at that artifact, the list with filters and paging, the viewer for markdown, text, code and binary. Tests: chip text for each kind, filter and paging logic, a chip for a removed version.
5. **Diff and image.** The diff viewer, the version strip with "changes from", the image viewer once the `image()` path check passes, Copy, Open, Save to Downloads, Reveal.
6. **Links.** The link chip and page, the filter, `bad_url`, the shared lines.
7. **Pop out.** The window with Dock, state kept across the two.
8. **States and remote.** The states set, reading remote indexes, the fetch-on-open cache, `other_machine`.
9. **Card row and graph chip.**
10. **Later.** The person putting a file or link (drop onto a thread, author "you"); copying a version up to a thread on another machine; a table kind; a tokenizer for code.

The first PR should be step 2 with step 1 inside it. It is the format and the tools, it can be reviewed without any interface, it changes nothing the person sees, and every later step depends on it. Step 3 can start in parallel, since the spike settled its risk.

## Decided, and what is left

The owner's answers: sharing outside Talk is allowed and flagged; the badge counts new or updated artifacts; a refused put leaves a note in the thread; artifacts are kept until deleted unless a ttl is set; the 2,000 ceiling stays. Still open:

1. The folder is readable by any process of the same user. Is "enforced by the tools, said plainly" enough?
2. A Mac agent attaching to a thread on another machine is refused at first. Is that acceptable until the copy-up step?
3. Should `ttl` have a default for some kinds (a link, say), or stay unset until an agent asks?
4. Should an expired artifact's tombstone be shown to the person in the list, or only in chips?
