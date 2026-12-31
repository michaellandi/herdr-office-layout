# Office themes

A theme is a folder with a `theme.json`. Pick one from the **◐** menu in the header. The office rereads these folders every few seconds, so editing a `theme.json` changes the open window with no reload.

Two places are read:

- `mods/office/themes/<id>/` has the themes that ship with the office.
- `<app home>/office-themes/<id>/` (`~/.config/herdr-app/office-themes/<id>/`) is for yours. It survives updates, and a folder there with the same id as a shipped theme replaces it.

The folder name is the theme's id (letters, digits, `-` and `_`).

## Make one

```
mkdir -p ~/.config/herdr-app/office-themes/sunset
cp ~/.config/herdr-app/mods/office/themes/dark/theme.json ~/.config/herdr-app/office-themes/sunset/
```

Edit the copy. `dark/theme.json` lists every key, so start there. Leave out any key you do not want to change; a missing or invalid color falls back to the dark one, so a typo never breaks the office.

```json
{
  "name": "Sunset",
  "light": false,
  "colors": { "floor": "#2a1830", "desk": "#8a4a3a", "ink": "#ffe3d0" },
  "status": { "working": "#ffb454" },
  "assets": []
}
```

## Colors

Colors are `#rrggbb` or `#rrggbbaa`.

