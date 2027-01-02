# Herdr Office UX guide

One page for anyone building or changing a screen in the office. It comes from what the person pushed back on in review, plus the patterns the office already has. Read it before you draw anything, and answer the checklist at the end in the PR.

## Principles

**Show state, do not explain it.** A control says what it is and what it is set to, and nothing else needs to. A paragraph under a switch that repeats what the switch shows is noise, and a row of text that restates the badge next to it is the same noise. If the meaning is not obvious from the control, fix the label, then add a tooltip. Prose is the last resort.

**Drop labels that repeat what is already on screen.** A label earns its place by telling the person something the screen does not. The rail's "local / api" beside the filter repeats the space menu and Herdr's own tab, so it goes. Before adding a name, a path or a count, look for where it is already shown.

**No dead space.** Empty rows, a title row that repeats a picker and a gap above a button are space the person pays for and gets nothing from. A surface sizes to its content, and anything that is empty is not drawn.

**No internal ids in the UI.** Terminal addresses (t5), thread ids and the like mean nothing to the person. Show names, and show an id only when it is the thing they act on, such as one to copy into a command.

**One line per header.** A header holds one row: where you are, and what you can do here. Do not repeat the desk picker in a title, and do not let a header wrap onto three lines. If it does not fit, drop the least useful item, not the type size.

**One accent action per surface.** A card, a dialog or a lane has one go-style button, and it is the thing most people come to do. Everything else is a plain key or a menu item. Two accents mean neither is the main one.

**Controls show their state and their meaning.** "Pause" with nothing beside it does not say whether it is paused. "in progress − 1 +" reads as a status, not a limit you can change. Name the state ("Paused", "Resume") and make a stepper look like a stepper, with its label saying what it counts.

**No redundant actions.** Do not put a button beside a choice that does the same thing, and do not put two shortcuts one slip apart (Enter and Shift+Enter next to a send key). If two paths reach the same result, keep one.

**No arbitrary limits in the UI.** A box that accepts 1 to 5 needs a reason you could say out loud. If the limit is only there to keep the layout tidy, let the layout scroll or wrap and remove the limit.

**No setting without a reason.** Every new setting is a permanent choice the person has to understand. Prefer a sensible default and a way to change it later only when someone has asked.

**Use the person's words.** Name things as the person says them. "File" is not a type of artifact the person thinks in; "+ Hire here" on an agent's card reads as "hire a helper for this agent", which is not what it does. If a label can be read two ways, it will be, so rename it or drop it.

**A view is a view.** A board, a long list or a form that needs room gets its own view or window, not a crammed section of a card. A card shows a summary and a way in.

**Make a value editable where it is shown, or drop it.** If a value is chosen when something is created, the person can change it afterwards in the same place they see it. If that is not worth building, remove the field (Hire's Tab field went that way) instead of leaving it settable once.

**Mockup first.** For anything the person will see, make two or three options as quick HTML mockups or shots before any code, and let the person pick. Building the first idea and then reworking it costs more than a mockup.

**Reuse before inventing.** The office has the parts below. A new screen that needs a key, a menu, a frame or a title starts from one of them. A mismatch in a border, a key style or a title is a bug, and the person will see it in seconds.

**Every UI change says what it removes.** Adding a row should retire a row, a paragraph or a setting. The PR says which.

## Patterns and what to reuse

| Need | Reuse | Where |
| --- | --- | --- |
| A button that matches every theme | `skinKey`, with `wideKey` for a card key and `smallKey` for a key inside a picker row | draw.js |
| The to-dos' key, with go, danger and tip options | `officeKey` (on the to-dos branch until it lands; export it before a third file needs it) | todoui.js |
| An icon key with a tooltip on the rail or header | `railIconKey` | draw.js |
| A dropdown under a button, flipping above when short | `dropdownAt` for the position, `drawTeam` for the row style | dropdown.js, draw.js |
| A themed frame (console, neon, CRT) around a panel | `frameBox`, `cardFrame`, `threadsFrameView` | draw.js |
| A card or lane title that matches the thread cards | `threadTitle` | draw.js |
| A pick one of a few words (Off, Family, Space, Anyone) | `choices` | draw.js |
| A Settings row: a number, a choice, a switch | `numberRow`, `choiceRow`, `switchRow` | draw.js |
| A space or desk picker | `intoRow`, `spaceChips` | draw.js |
| Tabs in a dialog | `hireTabs` as the model | draw.js |
| A small count stepper | `stepper` (to-dos branch) | todoui.js |
| Sizes and type | `ts("xs")`, `ts("sm")`, `ts("lg")` and the theme's `C` colours; never a fixed size or a hex | draw.js |

Rooms, lanes and cards share one border and one radius. A new surface takes them from a room or a thread card, not from its own constants.

## Review checklist

Answer each in the PR description.

1. Rows and controls before and after: how many on this surface, and which did you remove?
2. What could go? Name one paragraph, label, setting or button that is not needed, even if you keep it.
3. Which helper did each key, menu, title and frame come from? If something is new, why did none fit?
4. Does every control show its state without reading the text around it?
5. Is there one accent action, and one header row?
6. Does every label use a word the person uses, and can any be read two ways?
7. Is each limit one you can justify to the person, and is each setting asked for?
8. Did you look at it in two themes, one of them a framed one (Starship, Cyberpunk or Retro terminal), at a narrow and a normal width?
9. If the change touches a themed surface (messages, cards, lanes, keys), did you compare it with the current build in every framed theme, and did anything that had a frame or a border lose it?
