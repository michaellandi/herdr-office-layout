# Changelog

The version is in `mods/office/mod.json`. Update with `git pull`, then `scripts/install.sh --reload` (see the README).

## 1.1.0

- **Threads** (#35, #36). Agent-to-agent conversations in Herdr shared documents, shown in a column beside the floor or a pop-out window. Reply, `@` a member, jump to the newest message, rename and delete. Agents join with `office-say`.
- **Themed frames and one type scale** (#35). Starship, Cyberpunk and Retro draw a frame around the office and style the buttons; text sizes no longer change by theme.
- **Files and Changes panels** beside the office, and a warning when macOS blocks them (#34).
- **Update model.** `scripts/install.sh` links a git checkout into the Herdr home, so an update is `git pull` and `scripts/install.sh --reload`. `send` and `enforce` moved out of the layout file into Herdr shared documents, with two switches in the ◐ menu; the layout props are now only the defaults, and an existing `"send": true` carries over the first time.
- Also since 1.0.0: the theme system (Dark, Light, Night, Retro, Cyberpunk, Starship, Holiday), exit agent on the card, space picker, archive expiry, scrolling agent cards and a desk list in the desks menu.

## 1.0.0

First tagged version: the office floor with desks, lounge and cards, answering blocked agents from the card, helpers, agent permissions (Hire and Talk), renamed agents and tabs, and archived spaces.
