# Research: making Herdr easier for orchestrators

Status: research for discussion. Nothing here is built.

## The question

An orchestrator is an agent that splits a job, hands the parts to helper agents, follows their progress and merges what they send back. Herdr can already run such a floor, but two things make it harder than it should be. The first is how agents talk to each other: today a message is text pasted into another agent's terminal, and a result is whatever the helper chooses to type back or leave on its screen. The second is how an orchestrator works with Herdr itself: what it can learn about the floor, and what it can change, without reading screens. This document looks at what Herdr has today, at how other coding-agent tools solve the same problem, and at what we could build, in the office and in Herdr.

## What Herdr gives an orchestrator today

Herdr Core (`hc` 0.1.23 on this machine) is a good foundation. An orchestrator starts a helper with `hc run --bg --name <name> <agent> "<task>"`, and the new terminal records its starter as `parent` and ends with it unless started with `--outlive-parent`. Templates in `~/.config/herdr-core/templates/` give named roles with a fixed command and instructions, though none exist here yet. `hc send` pastes a message and presses Enter, waits for a person's unfinished draft, can be held back with `--if idle|working`, and `--wait` follows the turn it started. Messages arrive tagged `<hc from="t7 review">…</hc>`, and a `reach="hc send t3 when done or stuck"` attribute tells the recipient how to answer.

Waiting is the strongest part. Status comes from the agent itself over a terminal escape code (idle, working, done, blocked, error), never guessed from screen text. `hc wait --children all` sleeps until no helper is working, and `hc wait --children any` returns on the next helper's news or a message, so an orchestrator never has to poll. Herdr also tells a parent on its own when a helper cannot report because it blocked, errored or exited. `hc events` streams every change (created, status, turn, title, labels, exit) as JSON, filtered by terminal, by children of a terminal, or by label. Labels (`hc label <t> key=value`) are small key-value tags on a terminal that every client sees and that survive restarts; the office already uses them for its hire and talk switches.

There is one more piece that nothing uses yet. The core keeps **shared documents**: named JSON values of up to 1 MiB, each with a version number. A write only succeeds if the version still matches, which makes it safe for two agents writing the same document at once. Every write is saved atomically and sent to subscribers as an event, documents can be read and written on other machines, and `hc events --doc <name>` (or a name prefix ending in `*`) follows them. This is exactly the shape of a shared task list or a mailbox. The catch is that there is no `hc doc` command: agents can only reach documents through the raw protocol (`hc connect`, then a `doc.get` or `doc.set` request), which no agent will do unprompted.

## Where it is thin

Results have no shape. A helper's answer is free text in the parent's input, or a file path the parent was told to expect. Nothing marks a task as succeeded or failed, and nothing carries a summary, a list of changed files or a link to a pull request in a form the orchestrator or the office can read. The `hc --skill` guide works around this by telling helpers to write long answers to a file and send the path.

There is no task list. The orchestrator keeps the plan in its own context, so when it is compacted or restarted the plan is gone, and the person cannot see it. Helpers cannot pick up the next piece of work on their own or see what their siblings are doing.

Messages are not recorded. `hc events` reports state changes, not sends, so neither the person nor the office can see who told whom what. The office's permissions plan ran into this: it can show who may talk, but not who did.

Nothing keeps two helpers off the same files. Each helper works wherever it was started, usually the same checkout, and nothing in Herdr warns when two of them edit one file.

Agents learn all of this from a long guide. `hc --skill` is thorough, but an orchestrator has to read and follow many rules (one wait per tool call, never loop, report on done or stuck) to use it well, and a helper that forgets to report leaves its parent waiting for the timeout.

## How other tools solve it

The tools below were checked against their own documentation in December 2026. Some are experimental, and their details may change.

Claude Code's [agent teams](https://code.claude.com/docs/en/agent-teams) (experimental, behind `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`) are the closest to what an orchestrator here needs. A team lead creates tasks in a shared list on disk; tasks have states (pending, in progress, completed) and dependencies, teammates claim the next unblocked one under a file lock, and blocked tasks become available when what they wait on completes. Each teammate has a mailbox, a JSON file whose messages are checked against a schema when read. A teammate that goes idle tells the lead on its own, with its final answer, and hooks such as `TeammateIdle` and `TaskCompleted` can refuse with feedback, which works as a quality gate. Claude's [cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging) delivers messages between tool calls, or starts a turn if the receiver is idle, and each receiver can hold or refuse what arrives. For one-shot runs, `--json-schema` returns a final answer checked against a schema.