| Key | What it paints |
| --- | --- |
| `bg`, `header`, `foot` | window background, the header and rail bar, the strip under the panes |
| `floor`, `lounge`, `loungeEdge` | the office floor, the lounge, the lounge outline |
| `ink`, `soft`, `dim`, `faint` | text from strongest to quietest (`faint` also draws dividers and idle dots) |
| `line`, `chip`, `card`, `input` | outlines, buttons and chips, cards and popups, text boxes |
| `hover`, `pick` | a button under the pointer, a selected or pressed row |
| `seat`, `desk`, `deskFront`, `screen` | a seat, the desk top, the desk front, the monitor |
| `couchBack`, `couch`, `couchSeat`, `couchArm` | the couch |
| `bubble`, `bubbleEdge`, `bubbleInk` | speech bubbles |
| `good`, `bad` | confirm and decline accents |
| `tag`, `tagFocus`, `label` | the name pill under each person (the focused pane's person on `tagFocus`), the label under each helper |
| `paneBar` | the title bar on each pane (its name, branch, folder and status) |
| `alertInk`, `conflict` | warning text on a card, the dirty-files count when there are conflicts |
| `headCalm`, `headFilling`, `headHot`, `headBrim` | the context badge on the pane bar, from roomy to about to compact |

Text is drawn on these fills in `ink`, `soft` and `dim` (and the status colours on helper labels and the pane bar), so a light look gives them light fills; aim for 4.5:1 contrast, which `scripts/tests/floor/light-contrast.test.mjs` checks for Light.

`accent` and `accentInk` colour the "go" buttons (Hire, Send, Start, Restart, the switch that is on) and the text on them; `bad` also colours the Delete button. Leave them out for the dark theme's green.

`status` has `working`, `blocked`, `idle`, `done`, `unsure` and `shell`. These are the hues on status dots, rings and labels.

`light` says the theme is a light one. The office does not use it yet; it is there for tools that sort themes.

## Pictures

By default a theme only recolors the stock art. To replace pictures, put SVGs in the theme's folder and list the ones you replace in `assets`. Names are the stock file names without `.svg`:

- people: `<cast>-<pose>` where the cast is `ada`, `bo`, `cass`, `dev`, `ede`, `fen`, `gus` and the pose is `sit`, `type`, `wave`, `hand` or `doze`
- furniture: `coffee`, `shelf`
- `desk`: the desk top and front, drawn 164 by 34 under the monitor and props (stock `viewBox` `0 0 164 34`), so a theme can change the desk's shape, not just its color
- `monitor`: the monitor body, drawn 86 by 56 behind the screen (`viewBox` `0 0 86 56`). Leave a recess for the screen at x 10, y 8, 66 wide and 36 tall, which is where the live screen goes. Include the stand in the picture, since a themed monitor replaces the stock one (Retro has a CRT, Starship a slim console display).
- `backdrop`: a picture behind each room (each workspace), drawn on a 1600 by 900 canvas and scaled to cover the room, centered and cropped to it. The lounge is not a workspace and keeps its plain color. Add `"scene": { "rugAlpha": 0.5 }` to `theme.json` so the room panels let it show through (1 is solid, the default), and an 8-digit color such as `"lounge": "#181238cc"` makes the lounge see-through too
- `viewscreen`: a wide picture (about 5.5 to 1). In the `grid` and `arc` layouts it is centered over the work area, in a band the office leaves above the rooms. In the `bridge` layout every room gets its own at the front of the room.

`"scene": { "arrange": "bridge" }` lays each room out like a starship bridge, with the viewscreen at the front of the room (the bottom edge) and the crew facing it. From the front back: the viewscreen (a `viewscreen` asset per room), the two front stations with the command chair (the `chair` asset, 68 by 66) in the gap between them, the tactical station behind the chair, and the rest of the stations behind that, in a straight row along the back wall. The row is centered on the room, so an odd number puts one station right behind tactical, and stations that do not fit in one row make a second row in front of it. `"arcDepth"` (0 to 120) says how far forward the ends of the back wall curve.

Each desk in a bridge room has a role, in the order people are listed: `helm` and `ops` at the front, `tactical` behind the chair, then `science`, `engineering` and `comms` along the back row, left to right. A theme can give each its own console: `desk-helm`, `desk-science`, `monitor-tactical` and so on. Any role without its own picture uses the plain `desk` or `monitor`, and list `"desk-*"` and `"monitor-*"` in `assets` to turn the variants on. A `tactical-bank` picture (268 by 96) is drawn behind the tactical desk. Starship uses it for the long curved wood rail with brass trim and paneled wood sides, with one display set into the middle of the rail (the office puts the live status line there).

`"scene": { "props": false }` clears the desk clutter (mugs, plants, the duck), which a bridge does not need.

`"scene": { "flat": ["helm", "ops", "tactical"] }` draws those roles as flat consoles with no monitor. The live status line is set into the desk picture instead, in a one-line display at x 30 to 134 and y 14 to 31 of the 164 by 34 `desk-<role>` picture, so leave a recess there.

## Backdrops and room colors

`backdrop` is how a theme gets a background, one per room, centered in it. Light has a daylight floor with sun coming in through tall windows. Retro terminal has a green phosphor grid with scanlines. Night office is the dark palette with a city skyline and a moon behind it. Starship has its deck and viewscreen. Dark has a quiet backdrop: a fine woven-linen grain in its greys and blues, drawn with patterns (no filters) at very low contrast so it reads as texture. To start a theme with no picture behind the rooms, copy `dark/theme.json` and remove `backdrop` from `assets` and the `rugAlpha` line.

The stock room panels have dark blue and green tints made for the dark theme. `"scene": { "roomMix": { "to": "#eef2f9", "amount": 0.82 } }` pulls each room's color most of the way toward `to` (keeping a hint of its hue), so Light gets pale rooms and Retro green ones. An `"edge"` amount washes the room outlines by less than the fill (Light uses 0.4, so pale rooms still show their edges). `rugAlpha` makes the panels see-through so the backdrop shows.

The backdrops are generated by `scripts/make-theme-backdrops.mjs` (Light, Retro, Night) and `scripts/make-starship-art.mjs`. Retro's people, in thick old-school glasses and wild hair (an afro for Bo, mad-scientist tufts for Dev, frizzy perms for the rest), come from `scripts/make-retro-art.mjs`.


`"arrange": "arc"` is the simpler cousin: each row of desks bows toward the front, the ends swung back by `arcDepth` (default 26), with the chair behind the middle desk of a one-row room. The default, `"grid"`, keeps straight rows.

`*` matches any run of letters, digits and `-`, so `["coffee", "shelf", "*-sit", "*-doze"]` replaces the furniture and two poses of every person. Anything you do not list comes from the stock set, so a theme can start as colors alone and gain pictures later. Keep the stock `viewBox` (people `0 0 80 96`, `shelf` `0 0 58 96`, `coffee` `0 0 58 70`) so a picture lands where the stock one did.

The Starship theme's people and starfield are generated from the stock ones by `scripts/make-starship-art.mjs`, a short script you can copy for your own.

## Match Herdr

The **Match Herdr** entry is not a folder. It maps Herdr's own theme colors onto these keys, so the office follows light and dark in the app. On a light host it starts from the Light palette (and Light's backdrop) and then overlays the host colours, so keys Herdr does not name stay readable. Until you pick a look, the office itself uses Light or Dark to match Herdr's appearance. Herdr draws the space between panels and its own Files and Changes views in its own colours, so a Light look on a Mac in Dark mode also needs Herdr's Appearance set to Light (**Settings › Look › Appearance**), or pick **Match Herdr**.

## Back wall and room names

`"scene": { "aft": true }` draws a bridge's back wall: one long panel across the room behind the back row, in the colors `aft` (the panel), `aftTrim` (its top edge) and `aftGlow` (a thin light strip along it). It is straight behind the stations, and both ends curve forward the same way, so it looks the same on both sides whatever the number of stations.

`"labels": { "lounge": "Ready Room" }` renames the lounge in a theme (Starship's is the Ready Room, Cyberpunk's the Noodle Bar). It is plain text, up to 20 characters.

`"threads": { "frame": "console", "bars": ["#ff9e3d", "#9a86c8", "#cc6699", "#f2b866"] }` gives the Threads view a panel frame: an elbow where the top bar runs into a side bar, a long rounded bar, segmented side bars, pill buttons, uppercase titles and each speaker's name in a coloured pill. Messages become console rows: a coloured elbow on the left holding the speaker's name in uppercase, running into a thin rule with the message kind in a pill at its right end, and the text below it in normal case straight on a black body, about 10 px from the arm; the name is the plain name in uppercase, with a small helper tag for helpers, and inner curved corners join the name bar to the rule and the arm. Each member keeps one bar colour for the whole thread, in member order; your own messages use a colour of their own and are mirrored to the right. The reply box becomes a pill-capped bar with a SEND pill. `bars` holds one to four colours, used in turn; without any, or with any other `frame`, the view keeps its plain look. Starship uses it.

`"frame": "neon"` draws each message as a square box with one cut corner, a 1 px border in the speaker's colour and a faint second border as its glow. Names are in monospace capitals after `//`, with a one-pixel offset copy in the first two bar colours for a glitch look, and kinds are bracket tags such as `[ASK]`. Members take the bar colours in turn; your own messages use the theme's `blocked` status colour and sit to the right. The reply box gets a `>_` prompt, and buttons are cut-corner neon boxes. Cyberpunk uses it with magenta and cyan bars.

`"frame": "crt"` puts the view on dark glass with faint scanlines in the first bar colour. Titles, names, kind tags and buttons are in that colour in monospace capitals; each message has a faint rule down its left (stronger for your own), and the text stays in the normal font. Retro uses it in amber, with an amber accent.

A theme's `threads.frame` is the frame of the whole office, not only Threads: the lounge, the rooms and the agent card get the same box (console elbow bars, neon border with a glow line and a cut corner, crt amber border, plus scanlines on the card), and the rail's buttons (Hire, Standup, Threads, Files, Changes, the arrows) take the frame's button shape. The office picture inside the boxes is unchanged.

`"scene": { "serves": "noodles" }` makes the lounge's machine a noodle bar: anyone who would have a coffee in the lounge eats a bowl of ramen instead, lifting noodles with chopsticks. Cyberpunk's Noodle Bar does this. `"serves": "cocoa"` hands out hot cocoa with marshmallows instead, as at the Holiday theme's North Pole. Leave it out for coffee.

`"swatch": ["#120826", "#ff2e93", "#00e5ff", "#fcee09"]` sets the four colour chips shown next to the theme in the **◐** menu. Use it when the theme's look comes mostly from its pictures, so the menu shows the colours people actually see. Without it, the menu shows the floor, desk, text and "needs you" colours.

The Cyberpunk theme (`cyberpunk/`) is a rainy neon city under a banded sun, with dark consoles edged in neon, angular floating displays, a noodle-bar vending machine, a lit rack, and people in a neon visor and glowing collar. `scripts/make-cyberpunk-art.mjs` generates its pictures.

The Holiday theme (`holiday/`) is a snowy night over pine-covered hills and a little village, with wooden desks under a garland of lights, a hot cocoa urn, a decorated tree with presents in the bookshelf's place, and the people in striped scarves: Santa hats for Bo and Dev, antlers and a red nose for Cass, holly for Ede, candy-cane ears for Fen, a star on Gus's antenna and a red bow for Ada. `scripts/make-holiday-art.mjs` generates its pictures.