OpenAI Codex has [subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) that return summaries to a parent, which waits for all of them before answering, and its docs warn that parallel agents writing code can conflict. Its [non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode) streams JSON events (`turn.started`, `turn.completed`, `turn.failed`) and can force the final answer to match a schema. The [Agents SDK](https://openai.github.io/openai-agents-python/handoffs/) models a handoff as a tool call carrying a checked payload, but only within one process.

[MCP Agent Mail](https://github.com/Dicklesworthstone/mcp_agent_mail_rust) is a mailbox server for coding agents. Agents register under names and exchange threaded markdown messages, which can ask for an acknowledgement. Agents also take advisory reservations on file patterns, exclusive or shared and with an expiry time, and a pre-commit hook refuses commits that touch files someone else has reserved. A text UI and a web page let a person watch and step in.

Steve Yegge's [Beads](https://github.com/steveyegge/beads) is an issue tracker built for agents: `bd ready` lists work whose dependencies are done, `bd update --claim` claims an issue so no one else takes it, and every command can answer in JSON. His [Gas Town](https://github.com/steveyegge/gastown) runs a coordinator, called the Mayor, over many workers in tmux sessions and git worktrees. The Mayor puts a work item on a worker's own queue, the worker runs `gt done` to hand its result to a merge-queue agent, and `gt escalate` raises a blocked worker by severity. Watchdog agents look for stuck workers, and a dashboard shows stalled agents and dead sessions. Messages reach agents through Claude Code hooks, or are typed in after startup for agents without hooks.

Google's [A2A protocol](https://a2a-protocol.org/latest/specification/) is a network standard rather than a local tool, but its task model is the clearest statement of what a result should look like. A task moves through submitted, working, input required (the agent needs an answer), and ends completed, failed, canceled or rejected. Results are typed artifacts (text, files or data), progress comes by polling, a stream of updates or a webhook, and an agent card says what an agent can do.

The parallel runners keep agents apart rather than having them talk. [claude-squad](https://github.com/smtg-ai/claude-squad) gives each agent its own tmux session and git worktree and documents no messaging between them. [Conductor](https://www.conductor.build/docs/api) gives each task its own workspace (a branch and working tree), and its HTTP API reports each session as idle, working or errored; its own recipe for a coordinator is to send a complete brief, check status every 15 seconds, and only treat idle as done once working has been seen. [Vibe Kanban](https://github.com/BloopAI/vibe-kanban), which is being retired, ran agents from kanban cards with blocking links between them, and exposed starting work and reading its result as MCP tools.

## The patterns that recur

Five ideas show up again and again, and Herdr already has a start on most of them.

The first is a status channel kept apart from the conversation: explicit working, done, failed and needs-input states that a coordinator reads instead of inferring from screen text. A2A, Conductor, Codex and Claude all have one. Herdr has this already, and its status reports are one of its strengths.

The second is pushing completion to the coordinator instead of making it poll: Claude's idle notices and hooks, A2A webhooks, Gas Town's `gt done`. Herdr has this too, in `hc wait --children` and its automatic notes to a parent.

The third is a result with a shape: a final state and a summary, checked against a schema. Claude's `--json-schema`, Codex's `--output-schema`, A2A artifacts and the Agents SDK's typed handoffs all do this. Herdr has nothing here.

The fourth is a shared task list with dependencies and safe claiming: Claude's team task list, Beads, Gas Town's queues, Vibe Kanban's blocking links. Herdr has nothing here either, but its shared documents, with their version check, are the right building block.

The fifth is isolation, plus a way to reserve files when agents do share a checkout: a worktree per agent in claude-squad, Conductor, Vibe Kanban and Gas Town, and file reservations with a commit guard in Agent Mail. Herdr runs each terminal wherever it was started, and has no reservations.

## What we could build

The ideas below split into what the office can do alone, using Herdr as it is, and what needs a change in Herdr itself. Everything in the office half rests on shared documents and labels, so it works for every agent CLI rather than one.

### In the office, with Herdr as it is

The most useful single step is a **result report**. A helper finishing its work would write one small JSON document, named after its own terminal, with a state (`done`, `failed` or `blocked`), a one-line summary, and optional fields for changed files, a pull request link or a file with the long answer. The parent then reads one document instead of a screen, and the office can show the state and summary at the helper's desk and on the parent's card. Writing it has to be one command an agent can remember, so this needs a small script shipped with the office (for example `office-report done "Fixed the flaky login test" --pr 123`) that wraps the raw `doc.set` request. Agents would learn it from a line in their instructions or from an hc template, and a helper that forgets still falls back to today's behaviour.

The second step is a **floor plan**: a shared task list, one document per orchestrator, holding the tasks it planned, who has each, their dependencies and their states. The orchestrator writes it with the same script (`office-plan add`, `assign`, `done`), helpers can mark their own task done, and the version check keeps two writers from losing each other's changes. The office would draw it, for example as a small board on the orchestrator's card or as cards on the rug of its room, so the person can see the plan, and the plan survives the orchestrator being compacted or restarted because it no longer lives only in its context.

The third is **orchestrator templates**: a coordinator and a worker template in `~/.config/herdr-core/templates/`, written for the office, that carry the rules agents currently have to read in `hc --skill` (brief helpers completely, wait with `--children`, report through the result document when done or stuck). Herdr already supports templates, and they are the cheapest way to make every helper report consistently. The office's **+ Hire** dialog could offer them.

The fourth is **worktrees per helper**, as an option when hiring: start the helper in a fresh `git worktree` of the parent's repository, so two helpers never edit one checkout. Herdr already ships a New worktree flow for spaces (with a `worktrees.directory` setting), so this could reuse its folder convention. File reservations, as Agent Mail does them, could come later as one more shared document if helpers do need to share a checkout.

### In Herdr, as proposals to its maintainers

The office half works without these, but each one would make it simpler and more reliable for everyone, not only the office.

An `hc doc` command (`get`, `set`, `watch`) would let any agent use shared documents directly, and would remove the need for the office's script. It is a thin wrapper over requests the core already supports.

Recording sends in `hc events` (who sent what to whom, maybe without the text) would let the person and the office see conversations, and would complete the permissions plan, which today can only show who may talk.

A structured result on `hc wait` would return the helper's final state and summary along with its status, so a parent gets the result in the same call that tells it the helper stopped.

An optional policy hook for `hc run` and `hc send`, already raised in [agent-hire-and-talk.md](agent-hire-and-talk.md), would let a label actually block an agent from starting helpers or messaging others, instead of only being watched.

## Prototype: conversations

A first cut of the conversation idea is on the `orchestration-research` branch. A conversation is one shared document, `office.thread.<id>`, holding a topic, its members and an ordered list of messages; each message has a sender, a time, the text and a kind (`ask`, `question`, `answer`, `status`, `note`, or `result`, which closes it as done, failed or blocked). The core cannot list documents, so `office.threads` keeps the list of ids. `mods/office/src/threads.js` holds the format, and `mods/office/mcp/office-say.mjs` is the command agents and people use:

```sh
office-say new "Fix the flaky login test" --to t7     # prints the new id
office-say say th-abc12 question "Which branch?"      # adds a message, and hc sends it to the other members
office-say say th-abc12 result "Fixed" --state done --link https://github.com/example/pull/1
office-say show [th-abc12]                            # the list, or one conversation
office-say demo | demo-clear                          # three made-up conversations, or remove them
```

Every write goes through the version check and retries on a conflict, so two agents writing at once both land. The sender is the calling terminal (`$HC_TERMINAL_ID`). Delivery is `hc send` to each other member that is a live terminal, with a line telling the recipient how to reply, so any agent CLI can take part; the document is the record. The rail shows a **Threads** button once any conversation exists, with the number still going, and it opens a dialog with every conversation on the left and the chosen one on the right as a chat: each speaker drawn as their desk's person, and each message tagged with its kind. The rail reads the documents every four seconds. On the demo floor only the made-up `demo-` conversations show.

Not done yet: the view does not scroll to the newest message, there is no way to write from the dialog, the floor does not show who is talking to whom, nothing cleans up old conversations, and agents only use it if their instructions or a template tell them to.

## Recommendation

Start with the result report and the two templates. Together they fix the most painful gap, results with no shape and helpers that forget to report, with a small script, two template files and a little drawing on the floor, and they need nothing from Herdr. Build the floor plan next, once we have seen how agents actually use the report, since it reuses the same script and document conventions. Hold worktrees until two helpers editing one checkout becomes a real problem, and raise `hc doc` and recorded sends with the Herdr maintainers in parallel, since both would let us drop code later.

## Open questions

1. Should results and plans live in shared documents, which every client and machine can see, or in files in the repository, which agents already know how to read and git already tracks? Documents give versioning and events for free; files are easier to inspect and survive a core reset.
2. Who writes the plan: only the orchestrator, or also its helpers (marking their own task done, adding a follow-up they found)? Letting helpers write is closer to Claude's teams and Beads, but it means more writers and more chances to conflict.
3. How much should the office enforce? A helper that never writes its report could be flagged at its desk after it stops, or its parent could be told. Flagging is safe; telling the parent types into a real agent and needs the `send` prop.
4. Is there appetite upstream for `hc doc` and recorded sends? If the Herdr maintainers would take them, the office's script becomes a stopgap rather than a fixture.
