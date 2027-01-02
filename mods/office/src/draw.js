// First: scales this mod's builders (see scale.js).
import { K, MIN_K, setScale, scaleNow } from "./scale.js";
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Input, Textarea } from "gpui-base";
import { shared, props, layout, window as osWindow, openOverlay, home, appHome, machines as machinesNow } from "herdr";
import { START_DOC, hireStart, tildePath, cleanStartPaths, spaceMachine } from "./startpath.js";
import { MCP_DOC, mcpOn } from "./mcp.js";
import { REMOTES_DOC, nodeNotice, cardToolsLine, copyUsable } from "./remote.js";
import { KIRO_DOC, kiroDoc, kiroHireWarning, kiroSettingsNote, kiroConfirmText, kiroLineParts, KIRO_ALLOW_NOTE } from "./kiromcp.js";
import { archiveList, archivedIds, daysLeft, ARCHIVE_DAYS } from "./archive.js";
import { agents, spaces, panes, terminals, termOf, agentOf, paneOfTerminal, paneById, setShared, run, demoOn, demoMark } from "./source.js";
import { installHelp, runLine, agentId } from "./installs.js";
import { labelTerms, labelKey, parseLabels, deskLabelFit, LABEL_MAX, LABEL_RULE } from "./labels.js";
import { C, statusOf, officeStatus, themeLabel, themeIds, themeSpec, art, hasArt, rugFill, roomEdge, arrangement, arcDepthNow, roleArt, propsOn, isFlat, aftOn, servesNow, labelFor, threadsFrame } from "./theme.js";
import { truncate, width as textWidth, formatDuration, safeId, dirBase, fnv, keepDashSpaces, foldLines, CHARS_SHOWN } from "./text.js";
import { dirtWords, dirtBadge } from "./dirt.js";
import { headWords, headBadge, pressure } from "./head.js";
import { layoutFloor, wallDrop, COUCH_BOTTOM } from "./place.js";
import { screenRow, FRAME_MS, SCREEN_W, starRow, STAR_ROWS, STAR_MS } from "./screens.js";
import { chatLine, pickScript, oneConversation } from "./chatter.js";
import { activityOf, activityProp, deskProps, deskProp } from "./props.js";
import { castByIndex, castIndex, CAST } from "./identity.js";
import { fixKey } from "./steering.js";
import { HIRE, TALK, maxLimit, startMax, hireDefault, talkDefault, permTip, nameMark } from "./permissions.js";
import { personName } from "./people.js";
import { pickable, spaceLabel, rehireTarget, intoText, landedNow } from "./hireinto.js";
import { CLOSED_DOC, entriesFor, rowState, resumableHelpers, liveSessions, agoText, teamCountText, emptyClosedText } from "./rehire.js";
import { floorToggleSpec, findNode } from "./collapse.js";
import { threadState, savedName, savedLabel, helpersAfterParents, memberName, participantsLine, lastMessage, messageCount } from "./threads.js";
import { refreshNote, REFRESH_NOTE } from "./threadsum.js";
import { splitLinks, openableUrl } from "./links.js";
import { badgeCount, chipOf, iconOf as kindIcon, ART_FOLDER_DOC } from "./artifactui.js";
import { workingLabel } from "./working.js";
import { descendants, layoutTree } from "./subtree.js";
import { tokenId } from "./lookkey.js";
import { budgetWords } from "./graph-layout.js";
import { VIEW_DOC, viewNow } from "./view.js";
import { CARDS as TOUR_CARDS, REOPEN as TOUR_REOPEN, PICTURE as TOUR_PICTURE, tourButtons } from "./tour.js";
import { SPACE_VIEW_DOC, ALL as ALL_SPACES, cleanSpaceView, shownSpace, needsYou, needsElsewhere, spaceButtonText, elsewhereText, menuWidth, nameRoom, textPx, MENU_CAP } from "./spaceview.js";
import { UPDATE_SWITCH_DOC, checkOn } from "./update.js";
import { SCHEDULES_DOC, cleanSchedules, waitingCount, describeSpec, nextRuns, nextWords, resultWords, whenWords, KINDS, KIND_WORDS, DAYS } from "./schedule.js";

const castBody = (id) => CAST.find((c) => c.id === id)?.body || "#c8cdd8";

function stop(el) {
  return el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());
}

// The demo script's ring (demo-steps.js mark): the one element a tour picture
// points at, drawn round it only on the demo floor.
const MARK = "#ffd23f";
function demoRing(id, el) {
  if (demoMark() !== id) return el;
  return div().flex_none().p(2).rounded(10).border(2).border_color(MARK).child(el);
}

// Hire's agents on the demo floor: made-up rows, so no installed program or
// path of this computer is drawn (icons from the real list when it has them).
export function demoCatalog(real) {
  const icon = (key) => (Array.isArray(real) ? real.find((a) => a && a.key === key)?.icon : null) || null;
  return [["kiro", "Kiro"], ["claude", "Claude Code"], ["codex", "Codex"]].map(([key, name]) => ({ key, name, installed: true, run: [key], icon: icon(key) }));
}

function iconOf(program, size) {
  if (!program?.icon) return null;
  return program.tint ? svg(program.icon).size(size).text_color(C.soft) : image(program.icon).size(size);
}

// The look menu, icon only like ⏰ and ⚙; the tooltip names the current look.
function themeButton(view) {
  const tip = `Look: ${themeLabel(view.themeId())}`;
  return skinKey(h_flex().id("theme-switch").tooltip(tip).on_click((_e, cx) => view.openThemes(cx)), {},
    (sk) => [skinText(sk, "◐", "sm", 600)],
    (el) => el.px(7).h(24).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(C.hover)).child(div().text_size(ts("sm")).text_color(C.soft).child("◐")));
}

// Settings, at the far right (after ◐ and ⏰): the office's behaviour switches
// (drawSettings). Icon only, the same skinned key as the look menu. Also on
// the demo floor: the real switches, which the demo never uses.
// A newer version that Settings has not shown yet puts a small dot on the
// gear (update.js noticeOf); opening Settings clears it.
function settingsButton(view) {
  const gear = "mods/office/assets/icons/gear.svg";
  const notice = typeof view.updateNotice === "function" ? view.updateNotice() : { dot: false };
  const tip = notice.dot ? `Settings: v${notice.version} available` : "Settings";
  const dot = () => div().absolute().top(3).right(3).size(6).rounded(3).bg(C.good);
  return skinKey(h_flex().id("settings-switch").relative().tooltip(tip).on_click((_e, cx) => view.openSettings(cx)), {},
    (sk) => [svg(gear).size(13).text_color(sk.ink), ...(notice.dot ? [dot()] : [])],
    (el) => el.px(7).h(24).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(C.hover)).child(svg(gear).size(13).text_color(C.soft))
      .when(notice.dot, (e2) => e2.child(dot())));
}

// Schedules, left of Settings: prompts sent to a desk at set times
// (drawSchedules, schedule.js). Icon only, skinned like the gear, with a small
// count while runs wait for their desk to be idle.
function schedulesButton(view) {
  const icon = "mods/office/assets/icons/clock.svg";
  const waiting = waitingCount(shared(SCHEDULES_DOC));
  const badge = (bg, ink) => div().id("schedules-badge").flex_none().min_w(14).h(14).px(3).flex().items_center().justify_center().rounded(7).bg(bg)
    .text_size(ts("xs")).font_weight(800).text_color(ink).child(String(waiting));
  const tip = waiting ? `Schedules · ${waiting} waiting for an idle desk` : "Schedules";
  return skinKey(h_flex().id("schedules-switch").tooltip(tip).on_click(() => view.openSchedules()), {},
    (sk) => [svg(icon).size(13).text_color(sk.ink), ...(waiting ? [badge(statusOf("blocked").fg, C.bg)] : [])],
    (el) => el.px(7).h(24).gap(4).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(C.hover)).child(svg(icon).size(13).text_color(C.soft))
      .when(waiting > 0, (e2) => e2.child(badge(statusOf("blocked").fg, C.bg))));
}

// The view button, right before the theme dropdown: it names where a click
// takes you, "<graph icon> Graph" in the Office view and "<desk icon> Office"
// in the Graph view (graph.js, shared "office.view"). Same skinned key as the
// theme button; no caret and no popup, there are only two views.
function viewButton(compact) {
  const toGraph = viewNow() === "office";
  const icon = toGraph ? "mods/office/assets/icons/graph.svg" : "mods/office/assets/props/desk.svg";
  const label = toGraph ? "Graph" : "Office";
  return skinKey(h_flex().id("view-switch").tooltip(toGraph ? "Switch to the agent graph" : "Switch to the office").on_click(() => setShared(VIEW_DOC, toGraph ? "graph" : "office")), {},
    (sk) => [svg(icon).size(12).text_color(sk.ink), ...(compact ? [] : [skinText(sk, label, "xs", 600)])],
    (el) => el.px(8).h(24).gap(5).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(C.hover))
      .child(svg(icon).size(12).text_color(C.soft))
      .when(!compact, (e2) => e2.child(div().text_size(ts("xs")).text_color(C.soft).child(label))));
}

// Left: the title and the space button. Right: Graph / Office, ◐, ⏰ and ⚙
// (Settings last). In a narrow window (view.width, from the header's own
// size) the Graph key drops its word first (its tooltip keeps it), then the
// title goes and the space name gets shorter, so the right group never runs
// off. Desks are on the floor, the filter finds terminals, and the graph
// jumps across spaces, so the header has no desk list.
export function drawHeader(view) {
  const os = osWindow();
  const mac = os?.platform === "macos" && !os?.fullscreen;
  const w = view.width || 1200;
  const compact = w < 900;
  const tight = w < 700;
  return h_flex().id("office-header").size_full().items_center().px(12).gap(10).bg(C.header).text_color(C.ink)
    .on_size_change((size, cx) => view.resized(size, cx))
    .when(mac, (el) => el.pl(78))
    .child(h_flex().flex_1().min_w(0).gap(10).items_center().overflow_hidden()
      .when(!tight, (el) => el.child(div().flex_none().text_size(ts("lg")).font_weight(800).child("HERDR OFFICE")))
      .child(spaceButton(view, tight ? 12 : 20)))
    .child(h_flex().flex_none().gap(10).items_center()
      .child(demoRing("view-switch", viewButton(compact)))
      .child(themeButton(view))
      .child(schedulesButton(view))
      .child(settingsButton(view)))
    .when(!!os?.buttons, (el) => el.child(windowButtons(os)));
}

// What needs you outside the shown space (spaceview.js): every desk and
// helper that needs you, with its space, then counted by space. Nothing when
// every space is shown, since then nothing is out of view.
export function elsewhereNow() {
  const hidden = archivedIds(shared("office.archive"));
  const shown = shownSpace(spaces(), shared(SPACE_VIEW_DOC), hidden);
  if (shown == null) return { shown, count: 0, spaces: [] };
  const desks = (agents() || []).filter((a) => a && a.address).map((a) => ({ address: a.address, space: a.space, status: officeStatus(a.status), name: a.address }));
  return { shown, ...needsElsewhere(needsYou(desks, terminals() || []), shown, spaces(), hidden) };
}

// One button, the shown space's name ("All spaces" when every room is drawn),
// opening a list of every space. With one space shown and someone in another
// needing you, a second key beside it says so and takes you there.
function spaceButton(view, max = 20) {
  const active = spaces().find((s) => s.active);
  const full = spaceButtonText(shared(SPACE_VIEW_DOC), active);
  const name = truncate(full, max);
  const away = elsewhereNow();
  const first = away.spaces[0] ? spaces().find((s) => s.id === away.spaces[0].id) : null;
  const main = skinKey(h_flex().id("space-switch").flex_none().tooltip(name !== full ? `${full}: switch space` : "Switch space").on_click(() => view.openSpaces()), { on: true, px: 10 },
    (sk) => [skinText(sk, name, "xs", 700), skinText(sk, "▾", "xs", 500)],
    (el) => el.px(10).h(24).gap(6).items_center().rounded(12).bg(C.chip).cursor_pointer().hover((s) => s.bg(C.hover))
      .child(div().text_size(ts("xs")).font_weight(600).text_color(C.ink).child(name))
      .child(div().text_size(ts("xs")).text_color(C.dim).child("▾")));
  if (!away.count || !first) return main;
  // A long name is cut short, with the whole name on hover.
  const amber = statusOf("blocked").fg;
  const words = elsewhereText(away.count, max < 20);
  const where = away.spaces.map((sp) => `${spaces().find((s) => s.id === sp.id)?.name || "space"} (${sp.count})`).join(", ");
  const alert = skinKey(h_flex().id("space-elsewhere").flex_none().tooltip(`Needs you in ${where}: show ${first.name || "it"}`).on_click(() => view.pickSpace(first.id)), { color: amber, px: 8 },
    (sk) => [skinText(sk, words, "xs", 800)],
    (el) => el.px(8).h(24).gap(5).items_center().rounded(12).bg(alpha(amber, "26")).border(1).border_color(amber).cursor_pointer().hover((s) => s.bg(alpha(amber, "40")))
      .child(div().size(7).flex_none().rounded(4).bg(amber))
      .child(div().text_size(ts("xs")).font_weight(800).text_color(amber).child(words)));
  return h_flex().flex_none().gap(6).items_center().child(main).child(alert);
}

// The space menu's width: the widest name (shown or archived) with the gear,
// archive key, shortcut and any "N needs you" mark beside it, in this look's
// type, up to MENU_CAP or the window less a margin (spaceview.js menuWidth).
// main.js openSpaces opens the popup at it; drawSpaces cuts only what is wider.
function menuOpts() {
  const f = frameOf()?.frame;
  const counts = elsewhereNow().spaces.map((sp) => sp.count);
  const most = counts.length ? Math.max(...counts) : 0;
  return { mono: f === "neon" || f === "crt", mark: most ? `${most} need${most === 1 ? "s" : ""} you` : "" };
}

export function spacesMenuWidth(windowW) {
  const cap = Math.min(MENU_CAP, Math.max(260, (Number(windowW) || 1200) - 40));
  return menuWidth({ names: (spaces() || []).map((s) => s.name || "space"), ...menuOpts(), cap });
}

export function drawSpaces(view) {
  // The width the popup was opened at (main.js openSpaces), so a name is cut only past it.
  const room = nameRoom(Number(props()?.width) || 260, menuOpts());
  const archive = archiveList(shared("office.archive"));
  const hidden = archivedIds(archive);
  const all = cleanSpaceView(shared(SPACE_VIEW_DOC)) === ALL_SPACES;
  const away = new Map(elsewhereNow().spaces.map((sp) => [sp.id, sp.count]));
  const amber = statusOf("blocked").fg;
  // All spaces first: it is the view of every row below it, and on top it
  // leaves the spaces in Herdr's order with their ⌃ numbers where they were.
  const allRow = stop(h_flex().id("pick-space-all").h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
    .bg(all ? C.chip : "#00000000")
    .hover((s) => s.bg(C.pick))
    .on_click(() => view.pickAllSpaces())
    .child(div().w(7).flex_none().text_size(ts("xs")).text_color(C.dim).child("▦"))
    .child(spaceName("space-name-all", "All spaces", all ? 700 : 500, C.ink))
    .child(div().text_size(ts("xs")).text_color(C.dim).child("every room")));
  // Numbered from every space: Herdr's ⌃1-⌃9 count archived ones too.
  const rows = spaces().map((space, i) => [space, i]).filter(([space]) => !hidden.has(space.id)).map(([space, i]) => {
    const st = space.status ? statusOf(space.status) : null;
    const need = away.get(space.id) || 0;
    return stop(h_flex().id(`pick-space-${safeId(space.id)}`).h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(space.active && !all ? C.chip : "#00000000")
      .hover((s) => s.bg(C.pick))
      .on_click(() => view.pickSpace(space.id))
      .child(div().size(7).flex_none().rounded(4).bg(st ? st.fg : C.faint))
      // The name takes what the row has left and is cut with "…" (the full
      // name on hover); the dot, gear, archive and key keep their places.
      .child(spaceName(`space-name-${safeId(space.id)}`, space.name || "space", space.active ? 700 : 500, C.ink, room))
      // Someone here needs you while another space is shown.
      .when(need > 0, (el) => el.child(needMark(space.id, need, amber)))
      // Its settings: name and start folder for new hires.
      .child(stop(div().id(`rename-space-${safeId(space.id)}`).w(20).h(20).flex_none().flex().items_center().justify_center().rounded(4)
        .cursor_pointer().hover((s) => s.bg(C.hover)).tooltip("Space settings: name, start folder")
        .on_click((_e, cx) => { cx.stop_propagation(); view.renameSpace(space.id); })
        .child(svg("mods/office/assets/icons/gear.svg").size(13).text_color(C.dim))))
      .child(smallKey(`archive-space-${safeId(space.id)}`, "archive", C.dim, () => view.archiveSpace(space.id)))
      .child(div().w(18).flex_none().text_size(ts("xs")).text_color(C.dim).child(i < 8 ? `⌃${i + 1}` : "")));
  });
  const add = stop(h_flex().id("new-space").flex_none().h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(C.pick))
    .on_click(() => view.newSpace())
    .child(div().w(7).flex_none().text_size(ts("sm")).text_color(C.good).child("+"))
    .child(div().flex_1().text_size(ts("sm")).font_weight(600).text_color(C.good).child("New space"))
    .child(div().text_size(ts("xs")).text_color(C.dim).child(props()?.folder ? dirBase(props().folder) || "" : "")));
  const now = Date.now();
  const live = new Map(spaces().map((sp) => [sp.id, sp]));
  const kept = archive.filter((e) => live.has(e.id));
  const archivedRows = kept.map((entry) => h_flex().id(`archived-${safeId(entry.id)}`).h(28).px(10).gap(6).items_center().rounded(6)
    .child(spaceName(`archived-name-${safeId(entry.id)}`, live.get(entry.id).name || entry.name || "space", 400, C.soft, room))
    .child(div().text_size(ts("xs")).text_color(C.dim).child(`${daysLeft(entry, now)}d left`))
    .child(smallKey(`restore-space-${safeId(entry.id)}`, "restore", C.good, () => view.restoreSpace(entry.id)))
    .child(smallKey(`delete-space-${safeId(entry.id)}`, "delete", C.bad, () => view.deleteSpace(entry.id))));
  // A long list (props.tall: main.js openSpaces gave the popup a height)
  // scrolls inside the card, with New space always in view.
  const tall = props()?.tall === true;
  const list = (id, children, maxH) => !tall
    ? v_flex().id(id).w_full().gap(2).children(children)
    : div().id(id).when(!maxH, (el) => el.flex_1().min_h(0)).when(!!maxH, (el) => el.flex_none().max_h(maxH))
      .overflow_y_scrollbar().child(v_flex().w_full().gap(2).children(children));
  const card = v_flex().id("office-spaces").w_full().p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line)
    .when(tall, (el) => el.max_h_full())
    .child(allRow)
    .child(list("spaces-list", rows))
    .child(div().flex_none().h(1).mx(4).my(2).bg(C.line))
    .child(add)
    .when(archivedRows.length > 0, (el) => el
      .child(div().flex_none().h(1).mx(4).my(2).bg(C.line))
      .child(div().flex_none().px(10).pt(2).text_size(ts("xs")).font_weight(700).text_color(C.dim).child(`ARCHIVED · deleted after ${ARCHIVE_DAYS} days`))
      .child(list("archived-list", archivedRows, 140)));
  if (!tall) return card;
  // The popup is taller than a short card: a click below it closes the menu,
  // as a click outside would.
  return v_flex().id("office-spaces-popup").size_full().on_click(() => view.closePicker())
    .child(stop(card));
}

// "N needs you" beside a space in the menu: skinned like the archive key
// beside it in a framed look (Cyberpunk, Starship, Retro), a pill otherwise.
function needMark(id, need, amber) {
  const words = `${need} need${need === 1 ? "s" : ""} you`;
  return skinKey(div().id(`space-needs-${safeId(id)}`).tooltip(`${words} here`), { color: amber, under: C.card, h: 18, px: 5 },
    (sk) => [skinText(sk, words, "xs", 800)],
    (el) => el.flex_none().px(5).h(18).flex().items_center().rounded(9).bg(alpha(amber, "26")).border(1).border_color(amber)
      .child(div().text_size(ts("xs")).font_weight(800).text_color(amber).child(words)));
}

// A space's name in a picker row: it fills what is left and ends in "…" when
// it does not fit (only past the menu's widest), with the full name as its
// tooltip. `room` is the width a name has in this menu, when known.
function spaceName(id, name, weight, color, room = null) {
  const long = room ? textPx(name, 13, { bold: true }) > room : textWidth(name) > 18;
  return div().id(id).flex_1().min_w(0).truncate().text_size(ts("sm")).font_weight(weight).text_color(color)
    .when(long, (el) => el.tooltip(name))
    .child(name);
}

// A small text button inside a picker row; the row's own click is stopped.
function smallKey(id, label, color, action) {
  return skinKey(div().id(id).on_click((_e, cx) => { cx.stop_propagation(); action(); }), { color, under: C.card, h: 18, px: 5 },
    (sk) => [skinText(sk, label, "xs", 600)],
    (el) => el.px(5).h(18).flex().items_center().rounded(4).text_size(ts("xs")).text_color(color).cursor_pointer().hover((s) => s.bg(C.hover)).child(label));
}

export function drawThemes(view) {
  const current = view.themeId();
  const base = themeSpec("dark");
  const rows = themeIds().map((id) => {
    const spec = themeSpec(id);
    const c = { ...(base?.c || {}), ...(spec?.c || {}) };
    const s = { ...(spec?.s || {}) };
    const chip = (color) => div().w(10).h(14).rounded(2).bg(color).border(1).border_color("#00000033");
    const colors = spec?.swatch?.length ? spec.swatch : [c.floor || C.floor, c.desk || C.desk, c.ink || C.ink, s.blocked || "#ffc14d"];
    const swatch = id === "auto"
      ? div().w(46).h(14).text_size(ts("xs")).text_color(C.soft).child("◐")
      : h_flex().gap(2).flex_none().w(46).children(colors.map(chip));
    return stop(h_flex().id(`pick-theme-${safeId(id)}`).h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(id === current ? C.chip : "#00000000")
      .hover((s2) => s2.bg(C.pick))
      .on_click(() => view.pickTheme(id))
      .child(swatch)
      .child(div().flex_1().text_size(ts("sm")).font_weight(id === current ? 700 : 500).text_color(C.ink).child(themeLabel(id)))
      .child(div().text_size(ts("xs")).text_color(C.good).child(id === current ? "✓" : "")));
  });
  return v_flex().id("office-themes").w_full().p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line).children(rows)
    .child(div().h(1).mx(4).my(2).bg(C.line))
    .child(div().px(10).py(4).text_size(ts("xs")).text_color(C.dim).child("Add your own in office-themes/"));
}

// Settings (the header's gear): how the office behaves, in groups. The
// looks stay in the ◐ menu. Everything here is kept in shared documents
// (settings.js, permissions.js, startpath.js), so moving the controls changed
// nothing stored.
export function drawSettings(view) {
  const head = (text) => div().px(10).pt(4).pb(1).text_size(ts("xs")).font_weight(700).text_color(C.dim).child(text.toUpperCase());
  const line = () => div().h(1).mx(4).my(2).bg(C.line);
  let list = v_flex().w_full().flex_none().p(6).gap(2);
  settingsGroups(view).forEach((g, n) => {
    if (n > 0) list = list.child(line());
    list = list.child(head(g.title)).children(g.rows.map((r) => r.el));
  });
  // As tall as the popup (main.js openSettings caps it at the window's room),
  // and it scrolls when the rows are taller.
  return v_flex().id("office-settings").size_full().overflow_y_scrollbar().rounded(10).bg(C.card).border(1).border_color(C.line).child(list);
}

// Settings' groups and their rows, in order: { title, rows: [{ el, h }] },
// with each row's height in design points. drawSettings draws them and
// settingsHeight adds them up, so a row added here is always counted in the
// popup's height.
function settingsGroups(view) {
  const row = (el, h = SETTING_ROW) => ({ el, h });
  const kiro = kiroSettingsNote(shared(KIRO_DOC), view.catalog || shared("office.catalog"));
  const notice = typeof view.updateNotice === "function" ? view.updateNotice() : { available: false };
  return [
    { title: "Answers", rows: [row(switchRow(view, "send", "Answer for me", "Card buttons type into agents", shared("office.send") === true))] },
    { title: "Hiring", rows: [
      row(hireLimitRow(view)),
      row(hireStartRow(view)),
      row(hireDefaultRow(view)),
      row(talkDefaultRow(view)),
      row(switchRow(view, "enforce", "End extra helpers", "Instead of only flagging them", shared("office.enforce") === "end")),
    ] },
    { title: "Agents", rows: [row(mcpRow(view), SETTING_ROW + (kiro ? KIRO_LINE : 0))] },
    { title: "Folders", rows: [row(defaultStartRow(view)), row(artifactsFolderRow(view))] },
    { title: "Updates", rows: [
      row(switchRow(view, "updates", "Check for updates", "Asks GitHub once a day", checkOn(shared(UPDATE_SWITCH_DOC)))),
      ...(notice.available ? [row(updateRow(view), UPDATE_ROW)] : []),
    ] },
    { title: "Help", rows: [row(tourRow(view))] },
  ];
}

// The heights Settings is drawn at (design points): a group head, the rule
// between groups, the gap between children, Kiro's line under the MCP row,
// the update row, and the padding.
const SETTINGS_HEAD = 24;
const SETTINGS_RULE = 9;
const KIRO_LINE = 20;
const UPDATE_ROW = 56;
// How tall Settings draws, from the rows it draws (main.js openSettings).
export function settingsHeight(view) {
  const groups = settingsGroups(view);
  const rows = groups.flatMap((g) => g.rows);
  return groups.length * SETTINGS_HEAD + rows.reduce((n, r) => n + r.h + 2, 0) + (groups.length - 1) * SETTINGS_RULE + 14;
}

// One Settings row: the title on one line and its value at the right, the
// whole row SETTING_ROW high; what it means is the row's tooltip, not a grey
// line under the title. `value` is an element (a chip, a gear).
export const SETTING_ROW = 30;
function settingRow(id, title, tip, value, onClick) {
  return stop(h_flex().id(id).h(SETTING_ROW).flex_none().px(10).gap(8).items_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(C.pick))
    .tooltip(tip)
    .on_click((e, cx) => onClick(e, cx))
    .child(div().flex_1().min_w(0).whitespace_nowrap().text_size(ts("sm")).font_weight(600).text_color(C.ink).child(title))
    .child(value));
}
const valueChip = (text, on = null) => div().flex_none().px(8).h(20).flex().items_center().rounded(10).text_size(ts("xs")).font_weight(700)
  .bg(on === true ? C.good : C.chip).text_color(on === true ? C.header : on === false ? C.dim : C.ink).child(text);

// Settings → Help: the tour (tour.js) again. Closes Settings and opens it.
function tourRow(view) {
  // The Show chip is part of the row, as the switch rows' on/off: a press on
  // it is a press on the row (a skinned key stops the press, and the row
  // never got it).
  return settingRow("settings-tour", "Show the tour", "Hire, helpers and the Agent Graph", div().id("settings-tour-show").child(valueChip("Show")), () => view.tourFromSettings());
}

// Settings → Updates, when a newer release is out: "v1.5.0 available ·
// What's new" (the release page) and Update (drawUpdate). Nothing otherwise.
function updateRow(view) {
  const notice = typeof view.updateNotice === "function" ? view.updateNotice() : { available: false };
  if (!notice.available) return div();
  return h_flex().id("update-row").px(10).py(5).gap(8).items_center()
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(div().text_size(ts("sm")).font_weight(700).text_color(C.good).child(`v${notice.version} available`))
      .when(!!notice.url, (el) => el.child(stop(div().id("update-whats-new").text_size(ts("xs")).text_color(C.soft).cursor_pointer().hover((s) => s.text_color(C.ink)).tooltip(notice.url)
        .on_click((_e, cx) => { cx.stop_propagation(); view.openInstall(notice.url, cx); }).child("What's new")))))
    .child(skinKey(div().id("update-open").on_click((_e, cx) => { cx.stop_propagation(); view.openUpdate(); }), { go: true, under: C.card, h: 24, px: 10 },
      (sk) => [skinText(sk, "Update", "xs", 700)],
      (el) => el.px(10).h(24).flex().items_center().rounded(6).bg(C.accent).text_size(ts("xs")).font_weight(700).text_color(C.accentInk).cursor_pointer().child("Update")));
}

// The helper limit (permissions.js maxLimit): the most any card may allow,
// and what a new card starts with (startMax). Rows that open their small
// form (drawHireLimit).
function numberRow(id, title, hint, n, open) {
  return settingRow(id, title, hint, valueChip(`${n}`), () => open());
}

function hireLimitRow(view) {
  return numberRow("hire-limit", "Helper limit", "The most any card may allow", maxLimit(), () => view.openHireLimit("limit"));
}

function hireStartRow(view) {
  return numberRow("hire-start", "New cards allow", "Helpers a new card starts with", startMax(), () => view.openHireLimit("start"));
}

const HIRE_WORD = { off: "Off", helpers: "Helpers" };
const TALK_WORD = { off: "Off", family: "Family", space: "Space", all: "Anyone" };

function choiceRow(id, title, hint, word, open) {
  return settingRow(id, title, hint, valueChip(word), () => open());
}

function hireDefaultRow(view) {
  return choiceRow("hire-default", "Default Hire", "Hire switch a new card starts with", HIRE_WORD[hireDefault()] || hireDefault(), () => view.openHireLimit("hire"));
}

function talkDefaultRow(view) {
  return choiceRow("talk-default", "Default Talk", "Talk switch a new card starts with", TALK_WORD[talkDefault()] || talkDefault(), () => view.openHireLimit("talk"));
}

// The default start folder for new hires (startpath.js), this computer only, in Settings:
// a row that opens its small form (drawSpaceSettings with no space).
function defaultStartRow(view) {
  const saved = cleanStartPaths(shared(START_DOC)).default;
  let here = null;
  try { here = home(); } catch { here = null; }
  const tip = saved ? `New hires start in ${tildePath(saved, here)}, unless their space sets one` : "Not set: new hires start in their space's folder";
  return settingRow("default-start", "Default start folder", tip, folderValue(saved), () => view.openSpaceSettings(null));
}

// A folder row's value: the folder's own name when one is set (the whole
// path is the row's tooltip), else "Not set", dim; then the gear that opens
// its form.
function folderValue(saved) {
  return h_flex().flex_none().gap(6).items_center()
    .child(saved ? valueChip(truncate(dirBase(saved) || saved, 12)) : valueChip("Not set", false))
    .child(svg("mods/office/assets/icons/gear.svg").size(13).text_color(C.dim));
}

// The default Artifacts folder, this computer only, next to it: where new
// artifacts are stored (a space's own form can set another). The same small
// form opens (drawSpaceSettings with no space, kind "artifacts").
function artifactsFolderRow(view) {
  const saved = cleanStartPaths(shared(ART_FOLDER_DOC)).default;
  let here = null;
  try { here = home(); } catch { here = null; }
  let builtIn = "";
  try { builtIn = tildePath(`${String(appHome()).replace(/\/$/, "")}/data/office-artifacts`, here); } catch { builtIn = "the office's own folder"; }
  const where = saved ? tildePath(saved, here) : `${builtIn} (not set)`;
  return settingRow("default-artifacts", "Artifacts folder", `New artifacts are stored in ${where}. Those already stored stay where they are.`, folderValue(saved), () => view.openSpaceSettings(null, "artifacts"));
}

// Settings, Agents: Office MCP for new hires. When Kiro is installed and set
// up, its status sits quietly in the subtitle with a plain Remove link;
// otherwise nothing about Kiro shows here (the Hire screen is the one place
// that nudges). kiro-cli is asked when Settings opens (kiromcp.js).
function mcpRow(view) {
  const on = mcpOn(shared(MCP_DOC));
  const kiro = kiroSettingsNote(shared(KIRO_DOC), view.catalog || shared("office.catalog"));
  const row = settingRow("switch-mcp", "Office MCP for new hires", "Claude and Pi hires start with the office tools", valueChip(on ? "on" : "off", on), (_e, cx) => view.setSwitch("mcp", cx));
  if (!kiro) return row;
  // Kiro's status is state, not a hint: it stays, on a line of its own under
  // the row (the popup is too narrow for both on one line).
  return v_flex().w_full().flex_none().child(row)
    .child(h_flex().id("kiro-tools-line").h(18).px(10).gap(4).items_center().text_size(ts("xs")).text_color(C.dim)
      .child(div().child(`${kiro} \u00b7`))
      .child(stop(div().id("kiro-tools-remove").cursor_pointer().text_color(C.dim).hover((s2) => s2.text_color(C.ink))
        .tooltip("Take the office tools out of Kiro's global MCP config")
        .on_click((_e, cx) => { cx.stop_propagation(); view.openKiroTools("remove"); })
        .child("Remove"))));
}

// A labelled on/off row in Settings; the choice is kept in shared documents (settings.js).
function switchRow(view, which, label, hint, on) {
  return settingRow(`switch-${which}`, label, hint, valueChip(on ? "on" : "off", on), (_e, cx) => view.setSwitch(which, cx));
}

function spaceChips() {
  const hidden = archivedIds(shared("office.archive"));
  const list = spaces().filter((s) => !hidden.has(s.id));
  const shown = list.slice(0, 4);
  const chips = shown.map((space) => stop(div().id(`space-${safeId(space.id)}`).px(8).h(22).flex().items_center().rounded(11)
    .bg(space.active ? C.hover : C.chip)
    .text_size(ts("xs")).font_weight(600).text_color(space.active ? C.ink : C.soft)
    .cursor_pointer()
    .on_click(() => run("space.select", { id: space.id }))
    .child(truncate(space.name || "space", 16))));
  if (list.length > shown.length) chips.push(div().text_size(ts("xs")).text_color(C.dim).child(`+${list.length - shown.length}`));
  return chips;
}

function windowButtons(os) {
  const btn = (id, label, command) => stop(div().id(id).w(22).h(22).flex().items_center().justify_center()
    .rounded(4).text_size(ts("sm")).text_color(C.soft).cursor_pointer()
    .hover((s) => s.bg(C.hover))
    .on_click(() => run(command))
    .child(label));
  return h_flex().gap(2).children([
    btn("win-min", "–", "window.minimize"),
    btn("win-max", os?.maximized ? "❐" : "□", "window.maximize"),
    btn("win-close", "×", "window.close"),
  ]);
}

// The rail's buttons: plain, or the frame's buttons in a framed theme.
function railButton(id, label, opts, action) {
  const sk = railSkin(opts);
  const base = div().id(id).px(10).h(24).flex().items_center().text_size(ts("sm")).font_weight(opts.go ? 700 : 600).cursor_pointer().on_click(() => action());
  if (!sk) return stop(base.rounded(6).bg(opts.go ? C.accent : C.chip).text_color(opts.go ? C.accentInk : C.ink).child(label));
  return stop(sk.style(base).text_color(sk.ink).when(sk.mono, (el) => el.font_family(MONO)).child(label).when(!!sk.corner, (el) => el.child(sk.corner)));
}

// The rail's Team menu: + Hire (a terminal or agent in the shown space) and
// Standup (ask the idle desks what they are doing).
export function drawTeam(view) {
  const active = spaces().find((s) => s.active);
  const row = (id, label, hint, color, action) => stop(v_flex().id(id).px(10).py(5).gap(1).rounded(6).cursor_pointer()
    .when(!demoOn(), (el) => el.hover((s) => s.bg(C.pick)))
    .on_click(() => action())
    .child(div().text_size(ts("sm")).font_weight(700).text_color(color).whitespace_nowrap().child(label))
    .child(div().text_size(ts("xs")).text_color(C.dim).whitespace_nowrap().child(hint)));
  return v_flex().id("office-team").w_full().p(6).gap(2).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(demoRing("team-hire", row("team-hire", "+ Hire", `A terminal or agent in ${truncate(active?.name || "this space", 18)}`, C.good, () => view.teamHire(active?.id || null))))
    .child(row("team-standup", "Standup", "Ask the idle desks what they are doing", C.ink, () => view.teamStandup()))
    .child(((count) => row("team-rehire", `Re-hire · ${count}`, "Bring an agent back in its conversation",
      count === "none closed" ? C.dim : C.ink, () => view.teamRehire(active?.id || null)))(teamCountText(shared(CLOSED_DOC), active?.id || null)));
}

// The tour (tour.js): one card at a time, its picture (an animated GIF inside
// the mod, at PICTURE size so nothing moves while it loads), its title and a
// few lines; Back, Next (Show me on the cover) and, on the last card, Got it;
// Skip tour; and a "Don't show this again" box with the way back under it. view.tourCard and
// view.tourNever are the dialog's own state.
export function drawTour(view) {
  const n = TOUR_CARDS.length;
  // The card shown: the dialog's own, else the one it was opened on (props.card).
  const i = Math.min(Math.max(0, Number.isInteger(view.tourCard) ? view.tourCard : Number(props()?.card) || 0), n - 1);
  const card = TOUR_CARDS[i];
  const b = tourButtons(i, TOUR_CARDS);
  const go = (k, cx) => { view.tourCard = Math.min(Math.max(0, i + k), n - 1); if (cx) cx.notify(); };
  const close = () => view.closeTour(view.tourNever === true);
  const never = view.tourNever === true;
  const check = stop(h_flex().id("tour-never").gap(8).items_center().cursor_pointer()
    .on_click((_e, cx) => { view.tourNever = !never; cx.notify(); })
    .child(div().size(14).flex_none().flex().items_center().justify_center().rounded(3).border(1).border_color(never ? C.accent : C.soft).bg(never ? C.accent : "#00000000")
      .when(never, (el) => el.child(div().text_size(ts("xs")).font_weight(800).text_color(C.accentInk).child("✓"))))
    .child(div().text_size(ts("sm")).text_color(C.ink).child("Don't show this again")));
  const key = (id, label, color, action) => wideKey(id, label, color, (cx) => action(cx));
  return v_flex().id("office-tour").size_full().p(18).gap(10).rounded(12).bg(C.card).border(1).border_color(C.line).text_color(C.ink)
    // The cover has no counter; the how-to cards count among themselves.
    .when(!!b.counter, (el) => el.child(div().w_full().text_size(ts("sm")).text_color(C.dim).child(`Tour · ${b.counter}`)))
    .child(div().text_size(ts("lg")).font_weight(800).text_color(C.ink).child(card.title))
    // At the GIF's own pixels (the office scales every size by K; this one is undone), so it stays sharp.
    .child(h_flex().flex_none().w(TOUR_PICTURE.w / K).h(TOUR_PICTURE.h / K).items_center().justify_center()
      .child(div().flex_none().w(card.w / K).h(card.h / K).rounded(8).overflow_hidden().bg(C.chip)
        .child(image(card.gif).w(card.w / K).h(card.h / K))))
    .child(div().w_full().text_size(ts("sm")).text_color(C.ink).child(card.body))
    .child(div().flex_1())
    .child(v_flex().gap(4).child(check).child(div().pl(22).text_size(ts("xs")).text_color(C.dim).child(TOUR_REOPEN)))
    .child(h_flex().w_full().gap(8).items_center()
      .when(b.skip, (el) => el.child(key("tour-skip", "Skip tour", C.dim, () => close())))
      .child(div().flex_1())
      .when(b.back, (el) => el.child(key("tour-back", "Back", C.soft, (cx) => go(-1, cx))))
      .when(b.next, (el) => el.child(key("tour-next", b.nextLabel, C.good, (cx) => go(1, cx))))
      .when(b.done, (el) => el.child(key("tour-done", "Got it", C.good, () => close()))));
}

// How much of the rail fits. The panel keys (Artifacts, Files, Changes) and the
// arrows are the last to give way: first the filter box shrinks, then Team
// and Threads go icon-only and the filter box becomes an icon; only then
// does the Artifacts key lose its word, then the keys sit closer, then Team,
// the filter icon, Threads and the arrows go in turn. There is no space / tab
// name: the header's space menu and Herdr's tab bar show both, so the filter
// box has that room. Thresholds are the rail's width in design points
// (drawRail measures it, view.railResized).
export const RAIL_STEPS = [
  { level: 0, min: 780 }, // everything, the filter box between 80 and 280 wide
  { level: 1, min: 520 }, // Team and Threads icon only (the filter box has the room a space / tab name took)
  { level: 2, min: 450 }, // the filter box is an icon
  { level: 3, min: 345 }, // Artifacts: icon and badge only
  { level: 4, min: 305 }, // the keys sit closer
  { level: 5, min: 235 }, // no filter icon and no Team
  { level: 6, min: 190 }, // no Threads key either (the dock has its own close button)
  { level: 7, min: 0 }, // not even the arrows: only Artifacts, Files and Changes are left
];
export function railLevel(width) {
  if (!Number.isFinite(width) || width <= 0) return 0;
  return (RAIL_STEPS.find((s) => width >= s.min) || RAIL_STEPS[RAIL_STEPS.length - 1]).level;
}

function railIconKey(id, icon, tip, onClick, extra = null, on = false, tight = false) {
  const sk = railSkin({ on });
  const ink = sk ? sk.ink : on ? C.ink : C.soft;
  const base = h_flex().id(id).flex_none().h(24).px(tight ? 5 : 8).gap(tight ? 3 : 5).items_center().justify_center().cursor_pointer();
  return stop((sk ? sk.style(base) : base.rounded(6).bg(on ? C.pick : C.chip).hover((s) => s.bg(C.hover)))
    .tooltip(tip)
    .on_click(() => onClick())
    .child(svg(icon).size(13).text_color(ink))
    .when(!!extra, (el) => el.child(extra))
    .when(!!sk?.corner, (el) => el.child(sk.corner)));
}

export function drawRail(view) {
  const level = railLevel(view.railW);
  const filter = Input.new(view.filterInput).id("office-filter").h(24).px(8).rounded(6).border(1).border_color(C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink);
  // With the filter asked for on a narrow rail it takes the room of the two buttons.
  const filtering = level >= 2 && view.filterOpen;
  const live = threadsShared().filter((t) => ["open", "waiting"].includes(threadState(t))).length;
  const query = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
  const tight = level >= 4;
  const row = h_flex().id("office-rail").size_full().items_center().px(tight ? 6 : 10).gap(tight ? 3 : 8).bg(C.header).overflow_hidden()
    .on_size_change((size, cx) => view.railResized(size, cx));
  if (filtering) {
    row.child(filter.flex_1().min_w(60))
      .child(railIconKey("filter-close", "mods/office/assets/icons/close.svg", "Close the filter", () => view.toggleRailFilter()));
  } else {
    // Team and Threads first, then the filter taking the rest of the row (or,
    // narrower, its icon). The order here is the order on screen and the
    // order Tab moves through.
    if (level < 5) row.child(level < 1
      ? railButton("team-btn", "Team ▾", {}, () => view.openTeam()).on_mouse_down("left", (e) => view.teamAt(e))
      : railIconKey("team-btn", "mods/office/assets/icons/team.svg", "Team: hire or ask for a standup", () => view.openTeam(), div().text_size(ts("xs")).text_color(C.soft).child("▾"), false, tight).on_mouse_down("left", (e) => view.teamAt(e)));
    if (level < 6) row.child(level < 1
      ? threadsButton(view)
      : railIconKey("threads-btn", "mods/office/assets/icons/threads.svg", threadsDock().on ? "Hide Threads" : "Conversations between agents", () => view.toggleThreads(),
        live > 0 ? div().px(5).h(16).flex().items_center().rounded(8).bg(statusOf("working").fg).text_size(ts("xs")).font_weight(800).text_color(C.bg).child(String(live)) : null, threadsDock().on, tight));
    if (level < 2) row.child(filter.flex_1().min_w(80));
    else if (level < 5) row.child(railIconKey("filter-btn", "mods/office/assets/icons/search.svg", query ? `Filter: ${query}` : "Filter names, tabs, status", () => view.toggleRailFilter(), query ? div().w(6).h(6).rounded(3).bg(C.accent) : null, !!query, tight));
  }
  // The filter box takes the rest itself; otherwise a spacer pushes the panel keys right.
  if (filtering || level >= 2) row.child(div().flex_1().min_w(0));
  // While macOS blocks the folder the panels would show, they could only show
  // it as empty: their buttons give way to the warning (and its dialog).
  if (view.access?.verdict === "blocked") row.child(accessWarning(view));
  // Artifacts, Files, Changes: the panel's keys together, then the arrows.
  row.child(h_flex().flex_none().gap(tight ? 3 : 4).items_center()
    .when(artifactsKeyOn(), (el) => el.child(artifactsButton(view, level >= 3)))
    .when(view.access?.verdict !== "blocked" && !!panelButtons(), (el) => el.child(panelButtons())));
  if (level < 7) row.child(div().flex_none().child(floorToggle(view)));
  return row;
}

// ---- Type scale -------------------------------------------------------------
// One scale for all of the office's own UI text, in every theme. sm matches the
// text of Herdr's own panels (its Files and Changes mods draw at 13; the mod API
// exposes no UI font size, so 13 is used). The office multiplies every pixel
// value by its zoom (scale.js), so ts() divides that back out: the text comes
// out at these sizes exactly. Text drawn inside the office picture (desk plates,
// monitors, room labels, floor bubbles) keeps its own sizes and zooms with it.
const SM = 13;
export const TYPE = { xs: SM - 2, sm: SM, md: SM + 1, lg: SM + 3 };
export const ts = (name) => (TYPE[name] || SM) / (scaleNow() || 1);

// ---- Conversations between agents (threads.js) ------------------------------

// The summaries the rail shares (threadsum.js): no messages. The shown
// thread's messages come from view.currentThread().
const threadsShared = () => {
  const list = shared("office.threads");
  return Array.isArray(list) ? list : [];
};

// "Threads couldn't refresh" beside the title while the rail's last read of the
// list failed, or this view could not read the shown thread. What was read
// before stays on screen.
const refreshEl = (view) => {
  const text = refreshNote(shared("office.threadsError")) || (view.fullError ? REFRESH_NOTE : "");
  return text
    ? [div().id("threads-refresh-note").flex_none().px(6).h(18).flex().items_center().rounded(5).bg(C.chip)
      .text_size(ts("xs")).font_weight(700).text_color(C.bad)
      .tooltip("The last read of the threads failed. What was read before is shown; it tries again every few seconds.")
      .child(text)]
    : [];
};

const THREAD_LOOK = {
  open: { label: "OPEN", color: () => statusOf("working").fg },
  waiting: { label: "WAITING", color: () => statusOf("blocked").fg },
  done: { label: "DONE", color: () => statusOf("done").fg },
  blocked: { label: "BLOCKED", color: () => statusOf("blocked").fg },
  failed: { label: "FAILED", color: () => C.bad },
};
const threadLook = (t) => THREAD_LOOK[threadState(t)] || THREAD_LOOK.open;

// Threads lives in its own column at the left of the main row, "threads-dock",
// independent of the right-hand Files/Changes panel. A layout without that
// column has only the floating window.
export function threadsDock() {
  let root = null;
  try {
    root = layout();
  } catch {
    root = null;
  }
  const col = findNode(root, "threads-dock");
  return { has: !!col, on: !!col && !col.hidden };
}

// The rail's way in: how many conversations are still going. Like Files and
// Changes it shows or hides its tab when the layout has one.
function threadsButton(view) {
  const list = threadsShared();
  const live = list.filter((t) => ["open", "waiting"].includes(threadState(t))).length;
  const on = threadsDock().on;
  const sk = railSkin({ on });
  const ink = sk ? sk.ink : on ? C.ink : C.soft;
  const base = h_flex().id("threads-btn").h(24).px(8).gap(6).items_center().cursor_pointer();
  return stop((sk ? sk.style(base) : base.rounded(6).bg(on ? C.pick : C.chip).hover((s) => s.bg(C.hover)))
    .tooltip(on ? "Hide Threads" : "Conversations between agents")
    .on_click(() => view.toggleThreads())
    .child(svg("mods/office/assets/icons/threads.svg").size(13).text_color(ink))
    .child(div().text_size(ts("sm")).text_color(ink).when(!!sk?.mono, (el) => el.font_family(MONO)).child("Threads"))
    .when(live > 0, (el) => el.child(div().px(5).h(16).flex().items_center().rounded(8).bg(statusOf("working").fg).text_size(ts("xs")).font_weight(800).text_color(C.bg).child(String(live))))
    .when(!!sk?.corner, (el) => el.child(sk.corner)));
}

// The Artifacts key: the panel's third tab, with the number of artifacts that
// are new or changed since the person last had the view open. A layout with
// no such tab (an older or hand-edited copy) still gets the key, which then
// opens the view in a window.
const artifactsKeyOn = () => !demoOn();

function artifactsButton(view, compact = false) {
  const on = view.artifactsShown();
  const count = badgeCount(shared("office.artifacts"), shared("office.artifacts.seen"));
  const sk = railSkin({ on });
  const ink = sk ? sk.ink : on ? C.ink : C.soft;
  const base = h_flex().id("artifacts-btn").flex_none().h(24).px(8).gap(6).items_center().cursor_pointer();
  return stop((sk ? sk.style(base) : base.rounded(6).bg(on ? C.pick : C.chip).hover((s) => s.bg(C.hover)))
    .tooltip(on ? "Hide Artifacts" : count > 0 ? `${count} new or changed` : "Documents, pictures, diffs and links agents made")
    .on_click(() => view.toggleArtifacts())
    .child(svg("mods/office/assets/icons/artifacts.svg").size(13).text_color(ink))
    .when(!compact, (el) => el.child(div().text_size(ts("sm")).text_color(ink).when(!!sk?.mono, (el2) => el2.font_family(MONO)).child("Artifacts")))
    .when(count > 0, (el) => el.child(div().px(5).h(16).flex().items_center().rounded(8).bg(C.accent).text_size(ts("xs")).font_weight(800).text_color(C.accentInk).child(count > 99 ? "99+" : String(count))))
    .when(!!sk?.corner, (el) => el.child(sk.corner)));
}

// Who wrote a message: a desk's own person when it is one of the floor's
// terminals, otherwise a stable pick from the cast, so a name always has the
// same face. "you" is the person.
// `saved` is the name kept when the message was written ({ name, helper } from
// savedName): used when the terminal is gone, so a finished helper keeps its name.
function speaker(name, saved = null) {
  if (name === "you") return { label: "you", plain: "you", art: null };
  const casts = shared("office.cast") || {};
  const known = agentOf(name);
  const cast = known ? castByIndex(casts[name]) : CAST[fnv(String(name)) % CAST.length];
  if (known) {
    const plain = personName(known, paneOfTerminal(name), cast);
    return { label: plain, plain, art: `${cast.id}-sit` };
  }
  // No desk: a helper (a terminal started with `hc run`) is in terminals() with
  // the name it was given, not in agents().
  const term = termOf(name);
  if (term) {
    const plain = String(term.name || name);
    return { label: term.parent ? `Helper: ${plain}` : plain, plain, art: `${cast.id}-sit` };
  }
  if (saved && saved.name) return { label: savedLabel(saved, name), plain: saved.name, art: `${cast.id}-sit` };
  return { label: name, plain: name, art: `${cast.id}-sit` };
}

// The name an artifact's author goes by: the desk or helper name the floor shows
// (as the Threads view does) for a terminal of this computer, else the name the
// artifact was saved with, else the address.
export function artifactWho(by, name = null, machine = null) {
  if (!machine && by && by !== "you" && (agentOf(by) || termOf(by))) {
    const plain = speaker(by).plain;
    if (plain && plain !== by) return plain;
    // A shell at a desk is named by its cast (personName), as the floor does.
    const idx = (shared("office.cast") || {})[by];
    if (Number.isInteger(idx)) return castByIndex(idx).name;
  }
  // A machine's artifact saved without a name: that machine's own floor name for
  // the address (its office.settings, read with the artifacts index), else the address.
  if (machine && !name && by) {
    // The desk as this floor shows it (machine/address), when it is on the floor now.
    const here = `${machine}/${by}`;
    if (by !== "you" && !String(by).includes("/") && agentOf(here)) {
      const plain = speaker(here).plain;
      if (plain && plain !== here) return plain;
    }
    const far = (shared("office.artifactNames") || {})[machine];
    if (far && typeof far[by] === "string" && far[by]) return far[by];
  }
  return name || by || "someone";
}

// Live desk or terminal for a member, or null when it is gone.
function liveMember(address) {
  if (!address || address === "you") return null;
  const casts = shared("office.cast") || {};
  const known = agentOf(address);
  if (known) return { name: personName(known, paneOfTerminal(address), castByIndex(casts[address])), helper: false };
  const term = termOf(address);
  if (!term) return null;
  return { name: String(term.name || ""), helper: !!term.parent };
}

// The participant line under a thread title and on its list row: names, not
// addresses, helpers grouped, and "+N" when there are many, with the full
// list as the tooltip.
function threadParticipants(thread) {
  const people = (thread?.members || []).map((m) => memberName(thread, m, liveMember(m)));
  return participantsLine(people);
}

function ago(at) {
  const mins = Math.floor((Date.now() - (Number(at) || 0)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

// A thread kept on another machine's core (threads.js): its machine, small.
function machineBadge(machine) {
  return div().flex_none().px(5).h(16).flex().items_center().rounded(4).border(1).border_color(C.line)
    .text_size(ts("xs")).text_color(C.dim).tooltip(`Kept on ${machine}`).child(truncate(String(machine), 16));
}

function threadRow(t, on, view) {
  const look = threadLook(t);
  const last = lastMessage(t);
  const count = messageCount(t);
  const who = threadParticipants(t);
  return stop(v_flex().id(`thread-${safeId(t.id)}`).w_full().p(8).gap(3).rounded(8).cursor_pointer()
    .bg(on ? C.pick : "#00000000").hover((s) => s.bg(on ? C.pick : C.hover))
    .on_click((_e, cx) => view.pickThread(t.id, cx))
    .child(h_flex().gap(6).items_center()
      .child(div().size(7).flex_none().rounded(4).bg(look.color()))
      .child(div().flex_1().min_w(0).truncate().text_size(ts("md")).font_weight(700).text_color(C.ink).child(t.topic))
      .when(!!t.machine, (el) => el.child(machineBadge(t.machine))))
    .child(div().id(`thread-who-${safeId(t.id)}`).pl(13).truncate().text_size(ts("xs")).text_color(C.dim).tooltip(who.full).child(who.text))
    .child(h_flex().pl(13).gap(6)
      .child(div().text_size(ts("xs")).font_weight(800).text_color(look.color()).child(look.label))
      .child(div().text_size(ts("xs")).text_color(C.dim).child(last ? `${count} messages · ${ago(last.at)}` : "no messages"))));
}

const KIND_COLOR = {
  ask: () => C.soft,
  question: () => statusOf("blocked").fg,
  answer: () => statusOf("done").fg,
  status: () => C.dim,
  note: () => C.dim,
  result: () => statusOf("working").fg,
};

// Text with its http(s) links drawn as links: accent colour, underlined while
// hovered, the full URL as the tooltip, a click opens it.
// A line with links is drawn as one wrapping paragraph: each word is its own
// piece in a wrapping row (GPUI cannot wrap mixed text and elements as one
// run). A link is split into pieces at its break points (urlChunks), and the
// pieces wrap like words, so a long link is shown in full. Only a plain word
// longer than the box, or a link piece wider than the column, shrinks and is
// cut with an ellipsis instead of running out of it.
const URL_CHUNK = 20;
function urlChunks(url) {
  // Where a reader expects a link to break: after a slash (not inside the
  // scheme's "//"), and, only in a segment longer than URL_CHUNK, after
  // . - _ ? & = #. A file's ending of three characters or fewer (".md")
  // stays with the name before it. Never inside a word.
  const atoms = [];
  for (const seg of String(url).split(/(?<=[^/:]\/)/)) {
    if (seg.length <= URL_CHUNK) {
      atoms.push(seg);
      continue;
    }
    const bits = seg.split(/(?<=[.\-_?&=#])/);
    const kept = [];
    for (const bit of bits) {
      if (kept.length && !bit.includes("/") && bit.length <= 3) kept[kept.length - 1] += bit;
      else kept.push(bit);
    }
    atoms.push(...kept);
  }
  // Join neighbours into pieces of up to URL_CHUNK characters, so a link is
  // a few pieces, not one per word; a piece still only ends at a break point.
  const out = [];
  for (const atom of atoms) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + atom.length <= URL_CHUNK) out[out.length - 1] = last + atom;
    else out.push(atom);
  }
  return out;
}

const TOKENS = new Map();
function linkTokens(text) {
  const key = String(text);
  const hit = TOKENS.get(key);
  if (hit) return hit;
  const toks = [];
  for (const p of splitLinks(key)) {
    if (p.url) {
      // A link is drawn in short pieces that break only where a reader expects
      // it (see urlChunks), so a long one wraps inside the box instead of being
      // cut: a cut link left a gap before the text right after it. The
      // scheme stays with the host (no break after "//").
      const parts = urlChunks(p.url);
      const u = toks.filter((t) => t.url && t.chunk === 0).length;
      parts.forEach((c, j) => toks.push({ text: c, url: p.url, u, space: false, chunk: j, last: j === parts.length - 1 }));
      continue;
    }
    for (const bit of p.text.split(/(\s+)/)) {
      if (!bit) continue;
      if (/^\s+$/.test(bit)) {
        if (toks.length) toks[toks.length - 1].space = true;
        continue;
      }
      toks.push({ text: bit, space: false });
    }
  }
  if (TOKENS.size > 400) TOKENS.delete(TOKENS.keys().next().value);
  TOKENS.set(key, toks);
  return toks;
}

// The width of a space at the message size, measured on screen (10 screen px
// at 2.4 px per px), in the mod's own units before its 1.15 scale.
const SPACE_PX = 3.6;

function linkedText(view, text, id) {
  const toks = linkTokens(text);
  if (!toks.some((t) => t.url)) return div().w_full().text_size(ts("sm")).line_height(1.45).text_color(C.bubbleInk).child(String(text));
  // Pieces with no space between them ("(" + link + "):") wrap together.
  const groups = [];
  for (const t of toks) {
    const last = groups[groups.length - 1];
    if (last && !last.space && !(t.url && t.chunk > 0)) last.toks.push(t);
    else groups.push({ toks: [t], space: false });
    groups[groups.length - 1].space = t.space;
  }
  // The space after a word is a real one, drawn by the font as part of the
  // word (a no-break space, so it is not trimmed), so the gaps match a plain
  // line exactly. After a link it is a margin as wide as the font's space, so
  // the link's underline stops at the link. A link's pieces share one hover,
  // so the whole link underlines together.
  const SP = "\u00a0";
  const words = (t, k, spaced) => (t.url
    ? linkPart(view, t.url, `${id}-${k}`, t.text, `link-${safeId(id)}-u${t.u}`)
    : div().text_size(ts("sm")).line_height(1.45).text_color(C.bubbleInk).child(spaced ? t.text + SP : t.text));
  let k = 0;
  return h_flex().w_full().min_w(0).flex_wrap().items_start()
    .children(groups.map((g) => {
      // Only a plain word longer than the box can be is cut; links wrap.
      const long = g.toks.some((t) => !t.url && t.text.length > 32);
      const lastUrl = !!g.toks[g.toks.length - 1].url;
      const pieces = g.toks.map((t, n) => {
        const el = words(t, k++, g.space && n === g.toks.length - 1 && !t.url);
        return g.toks.length === 1 ? el : !t.url && t.text.length > 32 ? el.min_w(0).truncate() : el.flex_none();
      });
      const one = pieces.length === 1 ? pieces[0] : h_flex().items_start().children(pieces);
      // Safety net for a column narrower than a link piece: it may shrink and
      // be cut, rather than run out of the box.
      if (!long && g.toks.some((t) => t.url)) return one.min_w(0).when(pieces.length === 1, (el) => el.truncate()).when(g.space && lastUrl, (el) => el.mr(SPACE_PX));
      return one.when(!long, (el) => el.flex_none()).when(long, (el) => el.min_w(0).when(pieces.length === 1, (e2) => e2.truncate()))
        .when(g.space && lastUrl, (el) => el.mr(SPACE_PX));
    }));
}

function linkPart(view, url, id, label = url, hoverKey = null) {
  const key = `link-${safeId(id)}`;
  const hk = hoverKey || key;
  const hot = view.hoverLink === hk;
  return stop(div().id(key).cursor_pointer().text_size(ts("sm")).line_height(1.45).text_color(statusOf("done").fg)
    .when(hot, (el) => el.underline())
    .tooltip(url)
    .on_hover((on, cx) => view.setHoverLink(on ? hk : null, cx))
    .on_click((_e, cx) => view.openLink(url, cx))
    .child(label));
}

// Message text as written: a line break is a line break, a blank line a gap,
// "- " / "* " lines are bullets and "1." / "(1)" lines numbered items, indented.
// A message's lines, read once per text and kept (a thread is redrawn many
// times a second while it animates, and long pastes made that too slow: Herdr
// interrupted the render and kept showing the last frame).
const PARSED = new Map();
function parseLines(text) {
  const key = String(text || "");
  const hit = PARSED.get(key);
  if (hit) return hit;
  const out = [];
  for (const raw of key.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) {
      if (out.length && out[out.length - 1].kind !== "gap") out.push({ kind: "gap" });
      continue;
    }
    let m = /^\s*[-*]\s+(.*)$/.exec(line);
    if (m) { out.push({ kind: "item", marker: "•", body: m[1], links: splitLinks(m[1]).some((p) => p.url) }); continue; }
    m = /^\s*(\d+\.|\(\d+\))\s+(.*)$/.exec(line);
    if (m) { out.push({ kind: "item", marker: m[1], body: m[2], links: splitLinks(m[2]).some((p) => p.url) }); continue; }
    const links = splitLinks(line).some((p) => p.url);
    // Plain lines in a row without links share one text element.
    const prev = out[out.length - 1];
    if (!links && prev && prev.kind === "text" && !prev.links) prev.body += "\n" + line;
    else out.push({ kind: "text", body: line, links });
  }
  if (PARSED.size > 400) PARSED.delete(PARSED.keys().next().value);
  PARSED.set(key, out);
  return out;
}

// How many lines, and characters, of a message show before "Show all"
// (text.js foldLines).
const LINES_SHOWN = 24;

// What a message attached (artifacts: [{ id, v }]): one chip each, a click
// opens the Artifacts view at that artifact. One this office does not know
// (another machine's not read yet, or gone) says so and does nothing.
function artifactChips(view, m, mid) {
  if (!Array.isArray(m.artifacts) || !m.artifacts.length) return [];
  const index = shared("office.artifacts");
  const entries = Array.isArray(index) ? index : [];
  return m.artifacts.map((ref, n) => {
    const entry = entries.find((e) => e.id === ref.id) || null;
    const chip = chipOf(ref, entry ? { ...entry, name: artifactWho(entry.by, entry.name, entry.machine) } : null);
    const live = chip.state === "ok";
    const base = h_flex().id(`${mid}-art-${n}`).gap(8).items_center().px(8).py(5).rounded(8).bg(C.chip).border(1).border_color(C.line).max_w(360)
      .when(live, (el) => el.cursor_pointer().hover((s2) => s2.bg(C.hover)).on_click(() => view.showArtifacts({ id: ref.id, v: ref.v, machine: entry?.machine || null })));
    return stop(base
      .child(svg(kindIcon(chip.kind)).size(15).text_color(live ? C.soft : C.dim))
      .child(v_flex().min_w(0).gap(1)
        .child(div().text_size(ts("sm")).font_weight(700).text_color(live ? C.ink : C.dim).truncate().child(chip.title))
        .child(div().text_size(ts("xs")).text_color(C.dim).truncate().child([chip.meta, chip.line].filter(Boolean).join(" · ")))));
  });
}

function messageText(view, text, mid) {
  const lines = parseLines(text);
  const open = !!(view.expanded && view.expanded.has(`${mid}:${String(text || "").length}`));
  const fold = foldLines(lines, LINES_SHOWN, CHARS_SHOWN);
  const count = fold.lines;
  const shown = open ? lines : fold.shown;
  const body = (l, n) => (l.links ? linkedText(view, l.body, `${mid}-${n}`) : div().w_full().text_size(ts("sm")).line_height(1.45).text_color(C.bubbleInk).child(l.body));
  return v_flex().w_full().gap(1)
    .children(shown.map((l, n) => {
      if (l.kind === "gap") return div().h(8);
      if (l.kind === "item") {
        return h_flex().w_full().gap(6).pl(10).items_start()
          .child(div().flex_none().min_w(14).text_size(ts("sm")).line_height(1.45).text_color(C.dim).child(l.marker))
          // A column, not a plain box: its child (a wrapping row of words, when
          // the item has a link) is then held to the column's width, as a
          // paragraph is, instead of growing to its widest piece.
          .child(v_flex().flex_1().min_w(0).child(body(l, n)));
      }
      return body(l, n);
    }))
    .when(fold.cut, (el) => el.child(stop(div().id(`more-${safeId(mid)}`).cursor_pointer().text_size(ts("xs")).font_weight(700).text_color(C.soft)
      .on_click((_e, cx) => view.toggleLines(`${mid}:${String(text || "").length}`, cx))
      .child(open ? "Show less" : count > LINES_SHOWN ? `Show all ${count} lines` : "Show all"))));
}

function messageBubble(view, m, i, thread) {
  if (consoleFrame()) return consoleRow(view, m, i, thread);
  if (neon()) return neonRow(view, m, i, thread);
  if (crt()) return crtRow(view, m, i, thread);
  const who = speaker(m.from, savedName(thread, m));
  const isResult = m.kind === "result";
  const resultColor = m.state === "failed" ? C.bad : m.state === "blocked" ? statusOf("blocked").fg : statusOf("done").fg;
  return h_flex().id(`msg-${i}`).w_full().gap(6).items_start()
    .child(div().flex_none().size(26).rounded(13).bg(C.chip).overflow_hidden().flex().items_center().justify_center()
      .when(!!who.art, (el) => el.child(image(art(who.art)).w(22).h(26)))
      .when(!who.art, (el) => el.child(div().text_size(ts("xs")).font_weight(700).text_color(C.ink).child("you"))))
    .child(v_flex().flex_1().min_w(0).gap(4).px(9).py(10).rounded(10)
      .bg(isResult ? C.chip : C.bubble).border(1).border_color(isResult ? resultColor : C.line)
      .child(h_flex().gap(8).items_center()
        .child(consoleFrame()
          ? div().px(8).h(16).flex().items_center().rounded(8).bg(bar(fnv(String(m.from)) % 4)).text_size(ts("xs")).font_weight(900).text_color(C.bg).child(truncate(who.label, 24).toUpperCase())
          : div().text_size(ts("md")).font_weight(800).text_color(C.ink).child(truncate(who.label, 24)))
        .child(div().px(5).h(18).flex().items_center().rounded(4).border(1).border_color((KIND_COLOR[m.kind] || KIND_COLOR.note)())
          .text_size(ts("xs")).font_weight(800).text_color((KIND_COLOR[m.kind] || KIND_COLOR.note)()).child(m.kind.toUpperCase()))
        .when(m.failed === true, (el) => el.child(div().text_size(ts("xs")).font_weight(800).text_color(C.bad).child("NOT SENT")))
        .when(isResult, (el) => el.child(div().text_size(ts("xs")).font_weight(800).text_color(resultColor).child(String(m.state || "done").toUpperCase())))
        .child(div().flex_1())
        .child(div().text_size(ts("xs")).text_color(C.dim).child(ago(m.at))))
      .child(messageText(view, m.text, `m${i}`))
      .children(artifactChips(view, m, `m${i}`))
      .when(Array.isArray(m.links) && m.links.length > 0, (el) => el.children(m.links.map((l, n) => (openableUrl(l) ? div().truncate().child(linkPart(view, String(l).trim(), `m${i}-l${n}`)) : div().text_size(ts("xs")).text_color(C.soft).truncate().child(l))))));
}

// Console-style message rows (a theme's threads.frame "console"). Each member keeps
// one bar colour for the whole thread, picked by member order (the owner, then
// the members), so a reply never changes anyone's colour. The person ("you")
// has a colour of their own and is mirrored to the right.
function memberColor(thread, from) {
  if (from === "you") return neon() ? statusOf("blocked").fg : statusOf("done").fg;
  const order = [thread?.from, ...(thread?.members || [])].filter((a, n, all) => a && a !== "you" && all.indexOf(a) === n);
  const at = order.indexOf(from);
  // Without a frame there are no bar colours: use the person's own body colour.
  if (!frameOf()) return castBody(String(speaker(from).art || "").replace(/-sit$/, ""));
  return bar(at >= 0 ? at : fnv(String(from)));
}

function kindPill(m) {
  const failed = m.failed === true || (m.kind === "result" && m.state === "failed");
  const strong = m.kind === "result" || failed;
  const color = failed ? C.bad
    : m.kind === "result" ? (m.state === "blocked" ? statusOf("blocked").fg : statusOf("working").fg)
      : (KIND_COLOR[m.kind] || KIND_COLOR.note)();
  const word = m.failed === true ? "NOT SENT" : m.kind === "result" && m.state && m.state !== "done" ? `RESULT · ${String(m.state).toUpperCase()}` : String(m.kind || "note").toUpperCase();
  return div().flex_none().px(8).h(18).flex().items_center().rounded(9).bg(color).text_size(ts("xs")).font_weight(strong ? 900 : 800).text_color(C.bg).child(word);
}

const CONSOLE_BLACK = "#000000";

// A kind as a bracket tag, [ASK], [RESULT · FAILED], in the kind's colour.
function bracketTag(m) {
  const failed = m.failed === true || (m.kind === "result" && m.state === "failed");
  const color = failed ? C.bad
    : m.kind === "result" ? (m.state === "blocked" ? statusOf("blocked").fg : statusOf("working").fg)
      : (KIND_COLOR[m.kind] || KIND_COLOR.note)();
  const word = m.failed === true ? "NOT SENT" : m.kind === "result" && m.state && m.state !== "done" ? `RESULT · ${String(m.state).toUpperCase()}` : String(m.kind || "note").toUpperCase();
  return div().flex_none().font_family(MONO).text_size(ts("xs")).font_weight(m.kind === "result" || failed ? 800 : 600).text_color(color).child(`[${word}]`);
}

// Retro's CRT rows: the name, time and kind in amber monospace on the glass,
// a faint amber rule down the left, and the text below in the normal font.
function crtRow(view, m, i, thread) {
  const mine = m.from === "you";
  const amber = bar(0);
  const who = speaker(m.from, savedName(thread, m));
  const failed = m.failed === true || (m.kind === "result" && m.state === "failed");
  const word = m.failed === true ? "NOT SENT" : m.kind === "result" && m.state && m.state !== "done" ? `RESULT · ${String(m.state).toUpperCase()}` : String(m.kind || "note").toUpperCase();
  return v_flex().id(`msg-${i}`).w_full().gap(3).pl(8).py(2).border_l(2).border_color(alpha(amber, mine ? "cc" : "55"))
    .child(h_flex().gap(8).items_center()
      .child(div().min_w(0).truncate().font_family(MONO).text_size(ts("md")).font_weight(700).text_color(amber).child(`${mine ? "<" : ">"} ${String(who.plain || who.label).toUpperCase()}`))
      .child(div().flex_none().font_family(MONO).text_size(ts("xs")).font_weight(m.kind === "result" || failed ? 800 : 500).text_color(failed ? C.bad : amber).child(`[${word}]`))
      .child(div().flex_1())
      .child(div().flex_none().font_family(MONO).text_size(ts("xs")).text_color(alpha(amber, "99")).child(ago(m.at))))
    .child(messageText(view, m.text, `m${i}`))
      .children(artifactChips(view, m, `m${i}`))
    .when(Array.isArray(m.links) && m.links.length > 0, (el) => el.children(m.links.map((l, n) => (openableUrl(l) ? div().truncate().child(linkPart(view, String(l).trim(), `m${i}-l${n}`)) : div().text_size(ts("xs")).text_color(C.soft).truncate().child(l)))));
}

// Cyberpunk's neon rows: a square box with one cut corner and a 1 px border in
// the speaker's colour, a faint second border as its glow, the name in
// monospace capitals after "//" with a glitch offset, and the kind in brackets.
// The person's own messages sit to the right.
function neonRow(view, m, i, thread) {
  const mine = m.from === "you";
  const col = memberColor(thread, m.from);
  const who = speaker(m.from, savedName(thread, m));
  const name = `// ${truncate(String(who.plain || who.label), 22).toUpperCase()}`;
  const inner = v_flex().relative().min_w(0).gap(4).px(9).py(8).border(1).border_color(col)
    .child(h_flex().gap(8).items_center().pr(8)
      .child(glitch(name, col, "md"))
      .child(div().flex_1())
      .child(div().flex_none().font_family(MONO).text_size(ts("xs")).text_color(C.dim).child(ago(m.at)))
      .child(bracketTag(m)))
    .child(messageText(view, m.text, `m${i}`))
      .children(artifactChips(view, m, `m${i}`))
    .when(Array.isArray(m.links) && m.links.length > 0, (el) => el.children(m.links.map((l, n) => (openableUrl(l) ? div().truncate().child(linkPart(view, String(l).trim(), `m${i}-l${n}`)) : div().text_size(ts("xs")).text_color(C.soft).truncate().child(l)))))
    .child(cutCorner(col, C.card, 10));
  // One box: the 1 px border with a faint fill as its glow, and one cut corner.
  // The indent is a spacer beside it, and the box takes the rest (flex_1,
  // min_w(0)), so both edges stay inside the frame on either side.
  const box = inner.flex_1().bg(alpha(col, "12"));
  const gap = div().flex_none().w(14);
  return h_flex().id(`msg-${i}`).w_full().items_start()
    .when(mine, (el) => el.child(gap).child(box))
    .when(!mine, (el) => el.child(box).child(gap));
}

function consoleRow(view, m, i, thread) {
  const mine = m.from === "you";
  const col = memberColor(thread, m.from);
  const who = speaker(m.from, savedName(thread, m));
  const term = mine ? null : termOf(m.from);
  const helper = term ? !!term.parent : m.helper === true;
  // The name bar: the plain name in uppercase, a small "helper" tag after it.
  const name = h_flex().flex_none().max_w(180).h(22).px(8).gap(5).items_center().bg(col)
    .when(!mine, (el) => el.rounded_tl(12))
    .when(mine, (el) => el.rounded_tr(12))
    .child(div().min_w(0).truncate().text_size(ts("md")).font_weight(900).text_color(CONSOLE_BLACK).child(String(who.plain || who.label).toUpperCase()))
    .when(helper, (el) => el.child(div().flex_none().text_size(ts("xs")).font_weight(700).text_color(CONSOLE_BLACK).opacity(0.6).child("helper")));
  // The inner corner where the name bar meets the rule: the bar's colour with a
  // black quarter circle cut out of it below the rule, so the two read as one.
  const joint = div().flex_none().w(10).h(22).bg(col)
    .child(div().w(10).h(18).mt(4).bg(CONSOLE_BLACK).when(!mine, (el) => el.rounded_tl(10)).when(mine, (el) => el.rounded_tr(10)));
  const time = div().flex_none().text_size(ts("xs")).text_color(C.dim).child(ago(m.at));
  const top = h_flex().w_full().h(22).items_start().gap(0)
    .when(!mine, (el) => el.child(name).child(joint).child(div().flex_1().min_w(8).h(4).bg(col)).child(h_flex().pl(6).gap(6).items_center().child(time).child(kindPill(m))))
    .when(mine, (el) => el.child(h_flex().pr(6).gap(6).items_center().child(kindPill(m)).child(time)).child(div().flex_1().min_w(8).h(4).bg(col)).child(joint).child(name));
  // Below it: the arm, a second inner corner where the arm meets the name bar,
  // and the text straight on black about 8 px from the arm.
  const corner = div().absolute().top(0).w(10).h(10).bg(col).when(!mine, (el) => el.left(14)).when(mine, (el) => el.right(14))
    .child(div().size_full().bg(CONSOLE_BLACK).when(!mine, (el) => el.rounded_tl(10)).when(mine, (el) => el.rounded_tr(10)));
  const arm = div().flex_none().w(14).min_h(14).bg(col).when(!mine, (el) => el.rounded_bl(8)).when(mine, (el) => el.rounded_br(8));
  const text = v_flex().flex_1().min_w(0).gap(4).py(6).when(!mine, (el) => el.pl(10)).when(mine, (el) => el.pr(10))
    .child(messageText(view, m.text, `m${i}`))
      .children(artifactChips(view, m, `m${i}`))
    .when(Array.isArray(m.links) && m.links.length > 0, (el) => el.children(m.links.map((l, n) => (openableUrl(l) ? div().truncate().child(linkPart(view, String(l).trim(), `m${i}-l${n}`)) : div().text_size(ts("xs")).text_color(C.soft).truncate().child(l)))));
  const below = h_flex().relative().w_full().items_stretch()
    .when(!mine, (el) => el.child(arm).child(text))
    .when(mine, (el) => el.child(text).child(arm))
    .child(corner);
  return v_flex().id(`msg-${i}`).w_full().child(top).child(below);
}

// The Threads dialog: every conversation on the left, the chosen one on the right.
// The dialog is a window the person can drag; this draws it plus handles on
// all four sides and corners that resize it (the left and top ones move its
// top-left too). While dragging, an outline and a readout show the size it
// will take on release (the window itself is reopened then; Herdr has no live
// resize, and an outline larger than the window is clipped).
const EDGE = 6;
const CORNER = 14;
function sizeHandle(view, dir, box, cursor) {
  return cursor(box(div().id(`threads-size-${dir}`).absolute()))
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      view.startSizing(e, cx, dir);
    });
}

export function drawThreads(view) {
  return resizable(view, div().id("office-threads-root").relative().size_full().rounded(10).border(consoleFrame() ? 0 : 1).border_color(C.line).overflow_hidden()
    .child(threadsBody(view)));
}

// The resize handles on a window's root (the Threads pop-out and the Agent
// Graph window): every edge and corner, the outline and readout while
// dragging, and the ◢ grip. The view's startSizing / moveSizing / endSizing
// (main.js) do the rest: on release the window reopens at the new size.
export function resizable(view, root) {
  const s = view.sizing;
  const to = s?.to;
  const handles = [
    sizeHandle(view, "t", (el) => el.top(0).left(CORNER).right(CORNER).h(EDGE), (el) => el.cursor_ns_resize()),
    sizeHandle(view, "b", (el) => el.bottom(0).left(CORNER).right(CORNER).h(EDGE), (el) => el.cursor_ns_resize()),
    sizeHandle(view, "l", (el) => el.left(0).top(CORNER).bottom(CORNER).w(EDGE), (el) => el.cursor_ew_resize()),
    sizeHandle(view, "r", (el) => el.right(0).top(CORNER).bottom(CORNER).w(EDGE), (el) => el.cursor_ew_resize()),
    sizeHandle(view, "tl", (el) => el.top(0).left(0).size(CORNER), (el) => el.cursor_nwse_resize()),
    sizeHandle(view, "tr", (el) => el.top(0).right(0).size(CORNER), (el) => el.cursor_nesw_resize()),
    sizeHandle(view, "bl", (el) => el.bottom(0).left(0).size(CORNER), (el) => el.cursor_nesw_resize()),
  ];
  return root
    .on_window_mouse_move((e, cx) => view.moveSizing(e, cx))
    .on_window_mouse_up("left", () => view.endSizing())
    // The outline sits where the window will be: shifted left or up when a
    // left or top handle grows it (that part is clipped until release).
    .when(!!to, (el) => el.child(div().absolute().top(to.y - s.oy).left(to.x - s.ox).w(to.w).h(to.h).rounded(10).border(2).border_color(statusOf("working").fg)))
    .when(!!to, (el) => el.child(div().absolute().bottom(34).right(12).px(6).py(2).rounded(6).bg(C.chip).text_size(ts("xs")).text_color(C.ink).child(`${to.w} × ${to.h}`)))
    .children(handles)
    .child(div().id("threads-grip").absolute().bottom(0).right(0).w(22).h(22).flex().items_end().justify_end().cursor_nwse_resize()
      .tooltip("Drag any edge or corner to resize")
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        view.startSizing(e, cx, "br");
      })
      .child(div().pr(5).pb(2).text_size(ts("sm")).text_color(C.dim).child("◢")));
}

// Who an @ can name: live terminals only (a removed helper that is still a
// thread member reaches nobody; its saved name still shows in messages), the
// thread's live members first, then everyone else. Within each group a helper
// follows its parent. Read from Herdr's own lists; nothing is run.
// The dimmed hint is the same kind of thing for every row: a helper says
// "helper of <parent>", anything else its tab, else its address.
function mentionHint(address) {
  const term = termOf(address);
  if (term && term.parent) return `helper of ${speaker(String(term.parent)).plain}`;
  const agent = agentOf(address);
  if (agent && agent.tab_name) return String(agent.tab_name);
  const pane = paneOfTerminal(address);
  if (pane) {
    for (const sp of spaces()) {
      const tab = (sp.tabs || []).find((t) => t.id === pane.tab);
      if (tab && tab.name) return String(tab.name);
    }
  }
  return address;
}

export function mentionCandidates(thread) {
  const live = [];
  const add = (address) => {
    if (address && address !== "you" && !live.includes(address)) live.push(address);
  };
  for (const a of agents()) add(a.address);
  for (const p of panes()) if (p.terminal) add(p.terminal);
  for (const t of terminals()) if (t && t.address && (!t.state || t.state === "live")) add(t.address);
  const parentOf = (a) => {
    const t = termOf(a);
    return t && t.parent ? String(t.parent) : null;
  };
  const members = (thread?.members || []).filter((m) => live.includes(m));
  const order = [...helpersAfterParents(members, parentOf), ...helpersAfterParents(live.filter((a) => !members.includes(a)), parentOf)];
  return order.map((address) => {
    const who = speaker(address, savedName(thread, address));
    return { address, label: who.label, name: who.plain.trim().replace(/\s+/g, "-"), hint: mentionHint(address) };
  });
}

function mentionMenu(view, input) {
  const mt = view.mention;
  if (!mt || !mt.items.length || (mt.input || view.threadInput) !== input) return null;
  return v_flex().id("mention-menu").w_full().max_h(180).overflow_y_scrollbar().p(4).gap(1).rounded(8).bg(C.card).border(1).border_color(C.line)
    .children(mt.items.map((it, i) => h_flex().id(`mention-${i}`).on_mouse_down("left", (_e, cx) => { view.menuPress = Date.now(); cx.stop_propagation(); }).px(8).h(24).gap(8).items_center().rounded(6).cursor_pointer()
      .border(1).border_color("#00000000")
      .relative()
      .when(i === mt.sel, (x) => x.bg(C.pick).border_color(C.accent).child(div().absolute().left(0).top(0).bottom(0).w(3).rounded_l(6).bg(C.accent)))
      .when(i !== mt.sel, (x) => x.hover((y) => y.border_color(C.soft)))
      .on_click((_e, cx) => view.acceptMention(i, cx))
      .child(div().text_size(ts("sm")).font_weight(700).text_color(C.ink).child(truncate(it.label, 24)))
      .child(div().flex_1().min_w(0).truncate().text_size(ts("xs")).text_color(C.dim).child(it.hint || it.address))));
}

const plusButton = (view) => iconButton("threads-new", "mods/office/assets/icons/plus.svg", "New thread", (cx) => view.openNewThread(cx));

const formLabel = (text) => div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(text);
const fieldLook = (el) => el.px(8).rounded(6).border(1).border_color(C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink);

// A new conversation: a topic, who it is with (@names, the same list as the
// reply box), and an optional first message.
function newThreadForm(view) {
  const f = view.newForm;
  const key = (id, label, bg, ink, action) => skinKey(div().id(id).on_click((_e, cx) => action(cx)), { go: bg === C.accent, under: C.card, h: 30, px: 14 },
    (sk) => [skinText(sk, label, "sm", 700)],
    (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(bg).text_size(ts("sm")).font_weight(700).text_color(ink).cursor_pointer().child(label));
  return v_flex().flex_1().min_h(0).p(16).gap(8).overflow_y_scrollbar()
    .child(div().text_size(ts("md")).font_weight(800).text_color(C.ink).child("New thread"))
    .child(formLabel("Topic"))
    .child(stop(div().child(fieldLook(Input.new(view.newTopic).id("new-topic").h(30)))))
    .child(formLabel("With (optional)"))
    .child(stop(div()
      .when(!!view.withFocus, (e2) => e2.track_focus(view.withFocus).on_key_down((e, cx) => view.mentionKey(e, cx)).on_key_up((e) => view.noteModifiers(e.modifiers)).on_modifiers_changed((e) => view.noteModifiers(e.modifiers ?? e)))
      .child(fieldLook(Input.new(view.newWith).id("new-with").h(30)))))
    .when(!!view.mention && view.mention.items.length > 0 && view.mention.input === view.newWith, (el) => el.child(mentionMenu(view, view.newWith)))
    .child(formLabel("First message (optional)"))
    .child(stop(div().child(fieldLook(Textarea.new(view.newFirst).id("new-first").py(6)))))
    .when(!!f.note, (el) => el.child(div().text_size(ts("xs")).text_color(/^Failed|^Nobody|^Give/.test(f.note) ? C.bad : C.dim).child(f.note)))
    .when(shared("office.allowSend") !== true, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).child("Answer for me is off (◐ menu): the first message is saved, not typed into anyone.")))
    .child(h_flex().gap(8)
      .child(key("new-start", "Start", C.accent, C.accentInk, (cx) => view.startNewThread(cx)))
      .child(key("new-cancel", "Cancel", C.chip, C.ink, (cx) => view.cancelNewThread(cx))));
}


const EMPTY_THREADS = () => v_flex().p(20).gap(8)
  .child(div().text_size(ts("sm")).text_color(C.soft).child("No conversations yet."))
  .child(div().text_size(ts("sm")).text_color(C.dim).line_height(1.45).child("Agents start one with office-say new \"<topic>\" --to <terminal> and add to it with office-say say <id> <kind> \"<text>\". For a look at made-up ones, run office-say demo."));

// The console-style frame some themes give the Threads view (theme.json
// "threads"): elbow bars, pill buttons, uppercase titles, speaker pills.
// Message bodies stay plain.
const frameOf = () => threadsFrame();
const consoleFrame = () => (frameOf()?.frame === "console" ? frameOf() : null);
const neon = () => (frameOf()?.frame === "neon" ? frameOf() : null);
const crt = () => (frameOf()?.frame === "crt" ? frameOf() : null);
const MONO = "Geist Mono";
const bar = (n) => {
  const f = frameOf();
  const bars = f ? f.bars : [];
  return bars.length ? bars[n % bars.length] : C.chip;
};
// Neon pieces (Cyberpunk's "neon" frame). GPUI has no clipping or rotation, so
// a cut corner is faked: a triangle in the background colour laid over the
// box's corner, and a diagonal line in the neon colour across it. The glow is a
// second, faint border around the first; the glitch is the same text twice
// more, offset by a pixel in cyan and magenta, behind it.
const alpha = (hex, a) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + a : hex);
const cutCorner = (color, under, size = 10) => div().absolute().top(0).right(0).w(size).h(size)
  .child(div().absolute().top(0).left(0).child(svg("mods/office/assets/icons/corner-fill.svg").size(size).text_color(under)))
  .child(div().absolute().top(0).left(0).child(svg("mods/office/assets/icons/corner-line.svg").size(size).text_color(color)));
const glitch = (text, color, size) => div().relative().flex_none()
  .child(div().absolute().left(1).top(1).opacity(0.55).font_family(MONO).text_size(ts(size)).font_weight(800).text_color(bar(0)).whitespace_nowrap().child(text))
  .child(div().relative().font_family(MONO).text_size(ts(size)).font_weight(800).text_color(color).whitespace_nowrap().child(text));
// The same, for a title that gives way at a narrow width: it shrinks, and its
// text ends in "…" instead of being clipped mid-letter (the offset copy is
// clipped with it).
const glitchFit = (text, color, size) => div().relative().min_w(0).overflow_hidden()
  .child(div().absolute().left(1).top(1).right(0).opacity(0.55).font_family(MONO).text_size(ts(size)).font_weight(800).text_color(bar(0)).truncate().child(text))
  .child(div().relative().min_w(0).font_family(MONO).text_size(ts(size)).font_weight(800).text_color(color).truncate().child(text));
const neonBox = (el, color, under) => el.relative().h(22).px(8).flex().items_center().justify_center().border(1).border_color(color).bg(alpha(color, "14"))
  .hover((x) => x.bg(alpha(color, "33"))).child(cutCorner(color, under, 7));

// The same frame pieces for the rest of the office (theme.json threads.frame
// is the office's frame): the rail's buttons and the boxes the mod draws (the
// lounge, the rooms, the agent card). Null without a frame, so plain themes
// keep their look. The picture inside the boxes is left alone.
// A rail button: { style(el), ink, mono, corner }. `go` is Hire.
function railSkin({ on = false, go = false, color = null, fill = null, under = C.header } = {}) {
  const f = frameOf()?.frame;
  if (f === "console") {
    const bg = fill || (go ? C.accent : color || (on ? bar(0) : bar(1)));
    return { style: (el) => el.rounded(12).bg(bg).hover((x) => x.bg(C.ink)), ink: go && !fill ? C.accentInk : C.bg, mono: false, corner: null };
  }
  if (f === "neon") {
    const col = go ? C.accent : color || (on ? bar(1) : bar(0));
    return { style: (el) => el.relative().border(1).border_color(col).bg(fill || alpha(col, on || go ? "33" : "14")).hover((x) => x.bg(alpha(col, "44"))), ink: fill ? C.bg : col, mono: true, corner: cutCorner(col, under, 7) };
  }
  if (f === "crt") {
    const amber = bar(0);
    const col = color || amber;
    return { style: (el) => el.rounded(4).border(1).border_color(alpha(col, on || go || color ? "ff" : "77")).bg(fill || (go ? C.accent : on ? alpha(col, "33") : "#00000000")).hover((x) => x.bg(alpha(col, "44"))), ink: fill ? C.bg : go ? C.accentInk : col, mono: true, corner: null };
  }
  return null;
}

// Any button the mod draws, in the frame's style when the theme has one, else
// `plain(base)`. `content(sk)` gives the children, drawn in sk.ink (and the
// frame's monospace when it has one). opts: railSkin's, plus h and px.
function skinKey(base, opts, content, plain) {
  const sk = railSkin(opts);
  if (!sk) return stop(plain(base));
  let el = sk.style(base.h(opts.h || 22).px(opts.px ?? 8).flex().flex_none().items_center().justify_center().gap(5)).cursor_pointer();
  for (const c of content(sk)) el = el.child(c);
  if (sk.corner) el = el.child(sk.corner);
  return stop(el);
}

// A label in a skinned key.
const skinText = (sk, text, size = "sm", weight = 700) => div().text_size(ts(size)).font_weight(weight).text_color(sk.ink).when(sk.mono, (el) => el.font_family(MONO)).child(text);

// Faint scanlines for a crt box, as an absolute layer behind its content.
const scanlines = (n, color) => v_flex().absolute().top(0).left(0).size_full().gap(2).overflow_hidden()
  .children(Array.from({ length: n }, (_, k) => div().flex_none().w_full().h(1).bg(alpha(color, "10"))));

// A box the mod draws: frame look on an (absolute or relative) box. `n` picks
// the bar colour, `under` is the colour behind the box (for a neon cut corner).
// Returns the element, so a caller can keep chaining.
function frameBox(el, n, under) {
  const f = frameOf()?.frame;
  if (f === "console") {
    return el.rounded(10).rounded_tl(22).border(0).border_t(6).border_l(12).border_color(bar(n));
  }
  if (f === "neon") {
    const col = bar(n);
    return el.rounded(0).border(1).border_color(col)
      .child(div().absolute().top(3).left(3).right(3).bottom(3).border(1).border_color(alpha(col, "33")))
      .child(cutCorner(col, under, 14));
  }
  if (f === "crt") {
    return el.rounded(6).border(1).border_color(alpha(bar(0), "99"));
  }
  return el;
}

const pill = (el, n) => el.h(22).px(10).flex().items_center().justify_center().rounded(11).bg(bar(n)).hover((x) => x.bg(C.ink));

const headButton = (id, label, tip, action) => skinKey(div().id(id).tooltip(tip).on_click((_e, cx) => action(cx)), { under: C.bg },
  (sk) => [skinText(sk, label.toUpperCase(), "sm", 800)],
  (el) => el.px(6).cursor_pointer().text_size(label.length > 1 ? ts("sm") : ts("lg")).text_color(C.dim).child(label));

// A header key with a drawn icon (+, pop-out, dock, close): the same footprint
// as headButton, so a row of them lines up.
const iconButton = (id, icon, tip, action) => skinKey(div().id(id).tooltip(tip).on_click((_e, cx) => action(cx)), { under: C.bg },
  (sk) => [svg(icon).size(14).text_color(sk.ink)],
  (el) => el.px(6).h(22).flex().items_center().cursor_pointer().child(svg(icon).size(16).text_color(C.dim)));

// The armed state names its thread, so a press aimed at the wrong one shows.
const deleteButton = (view, armed, thread) => skinKey(div().id("thread-delete").tooltip(armed ? `Delete "${truncate(String(thread?.topic || thread?.id || "this thread"), 40)}" for good? Press again` : "Delete thread").on_click((_e, cx) => view.deleteThread(cx)),
  { color: C.bad, fill: armed ? C.bad : null, under: C.bg },
  (sk) => [svg("mods/office/assets/icons/trash.svg").size(14).text_color(sk.ink)],
  (el) => el.px(6).h(22).flex().items_center().rounded(6).bg(armed ? C.bad : "#00000000").cursor_pointer().child(svg("mods/office/assets/icons/trash.svg").size(16).text_color(armed ? C.bg : C.bad)));

// The shown thread's title, renamed in place: double-click it or press the
// pencil; Enter or leaving the field saves, Esc cancels.
function threadTitle(view, chosen) {
  if (view.renaming === chosen.id && view.titleInput) {
    return stop(div().flex_1().min_w(0)
      .when(!!view.titleFocus, (el) => el.track_focus(view.titleFocus).on_key_down((e, cx) => view.titleKey(e, cx)))
      .child(Input.new(view.titleInput).id("thread-title-edit").h(26).px(6).rounded(4).border(1).border_color(neon() ? bar(1) : crt() ? bar(0) : C.line).bg(C.input).text_size(ts("md")).font_weight(700).text_color(C.ink)));
  }
  const text = consoleFrame() || crt() ? String(chosen.topic).toUpperCase() : chosen.topic;
  return h_flex().flex_1().min_w(0).gap(4).items_center()
    .child(stop(div().id("thread-title").min_w(0).truncate().cursor_text().text_size(ts("md")).font_weight(800).when(!!crt(), (el) => el.font_family(MONO).text_color(bar(0)))
      .tooltip("Double-click to rename")
      .on_click((e, cx) => { if (e.click_count >= 2) view.startRename(chosen, cx); })
      .child(text)))
    .child(iconButton("thread-rename", "mods/office/assets/icons/pencil.svg", "Rename thread", (cx) => view.startRename(chosen, cx)))
    .when(!!chosen.machine, (el) => el.child(machineBadge(chosen.machine)));
}

const threadMeta = (chosen) => {
  const line = threadParticipants(chosen);
  return div().id("thread-meta").w_full().min_w(0).truncate().text_size(ts("xs")).text_color(C.dim)
    .tooltip(`${line.full} · started ${ago(chosen.created)} · ${chosen.id}`)
    .child(`${line.text} · started ${ago(chosen.created)} · ${chosen.id}`);
};

// The bottom padding is a last child of its own, not padding on the box:
// scroll_to_item reveals a child, so scrolling to this spacer reaches the
// real end (the box's own padding and gap would be left out of view).
// Only the newest messages are drawn (view.messageWindow), with a row that
// shows older ones, so a long thread stays inside Herdr's render budget.
// "Bo and mentions are working…": who the latest message went to and has been
// working since. A dot per member in their colour, the label, then three
// pulsing dots (native frames, so no render work while they pulse).
function workingRow(view, chosen) {
  const who = view.workingNow(chosen);
  const names = who.map((a) => String(speaker(a).plain || a));
  const f = frameOf()?.frame;
  const mono = f === "neon" || f === "crt";
  const ink = f === "crt" ? bar(0) : f === "neon" ? bar(1) : C.dim;
  // Uppercase only in the console frame.
  const text = f === "console" ? workingLabel(names).toUpperCase() : workingLabel(names);
  // Three dots right after the label, each pulsing between 30% and 100%
  // opacity with a native loop (no timer, no renders). A loop has no start
  // delay, so the middle dot runs the other way round, which staggers them.
  return h_flex().id("thread-working").flex_none().w_full().h(20).gap(6).items_center().pl(4)
    // The speaker dots sit on the same centre line as the pulsing dots.
    .child(h_flex().flex_none().h(16).gap(3).items_center().when(f !== "console", (el) => el.pt(2)).children(who.slice(0, 4).map((a) => div().flex_none().size(8).rounded(4).bg(memberColor(chosen, a)))))
    // The label and the dots share one fixed-height row, centred. Lowercase
    // text centres on its x-height, which sits about a pixel below the middle
    // of its line box, so the dots move down 2 px (centre 1 px) to match;
    // uppercase (console) centres on its cap height, the line box middle.
    .child(h_flex().min_w(0).h(16).gap(4).items_center()
      .child(div().min_w(0).h(16).flex().items_center().truncate().text_size(ts("xs")).font_weight(600).text_color(ink).when(mono, (el) => el.font_family(MONO)).child(text))
      .child(h_flex().flex_none().h(16).gap(3).items_center().when(f !== "console", (el) => el.pt(2)).children([0, 1, 2].map((k) => div().id(`working-dot-${k}`).flex_none().size(4).rounded(2).bg(ink)
        .loop("opacity", k === 1 ? { from: 1, to: 0.3, period: 1100 } : { from: 0.3, to: 1, period: k === 0 ? 1100 : 1300 })))));
}

// Jump to newest: one floating button over the bottom of the list, drawn only
// while the list is not at its end. Shows "↓ N new" when messages came in
// while scrolled up.
function jumpButton(view, chosen) {
  const n = (view.unseen && view.unseen[chosen.id]) || 0;
  const label = n > 0 ? `${n} new` : null;
  const tip = n > 0 ? `Jump to the newest (${n} new)` : "Jump to the newest";
  const f = frameOf()?.frame;
  // A solid button of its own, never see-through, so it cannot read as part of
  // a message: 32 px round, or a pill with the count.
  const ink = f === "console" ? C.accentInk : f === "crt" ? bar(0) : C.accent;
  const fill = f === "console" ? C.accent : f === "crt" ? "#0c0903" : C.card;
  const edge = f === "crt" ? bar(0) : C.accent;
  const button = h_flex().id("thread-jump").relative().h(32).min_w(32).px(label ? 12 : 0).gap(6).items_center().justify_center().cursor_pointer()
    .bg(fill).border(f === "console" ? 0 : 1).border_color(edge).shadow_md()
    .when(f === "neon", (el) => el.rounded(0))
    .when(f === "crt", (el) => el.rounded(6))
    .when(f !== "neon" && f !== "crt", (el) => el.rounded(16))
    .hover((x) => x.bg(f === "console" ? C.ink : C.hover))
    .tooltip(tip)
    .on_click((_e, cx) => view.jumpToNewest(cx))
    .child(svg("mods/office/assets/icons/arrow-down.svg").size(16).text_color(ink))
    .when(!!label, (el) => el.child(div().text_size(ts("xs")).font_weight(800).text_color(ink).when(f === "neon" || f === "crt", (e2) => e2.font_family(MONO)).child(label)))
    .when(f === "neon", (el) => el.child(cutCorner(edge, C.card, 8)));
  return h_flex().id("thread-jump-wrap").absolute().left(0).right(0).bottom(14).justify_center()
    .opacity(view.jumpLit ? 1 : 0).transition("opacity", 180)
    .child(stop(button));
}

// The list, then a zero-height anchor at its bottom edge that holds the jump
// button (absolute, so it floats over the list just above the reply box). The
// list stays a plain flex child of the thread's column: inside another box it
// grew to its content and stopped scrolling.
const messagesArea = (view, chosen) => {
  const win = view.messageWindow(chosen);
  return [
    messagesList(view, chosen, win),
    div().id("thread-jump-anchor").relative().flex_none().w_full().h(0)
      .when(!!view.jumpShow && view.scrolledFor === chosen.id, (el) => el.child(jumpButton(view, chosen))),
  ];
};

// `win` is view.messageWindow: messages [start, end) are drawn; `hidden`
// older ones (read, or still in archive pages, which "Show older" reads) and
// `newer` ones are not.
const messagesList = (view, chosen, win) => {
  const { start, end, hidden, newer } = win;
  return stop(v_flex().id("thread-messages").flex_1().min_h(0).w_full().pt(12).px(7).gap(10).overflow_y_scrollbar().track_scroll(view.messagesScroll)
    .when(hidden > 0, (el) => el.child(stop(div().id("thread-older").flex_none().w_full().h(26).flex().items_center().justify_center().rounded(6).bg(C.chip).cursor_pointer()
      .hover((x) => x.bg(C.hover))
      .on_click((_e, cx) => view.showOlder(chosen.id, cx))
      .child(div().text_size(ts("xs")).font_weight(700).text_color(C.soft).child(view.olderBusy ? "Loading older messages…" : `Show older (${hidden} hidden)`)))))
    .when(!!chosen.loading && !chosen.messages.length, (el) => el.child(div().id("thread-loading").flex_none().w_full().py(8).text_size(ts("sm")).text_color(C.dim).child("Loading messages…")))
    .children(chosen.messages.slice(start, end).map((m, k) => div().flex_none().w_full().min_w(0).child(messageBubble(view, m, start + k, chosen))))
    .when(newer > 0, (el) => el.child(stop(div().id("thread-newer").flex_none().w_full().h(26).flex().items_center().justify_center().rounded(6).bg(C.chip).cursor_pointer()
      .hover((x) => x.bg(C.hover))
      .on_click((_e, cx) => view.showNewer(chosen.id, cx))
      .child(div().text_size(ts("xs")).font_weight(700).text_color(C.soft).child(`Show newer (${newer} more)`)))))
    .when(!newer && view.workingNow(chosen).length > 0, (el) => el.child(workingRow(view, chosen)))
    .child(div().id("thread-end").flex_none().h(4)));
};

// Under the reply box while sending is off (the send setting, Answer for me).
export const SAVED_NOT_SENT = "Saved. Agents are not typed to while sending is off.";

function replyBox(view) {
  const sendOn = shared("office.allowSend") === true;
  // The demo floor has no real agents to type into, so a note that it does not is noise.
  const quiet = sendOn || shared("office.demo") === true;
  return v_flex().px(16).py(8).gap(4).border_t(1).border_color(C.line)
    .when(!!view.mention && view.mention.items.length > 0 && (view.mention.input || view.threadInput) === view.threadInput, (el) => el.child(mentionMenu(view, view.threadInput)))
    .child(h_flex().gap(consoleFrame() ? 0 : 8).when(consoleFrame(), (el) => el.items_stretch()).when(!consoleFrame(), (el) => el.items_center())
      .when(!!neon(), (el) => el.child(div().flex_none().font_family(MONO).text_size(ts("md")).font_weight(800).text_color(bar(1)).child(">_")))
      .when(!!crt(), (el) => el.child(div().flex_none().font_family(MONO).text_size(ts("md")).font_weight(700).text_color(bar(0)).child(">")))
      .when(consoleFrame(), (el) => el.child(div().w(16).min_h(30).flex_none().rounded_l(15).bg(bar(0))))
      .child(stop(div().flex_1().min_w(0)
        .when(!!view.mentionFocus, (e2) => e2.track_focus(view.mentionFocus).on_key_down((e, cx) => view.mentionKey(e, cx)).on_key_up((e) => view.noteModifiers(e.modifiers)).on_modifiers_changed((e) => view.noteModifiers(e.modifiers ?? e)))
        .child(Textarea.new(view.threadInput).id("thread-reply").w_full().min_w(0).py(6).px(8).when(!consoleFrame() && !neon() && !crt(), (el) => el.rounded(6).border(1).border_color(C.line)).when(!!neon(), (el) => el.border(1).border_color(bar(1))).when(!!crt(), (el) => el.rounded(4).border(1).border_color(alpha(bar(0), "77"))).when(consoleFrame(), (el) => el.min_h(30).border(0)).bg(C.input).text_size(ts("sm")).text_color(C.ink))))
      .when(consoleFrame(), (el) => el.child(stop(div().id("thread-send").flex_none().pl(12).pr(16).min_h(30).flex().items_center().rounded_r(15).bg(C.accent).cursor_pointer().hover((x) => x.bg(C.ink))
        .tooltip("Send (Enter)")
        .on_click((_e, cx) => view.sayInThread(cx)).child(div().text_size(ts("xs")).font_weight(900).text_color(C.accentInk).child("SEND")))))
      .when(!!neon(), (el) => el.child(stop(neonBox(div().id("thread-send"), C.accent, C.card).h(30).px(12).cursor_pointer()
        .tooltip("Send (Enter)")
        .on_click((_e, cx) => view.sayInThread(cx)).child(div().font_family(MONO).text_size(ts("sm")).font_weight(800).text_color(C.accent).child("SEND")))))
      .when(!!crt(), (el) => el.child(stop(div().id("thread-send").h(30).px(12).flex().items_center().rounded(4).bg(C.accent).cursor_pointer().hover((x) => x.bg(C.ink))
        .tooltip("Send (Enter)")
        .on_click((_e, cx) => view.sayInThread(cx)).child(div().font_family(MONO).text_size(ts("sm")).font_weight(800).text_color(C.accentInk).child("SEND")))))
      .when(!consoleFrame() && !neon() && !crt(), (el) => el.child(stop(div().id("thread-send").px(10).h(30).flex().items_center().rounded(6).bg(C.accent).cursor_pointer()
              .tooltip("Send (Enter)")
              .on_click((_e, cx) => view.sayInThread(cx)).child(svg("mods/office/assets/icons/send.svg").size(16).text_color(C.accentInk))))))
    .when(!!view.threadNote || !quiet, (el) => el.child(div().text_size(ts("xs")).text_color(/^Failed/.test(view.threadNote || "") ? C.bad : C.dim)
      .child(view.threadNote || SAVED_NOT_SENT)));
}

// The frame around a Threads view. Plain: a title bar over the body. Console: an
// elbow (a cap on the top bar running down into the side bar), a title in the
// top bar's colour, a long rounded bar, pill buttons, and the body in a rounded
// panel beside segmented side bars. `narrow` is the docked column.
function threadsFrameView({ id, title, titleTip = null, left = [], right = [], body, narrow = false }) {
  // A thread's title in the frame's bar gives way first at a narrow width
  // (clipped, the whole of it in the tooltip), so the keys stay in view.
  const tipped = (el) => (titleTip ? div().id(`${id}-title`).flex().min_w(0).overflow_hidden().tooltip(titleTip).child(el) : el);
  const keys = (list) => h_flex().gap(4).items_center().when(!!titleTip, (el) => el.flex_none()).children(list);
  if (crt()) {
    const amber = bar(0);
    // Faint scanlines on the dark glass, behind everything in the body.
    const lines = v_flex().absolute().top(0).left(0).size_full().gap(2).overflow_hidden()
      .children(Array.from({ length: 360 }, (_, n) => div().id(`scan-${n}`).flex_none().w_full().h(1).bg(alpha(amber, "10"))));
    return v_flex().id(id).size_full().p(6).gap(6).bg(C.bg).text_color(C.ink)
      .child(h_flex().h(30).flex_none().items_center().gap(8).px(4).border_b(1).border_color(alpha(amber, "55"))
        .child(tipped(titleTip
          ? div().min_w(0).truncate().font_family(MONO).text_size(ts("lg")).font_weight(700).text_color(amber).child(String(title).toUpperCase())
          : div().flex_none().font_family(MONO).text_size(ts("lg")).font_weight(700).text_color(amber).child(`${String(title).toUpperCase()} _`)))
        .children(left)
        .child(div().flex_1())
        .child(keys(right)))
      .child(div().relative().flex_1().min_h(0).rounded(10).border(1).border_color(alpha(amber, "55")).bg("#0c0903").overflow_hidden()
        .child(lines)
        .child(v_flex().relative().size_full().child(body)));
  }
  if (neon()) {
    return v_flex().id(id).size_full().p(6).gap(6).bg(C.bg).text_color(C.ink)
      .child(h_flex().h(30).flex_none().items_center().gap(8).px(4).border_b(1).border_color(alpha(bar(0), "66"))
        .child(tipped((titleTip ? glitchFit : glitch)(`// ${String(title).toUpperCase()}`, bar(1), "lg")))
        .children(left)
        .child(div().flex_1())
        .child(keys(right)))
      .child(div().relative().flex_1().min_h(0).border(1).border_color(bar(0)).bg(C.card)
        .child(v_flex().size_full().child(body))
        .child(cutCorner(bar(0), C.bg, 14)));
  }
  if (!consoleFrame()) {
    return v_flex().id(id).size_full().bg(C.card).text_color(C.ink)
      .child(h_flex().justify_between().items_center().px(narrow ? 12 : 16).h(narrow ? 40 : 48).border_b(1).border_color(C.line)
        .child(h_flex().gap(6).items_center().min_w(0).child(div().text_size(ts("lg")).font_weight(800).child(title)).children(left))
        .child(h_flex().gap(narrow ? 2 : 4).items_center().children(right)))
      .child(body);
  }
  const side = narrow ? 34 : 64;
  return v_flex().id(id).size_full().p(6).bg(C.bg).text_color(C.ink)
    .child(h_flex().h(30).items_center().gap(6)
      .child(div().w(side).h_full().rounded_tl(20).bg(bar(0)))
      .child(tipped(div().px(2).text_size(ts("lg")).font_weight(800).text_color(bar(0)).when(!!titleTip, (el) => el.min_w(0).truncate()).when(!titleTip, (el) => el.flex_none()).child(String(title).toUpperCase())))
      .children(left)
      .child(div().flex_1().min_w(8).h(14).rounded_r(7).bg(bar(1)))
      .child(keys(right)))
    .child(h_flex().flex_1().min_h(0).gap(6)
      .child(v_flex().w(side).flex_none().h_full().gap(4)
        .child(div().flex_1().min_h(10).bg(bar(0)))
        .child(div().h(46).flex_none().bg(bar(2)))
        .child(div().h(70).flex_none().rounded_bl(20).bg(bar(3))))
      .child(v_flex().flex_1().min_w(0).h_full().mt(4).rounded(12).overflow_hidden().bg(CONSOLE_BLACK)
        .child(body)));
}

function threadsBody(view) {
  const list = threadsShared();
  const chosen = view.withPending(view.currentThread());
  const right = [
    ...(threadsDock().has ? [iconButton("threads-dock", "mods/office/assets/icons/dock.svg", "Dock", (cx) => view.dockThreads(cx))] : []),
    iconButton("threads-close", "mods/office/assets/icons/close.svg", "Close", () => view.closeHire()),
  ];
  const frame = (body) => threadsFrameView({ id: "office-threads", title: "Threads", left: [plusButton(view), ...refreshEl(view)], right, body });
  if (view.newForm) return frame(newThreadForm(view));
  if (!list.length) return frame(EMPTY_THREADS());
  const look = chosen ? threadLook(chosen) : null;
  if (chosen) view.followNewest(chosen);
  const armed = !!chosen && view.deleteArmed === chosen.id;
  return frame(h_flex().flex_1().min_h(0).size_full()
    .child(stop(div().id("threads-list").w(270).flex_none().h_full().border_r(1).border_color(C.line).overflow_y_scrollbar()
      .child(v_flex().p(8).gap(2).children(list.map((t) => threadRow(t, chosen && t.id === chosen.id, view))))))
    .when(!!chosen, (el) => el.child(v_flex().flex_1().min_w(0).h_full()
      .child(v_flex().px(16).py(10).gap(3).border_b(1).border_color(C.line)
        .child(h_flex().gap(8).items_center()
          .child(threadTitle(view, chosen))
          .child(div().text_size(ts("xs")).font_weight(800).text_color(look.color()).child(look.label))
          .child(deleteButton(view, armed, chosen)))
        .child(threadMeta(chosen)))
      .children(messagesArea(view, chosen))
      .child(replyBox(view)))));
}

// The Threads tab of the panel column: narrow, so one panel at a time. The list,
// and a press opens that thread full width with a back arrow to the list.
export function drawThreadsDocked(view) {
  const list = threadsShared();
  const chosen = view.withPending(view.currentThread());
  const popout = () => iconButton("threads-popout", "mods/office/assets/icons/popout.svg", "Pop out", () => view.popOutThreads());
  // Puts the column away, as the rail's Threads button does.
  const close = () => iconButton("threads-dock-close", "mods/office/assets/icons/close.svg", "Close", () => view.closeThreadsDock());
  if (!chosen) {
    const body = view.newForm
      ? newThreadForm(view)
      : list.length
        ? stop(div().id("threads-list").flex_1().min_h(0).overflow_y_scrollbar()
          .child(v_flex().p(8).gap(2).children(list.map((t) => threadRow(t, false, view)))))
        : EMPTY_THREADS();
    return threadsFrameView({ id: "office-threads-docked", title: "Threads", left: refreshEl(view), right: [plusButton(view), popout(), close()], body, narrow: true });
  }
  view.followNewest(chosen);
  const back = headButton("threads-back", "←", "Back to the list", (cx) => view.backToThreads(cx));
  // One row: back, the title, its state as a dot, ⋯ (rename, pop out, mark
  // done, delete) and close; the people and age under it. ⋯ opens a dropdown
  // over the messages; a press anywhere else closes it.
  const open = view.dockMenu === chosen.id;
  const more = headButton("thread-more", "⋯", "More: rename, pop out, mark done, delete", (cx) => view.toggleDockMenu(chosen.id, cx));
  const over = open ? dockMenuLayer(view, chosen) : null;
  if (!consoleFrame() && !neon() && !crt()) {
    const head = v_flex().px(12).py(8).gap(3).border_b(1).border_color(C.line)
      .child(h_flex().gap(6).items_center().child(back).child(dockTitle(view, chosen)).children(refreshEl(view)).child(stateDot(chosen)).child(more).child(close()))
      .child(dockMeta(chosen));
    return v_flex().id("office-threads-docked").relative().size_full().bg(C.card).text_color(C.ink).child(head).children(messagesArea(view, chosen)).child(replyBox(view))
      .when(!!over, (el) => el.child(over));
  }
  // A framed look: the thread's title goes in the frame's title slot, so the
  // header is the frame's one bar; renaming puts the field under it.
  const renaming = view.renaming === chosen.id && !!view.titleInput;
  const body = v_flex().relative().size_full()
    .child(v_flex().px(12).py(6).gap(3).border_b(1).border_color(C.line)
      .when(renaming, (el) => el.child(threadTitle(view, chosen)))
      .child(dockMeta(chosen)))
    .children(messagesArea(view, chosen))
    .child(replyBox(view))
    .when(!!over, (el) => el.child(over));
  return threadsFrameView({ id: "office-threads-docked", title: truncate(String(chosen.topic || "Thread"), 80), titleTip: `${chosen.topic} · Rename is in ⋯`, left: [back, ...refreshEl(view)], right: [stateDot(chosen), more, close()], body, narrow: true });
}

// The docked thread's title: the topic, whole when it fits, renamed in place
// (double-click it, or Rename in ⋯). No pencil of its own: ⋯ has Rename.
function dockTitle(view, chosen) {
  if (view.renaming === chosen.id && view.titleInput) return threadTitle(view, chosen);
  const text = consoleFrame() || crt() ? String(chosen.topic).toUpperCase() : chosen.topic;
  return h_flex().flex_1().min_w(0).gap(4).items_center()
    .child(stop(div().id("thread-title").min_w(0).truncate().cursor_text().text_size(ts("md")).font_weight(800).when(!!crt(), (el) => el.font_family(MONO).text_color(bar(0)))
      .tooltip(`${chosen.topic} · double-click to rename`)
      .on_click((e, cx) => { if (e.click_count >= 2) view.startRename(chosen, cx); })
      .child(text)))
    .when(!!chosen.machine, (el) => el.child(machineBadge(chosen.machine)));
}

// Where a thread stands, as a dot in its colour; the word is the tooltip.
function stateDot(chosen) {
  const look = threadLook(chosen);
  const word = look.label.charAt(0) + look.label.slice(1).toLowerCase();
  return div().id("thread-state").flex_none().size(8).rounded(4).bg(look.color()).tooltip(word);
}

// Who is in it and how long it has run: "lead, Bo · 47h". The thread's id is
// in the tooltip, for a command that needs it.
function dockMeta(chosen) {
  const line = threadParticipants(chosen);
  const age = String(ago(chosen.created)).replace(/ ago$/, "");
  return div().id("thread-meta").w_full().min_w(0).truncate().text_size(ts("xs")).text_color(C.dim)
    .tooltip(`${line.full} · started ${ago(chosen.created)} · ${chosen.id}`)
    .child(`${line.text} · ${age}`);
}

// ⋯'s dropdown, over the messages at the top right under the header, with a
// see-through layer under it that closes it on a press anywhere else. Its
// rows are the Team menu's, one line each: Rename, Pop out, Mark done (while
// the thread is not closed) and Delete thread, pressed twice (the armed row
// names the thread), last and in red. A row closes the menu.
function dockMenuLayer(view, chosen) {
  const armed = view.deleteArmed === chosen.id;
  const closed = ["done", "failed", "blocked"].includes(threadState(chosen));
  const row = (id, label, color, action) => stop(div().id(id).h(26).px(10).flex().items_center().rounded(6).cursor_pointer()
    .hover((s2) => s2.bg(C.pick))
    .on_click((_e, cx) => action(cx))
    .child(div().text_size(ts("sm")).font_weight(700).text_color(color).whitespace_nowrap().child(label)));
  const shut = (cx) => view.toggleDockMenu(null, cx);
  const menu = v_flex().id("thread-menu").relative().w(armed ? 250 : 150).p(4).gap(0).rounded(10).bg(C.card).border(1).border_color(C.line).shadow_md()
    .child(row("thread-menu-rename", "Rename", C.ink, (cx) => { shut(cx); view.startRename(chosen, cx); }))
    .child(row("thread-menu-popout", "Pop out", C.ink, (cx) => { shut(cx); view.popOutThreads(); }))
    .when(!closed, (el) => el.child(row("thread-menu-done", "Mark done", C.ink, (cx) => { shut(cx); view.markThreadDone(cx); })))
    .child(row("thread-delete", armed ? `Delete "${truncate(String(chosen.topic || "this thread"), 18)}"? Press again` : "Delete thread", C.bad, (cx) => { if (armed) shut(cx); view.deleteThread(cx); }));
  return div().id("thread-menu-layer").absolute().top(0).left(0).size_full()
    .on_click((_e, cx) => shut(cx))
    .child(div().absolute().top(consoleFrame() || neon() || crt() ? 4 : 36).right(10).child(stop(frameBox(menu, 0, C.card))));
}

// ----------------------------------------------------------------------------

// Shown when macOS will not let Herdr read the focused terminal's folder
// (access.js). A click opens the dialog with what to do.
function accessWarning(view) {
  const folder = dirBase(view.access.dir) || "this folder";
  const color = statusOf("blocked").fg;
  return stop(h_flex().id("access-warning").h(24).px(8).gap(6).items_center().rounded(6).cursor_pointer()
    .bg(C.chip).border(1).border_color(color)
    .hover((s) => s.bg(C.hover))
    .tooltip("Why Files and Changes are off, and how to turn them on")
    .on_click(() => view.openAccessHelp())
    .child(div().text_size(ts("sm")).font_weight(700).text_color(color).child("⚠"))
    .child(div().text_size(ts("sm")).text_color(color).child(`Herdr can't read ${truncate(folder, 18)}`)));
}

// The dialog behind that warning: what is wrong, and the steps that fix it.
export function drawAccess(view) {
  const folder = dirBase(props()?.dir || "") || "this folder";
  const color = statusOf("blocked").fg;
  const step = (n, text) => h_flex().gap(10).items_start()
    .child(div().flex_none().w(20).h(20).flex().items_center().justify_center().rounded(10).bg(C.chip).text_size(ts("xs")).font_weight(700).text_color(C.ink).child(String(n)))
    .child(div().flex_1().min_w(0).text_size(ts("sm")).line_height(1.45).text_color(C.ink).child(text));
  const key = (id, label, bg, ink, action) => skinKey(div().id(id).on_click((_e, cx) => action(cx)), { go: bg === C.accent, under: C.card, h: 30, px: 12 },
    (sk) => [skinText(sk, label, "sm", 700)],
    (el) => el.px(12).h(30).flex().items_center().rounded(8).bg(bg).text_size(ts("sm")).font_weight(700).text_color(ink).cursor_pointer().child(label));
  return v_flex().id("office-access").size_full().p(18).gap(12).bg(C.card).text_color(C.ink)
    .child(h_flex().justify_between().items_center()
      .child(h_flex().gap(8).items_center()
        .child(div().text_size(ts("lg")).font_weight(800).text_color(color).child("⚠"))
        .child(div().text_size(ts("lg")).font_weight(800).child(`Herdr can't read ${truncate(folder, 22)}`)))
      .child(skinKey(div().id("access-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("close"))))
    .child(div().text_size(ts("sm")).line_height(1.45).text_color(C.soft).child("macOS is keeping the Herdr app out of this folder, so the Files and Changes panels can only show it as empty. Your terminals and agents are not affected: they run in Herdr Core, which has its own access."))
    .child(v_flex().gap(10)
      .child(step(1, "Open System Settings, then Privacy & Security, then Full Disk Access."))
      .child(step(2, "Turn on Herdr. If it is not in the list, press + and choose Herdr from your Applications folder."))
      .child(step(3, "Restart Herdr. macOS only applies the change when Herdr starts again. Your terminals keep running.")))
    .child(div().flex_1())
    .child(div().text_size(ts("xs")).text_color(C.dim).child("Files and Changes come back here on their own within half a minute of Herdr getting access."))
    .child(h_flex().gap(8)
      .child(key("access-open", "Open Full Disk Access", C.chip, C.ink, (cx) => view.openFullDisk(cx)))
      .child(key("access-restart", "Restart Herdr", C.accent, C.accentInk, () => run("app.restart"))));
}

// Herdr's own Files and Changes panels, beside the terminals: a layout with a
// "panel" column holding a "panel-body" stack of `files` and `changes` gets the
// same two buttons as Herdr's tab bar. A press shows that panel, or hides the
// column if it is already the one shown. Older layouts without the column get
// no buttons. Unlike Herdr's tab bar this does not read "workspace.panels"
// (the welcome's choice for Herdr's own layout): the office layout asks for
// the panel by having it.
const PANELS = [
  { id: "files", label: "Files", icon: "mods/files/file.svg" },
  { id: "changes", label: "Changes", icon: "mods/changes/changes.svg" },
];

function panelButtons() {
  let root = null;
  try {
    root = layout();
  } catch {
    root = null;
  }
  const panel = findNode(root, "panel");
  const body = findNode(root, "panel-body");
  if (!panel || !body) return null;
  const kids = new Set((body.children || []).map((c) => c && c.id));
  const shown = PANELS.filter((p) => kids.has(p.id));
  if (!shown.length) return null;
  return h_flex().gap(4).items_center().children(shown.map((p) => {
    const on = !panel.hidden && body.active === p.id;
    const sk = railSkin({ on });
    const ink = sk ? sk.ink : on ? C.ink : C.soft;
    // Icon only, like the header's ⏰ and ⚙; the tooltip names the panel.
    // Lit while its panel shows: the frame's "on" look, else a brighter fill.
    const base = h_flex().id(`panel-${p.id}`).h(24).w(30).justify_center().items_center().cursor_pointer();
    return stop((sk ? sk.style(base) : base.rounded(6).bg(on ? C.pick : C.chip).hover((s) => s.bg(C.hover)))
      .tooltip(p.label)
      .on_click(() => {
        if (on) run("layout.hide", { id: "panel" });
        else {
          run("layout.select", { stack: "panel-body", child: p.id });
          run("layout.show", { id: "panel" });
        }
      })
      .child(svg(p.icon).size(13).text_color(ink))
      .when(!!sk?.corner, (el) => el.child(sk.corner)));
  }));
}

// Far right of the Hire / Standup bar. A chevron, not a word: up collapses
// the floor, down brings it back. The hover tooltip and the screen-reader
// label say which.
function floorToggle(view) {
  const pos = typeof view.railPos === "function" ? view.railPos() : 1;
  const arrow = (id, glyph, tip, dir, can) => {
    const sk = railSkin({});
    const base = div().id(id).w(22).h(24).flex().items_center().justify_center()
      .role("button").accessibility_label(tip).tooltip(tip);
    const styled = sk ? sk.style(base) : base.rounded(6).bg(C.chip);
    return stop(styled
      .when(can, (el) => el.cursor_pointer().when(!sk, (e2) => e2.hover((s) => s.bg(C.hover))).on_click(() => view.moveRail(dir)))
      .child(div().text_size(ts("xs")).text_color(sk ? sk.ink : can ? C.ink : C.dim).when(!can, (el) => el.opacity(0.5)).child(glyph))
      .when(!!sk?.corner, (el) => el.child(sk.corner)));
  };
  return h_flex().gap(2).items_center()
    .child(arrow("rail-up", "▲", "More terminal", -1, pos > 0))
    .child(arrow("rail-down", "▼", "More office", 1, pos < 2));
}

// The context badge's tint for a pressure band (head.js), from the palette.
const HEAD_KEY = { calm: "headCalm", filling: "headFilling", hot: "headHot", brimming: "headBrim" };
const headTint = (band) => (HEAD_KEY[band] ? C[HEAD_KEY[band]] : C.dim);

export function drawPane(view) {
  const pane = paneById(view.paneId);
  if (!pane) return div().id("office-pane-empty");
  const meta = (shared("office.meta") || {})[pane.terminal] || {};
  const st = pane.status ? statusOf(pane.status === "working" || pane.status === "blocked" || pane.status === "done" || pane.status === "idle" ? pane.status : "unsure") : null;
  const name = pane.name || pane.program?.name || "Terminal";
  return h_flex().id(`office-pane-${safeId(pane.pane)}`).size_full().px(10).gap(8).items_center().bg(C.paneBar)
    .on_hover((on, cx) => { view.hovered = on; cx.notify(); })
    .on_click(() => run("pane.focus", { pane: pane.pane }))
    .when(!!pane.program, (el) => el.child(iconOf(pane.program, 14)))
    .child(div().font_weight(700).text_size(ts("sm")).text_color(C.ink).child(truncate(name, 22)))
    .child(div().flex_1())
    .when(!!meta.branch, (el) => el.child(div().text_size(ts("xs")).text_color(C.soft).child(truncate(meta.branch, 24))))
    .when(!!meta.dir, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).child(meta.dir)))
    .when(meta.files > 0, (el) => el.child(div().text_size(ts("xs")).font_weight(700).text_color(meta.conflicts > 0 ? C.conflict : C.soft).child(dirtBadge(meta.files))))
    .when(meta.used != null, (el) => el.child(div().text_size(ts("xs")).font_weight(700).text_color(headTint(pressure(meta.used))).child(headBadge(meta.used))))
    .when(!!st, (el) => el.child(div().px(6).h(18).flex().items_center().rounded(5).text_size(ts("xs")).font_weight(700).text_color(st.fg).child(st.label)))
    .when(view.hovered, (el) => el
      .child(paneButton(`split-${safeId(pane.pane)}`, "split", () => run("pane.split", { pane: pane.pane, direction: "right" })))
      .child(paneButton(`zoom-${safeId(pane.pane)}`, pane.zoomed ? "unzoom" : "zoom", () => run("pane.zoom", { pane: pane.pane })))
      .child(paneButton(`close-${safeId(pane.pane)}`, "close", () => run("pane.close", { pane: pane.pane }))));
}

function paneButton(id, label, action) {
  return stop(div().id(id).px(6).h(18).flex().items_center().rounded(4).text_size(ts("xs")).text_color(C.soft).cursor_pointer()
    .hover((s) => s.bg(C.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); action(); })
    .child(label));
}

// What they are asking, over their head. Same text the TUI's speech bubble
// shows (bubbleText): the question with the "(y/n)" taken off.
function bubble(person) {
  return div().absolute().top(-30).left(-22).w(152).px(8).py(4).rounded(8).bg(C.bubble).border(1).border_color(C.bubbleEdge)
    .text_size(10).font_weight(700).text_color(C.bubbleInk)
    .child(truncate(person.bubble || "needs your OK", 30));
}

// The raised arm, drawn apart from the body so it can wave. Measured off the
// hand SVGs (viewBox 80x96 drawn at 68x80): the arm is x 58..70, the hand is a
// circle at (64, 22). The body art is the same pose with that arm taken out.
// A small nameplate: the name in a pill, its border in the status color, so
// the status is still there at a glance without a separate label.
const FOCUS = "#e0a15a";

// A small mark after the name: ? when its labels give it more than the card
// set (nameMark). Hire and Talk live in the card's permissions section.
function permMarks(view, address) {
  if (!view || typeof view.permsOutside !== "function") return "";
  return nameMark(view.permsOutside(address));
}

// `room`: in the lounge, how wide the tag may be before it reaches the
// neighbour's (place.js nameW). There the text is smaller and cut to fit; the
// full name is in the tooltip.
function nameTag(person, selected, view, room = null) {
  const st = statusOf(person.status);
  const marks = permMarks(view, person.address);
  const small = Number.isFinite(room);
  // About 5.4px a character at 9px bold, after the padding and border.
  const chars = small ? Math.max(4, Math.floor((room - 12) / 5.4) - marks.length) : 16;
  const text = truncate(person.name, Math.min(16, chars));
  return div().px(small ? 5 : 8).h(small ? 15 : 18).flex().items_center().rounded(small ? 8 : 9).bg(person.focused ? C.tagFocus : selected ? C.chip : C.tag)
    .border(person.focused ? 2 : 1).border_color(person.focused ? FOCUS : st.fg)
    .text_size(small ? 9 : 11).font_weight(700).text_color(selected ? C.ink : C.soft)
    .when(small, (el) => el.max_w(room).overflow_hidden())
    .when(small && text !== person.name, (el) => el.id(`name-${safeId(person.address)}`).tooltip(person.name))
    .child(text + marks);
}

function wavingArm(person, id) {
  const color = castBody(person.cast);
  return div().id(`arm-${id}`).absolute().left(46).w(16).h(30)
    .loop("top", { from: 14, to: 4, period: 360 })
    .child(div().absolute().left(3).top(6).w(10).h(20).rounded(5).bg(color))
    .child(div().id(`palm-${id}`).absolute().top(0).size(14).rounded(7).bg(color)
      .loop("left", { from: -3, to: 6, period: 240 }));
}

function personToken(person, spot, model, view) {
  const id = safeId(person.address);
  const st = statusOf(person.status);
  const blocked = person.status === "blocked";
  const seated = spot.where === "desk";
  // At the desk the hands are on the keyboard (deskArt), so the body is drawn
  // without its resting arms; otherwise there would be four hands.
  const lounging = spot.where === "lounge";
  // On an errand they hold what they went for (a book from the shelf, a
  // coffee from the machine); otherwise their usual lounge activity. The coffee
  // is whatever the theme's machine serves (noodles in the Noodle Bar, cocoa at
  // the North Pole).
  const fetched = !lounging ? null : spot.errand ? spot.errand.carry || null : activityOf(person.address);
  const activity = fetched === "coffee" ? servesNow() : fetched;
  const walking = !!spot.walk && spot.walk.moving;
  const pose = blocked ? "wave"
    : seated && person.status === "working" ? "type"
      : lounging ? (activity === "nap" ? "doze" : "sit")
        : spot.pose;
  // Seated and lounging people are drawn smaller: the desk needs room for the
  // monitor, the couch for a neighbour.
  const scale = seated || spot.where === "lounge" ? 0.8 : 1;
  const body = div().id(`bob-${id}`).relative().w(Math.round(72 * scale)).h(Math.round(80 * scale))
    .loop("top", blocked
      ? { from: 0, to: -10, period: 620 }
      : walking
        ? { from: 0, to: -4, period: 440 }
        : person.status === "working"
        ? { from: 0, to: 2, period: 520 }
        : { from: 0, to: 3, period: 2800 })
    .when(blocked, (el) => el.child(wavingArm(person, id)))
    .child(image(art(`${person.cast}-${pose}`)).absolute().left(Math.round(2 * scale)).top(0).w(Math.round(68 * scale)).h(Math.round(80 * scale)))
    // Held in front of the body, so drawn after it.
    .when(!!activity && activity !== "nap", (el) => el.child(activityProp(activity, id)));
  // A walk: as long as the distance needs at a stroll, after a small delay
  // of their own (see walkFor), the same for both axes so the path is straight.
  const pace = { duration: spot.walk ? spot.walk.dur : 900, delay: spot.walk ? spot.walk.delay : 0, easing: "ease-in-out" };
  const look = view.lookKey;
  const card = v_flex().id(tokenId(spot.bottom != null ? `whoin-${id}` : `who-${id}`, look))
    .w(108).items_center().cursor_pointer()
    // Seated people are part of their desk: pressing them drags it too.
    .when(seated, (el) => el
      .on_mouse_down("left", (e, _cx) => view.pressDesk(person.address, person.space, e))
      .on_mouse_up("left", (_e, cx) => view.dropDesk(cx)))
    .on_click((e, cx) => { cx.stop_propagation(); if (view.consumeDragClick()) return; view.focusAgent(person.address, cx, (e && e.click_count >= 2) === true); })
    .when(blocked, (el) => el.child(bubble(person)))
    .child(body)
    // Just the name off the desk: the tab name is already under their desk
    // (deskArt), and seated people have both there instead.
    .when(!seated, (el) => el
      .child(nameTag(person, model.selected?.address === person.address, view, lounging ? spot.nameW ?? 72 : null)));
  // Lounge spots are measured up from the floor's bottom. "bottom" cannot be
  // animated, so the token sits on the bottom edge and is lifted by a
  // relative top offset, which can.
  if (spot.bottom != null) {
    return div().id(tokenId(`who-${id}`, look)).absolute().left(spot.x).bottom(0).w(108)
      .transition("left", pace)
      .child(card.relative().top(-spot.bottom).transition("top", pace));
  }
  return card.absolute().left(spot.x).top(spot.y).transition("left", pace).transition("top", pace);
}

// Still on their way somewhere (so a desk does not show their hands yet).
function walkingNow(view, address) {
  const w = view.walks && view.walks.get(address);
  return !!w && Date.now() < w.at + w.delay + w.dur;
}

// How a person's latest move should be drawn: remembered per person so a
// walk keeps its pace across redraws. Slow (WALK_SPEED units a second), each
// person setting off after their own short delay so a crowd does not move as
// one. Desk-to-desk moves (a drag) stay quick.
const WALK_SPEED = 55;
function walkFor(view, address, spot, now) {
  if (!view.walks) view.walks = new Map();
  const frame = spot.bottom != null ? "b" : "t";
  const v = frame === "b" ? spot.bottom : spot.y;
  const key = `${frame}|${Math.round(spot.x)}|${Math.round(v)}`;
  const prev = view.walks.get(address);
  if (!prev) {
    const w = { key, x: spot.x, v, frame, where: spot.where, dur: 900, delay: 0, at: now - 10000 };
    view.walks.set(address, w);
    return w;
  }
  if (prev.key !== key) {
    const dv = prev.frame === frame ? v - prev.v : 160;
    const dist = Math.hypot(spot.x - prev.x, dv);
    // Only walks within the lounge are a slow stroll. Moves on the office
    // floor (back to a desk after an approval, up to the front) stay brisk,
    // and a desk drag is quicker still.
    const stroll = prev.where === "lounge" && spot.where === "lounge";
    const drag = prev.where === "desk" && spot.where === "desk";
    const w = {
      key, x: spot.x, v, frame, where: spot.where, at: now,
      dur: drag ? 260 : stroll ? Math.round(Math.min(8000, Math.max(1100, (dist / WALK_SPEED) * 1000))) : 900,
      delay: stroll ? fnv(`${address}|${key}`) % 1500 : 0,
    };
    view.walks.set(address, w);
    return w;
  }
  return prev;
}

// Two rows of twelve cells, the TUI's monitor. A working desk whose job is
// known shows it on the top row with the chugging bar underneath; otherwise the
// status screen from screens.js, cycled natively with .frames().
const CHUG = "▁▂▃▄▅▆▇▆▅▄▃▂";
const chugFrames = () => [0, 1, 2, 3].map((f) => {
  const shift = (f * 3) % CHUG.length;
  return CHUG.slice(shift) + CHUG.slice(0, shift);
});
const centered = (text) => {
  const t = String(text || "").slice(0, SCREEN_W);
  const left = Math.floor((SCREEN_W - t.length) / 2);
  return " ".repeat(left) + t + " ".repeat(SCREEN_W - t.length - left);
};

function monitorText(person, id) {
  const st = statusOf(person.status);
  const mono = (el) => el.font_family("Geist Mono").text_size(8).whitespace_nowrap();
  if (person.status === "shell") {
    return v_flex().items_start()
      .child(mono(div()).text_color(st.fg).child("$"))
      .child(mono(div().id(`cur-${id}`)).text_color(st.fg).frames(["▌", " "], 520));
  }
  if (person.status === "idle" || person.status === "done") {
    const rows = [];
    for (let r = 0; r < STAR_ROWS; r += 1) {
      rows.push(mono(div().id(`star${r}-${id}`)).text_size(6).text_color("#dfe8ff").frames(starRow(r), STAR_MS));
    }
    return v_flex().children(rows);
  }
  if (person.status === "working" && person.command) {
    return v_flex()
      .child(mono(div()).font_weight(700).text_color(C.ink).child(centered(keepDashSpaces(person.command))))
      .child(mono(div().id(`chug-${id}`)).text_color(st.fg).frames(chugFrames(), FRAME_MS));
  }
  return v_flex()
    .child(mono(div().id(`scr0-${id}`)).text_color(st.fg).frames(screenRow(person.status, 0), FRAME_MS))
    .child(mono(div().id(`scr1-${id}`)).text_color(st.fg).frames(screenRow(person.status, 1), FRAME_MS));
}

// The desk faces you and the person sits behind it on the left, like the TUI's
// cubicles: the desk front covers their lower half, two hands tap on the
// keyboard while they work, and the monitor on the right shows what is going on.
// A sub-agent (started with `hc run`) sitting at the front corner of the desk
// of whoever started it: a small blob in a look of its own, bobbing while it
// works, a ! while it needs you. Clicking it peeks at its terminal.
// Sub-agents (started with `hc run`) stand in front of the desk of whoever
// started them, spread across it, up to three side by side. Busy (its
// agent says working, or it runs a command; a plain command reports no
// status) bobs; a ! means it needs you; otherwise it dozes, faded. What each
// one runs is in the agent's card. Clicking one shows its live terminal, with
// its card on top (drawHelperView). Most active first (helperorder.js).
// Three across the whole desk front, 64px apart so their labels have room;
// more show as +N on the last label.
const HELPERS_SHOWN = 3;

function helperState(helper) {
  // Stands for its subtree: a working or blocked agent below lifts it.
  const st = helper.lift === "blocked" ? "blocked" : officeStatus(helper.status);
  if (helper.lift === "working" && st !== "working") return { st, busy: true };
  return { st, busy: st === "working" || (!!helper.command && st !== "blocked" && st !== "done") };
}

// A small tree icon and the count of agents below this helper (its helpers,
// and theirs). The icon is drawn by the mod (below.svg), not a font glyph, so
// no digit or letter can be mistaken for it; it reads as "has helpers". "+N"
// stays for hidden helpers only (the name strip under the third helper). A
// solid pill on the sprite's lower-right edge, in the frame's own colours:
// only a corner of the sprite is under it (never the face), and it stays clear
// of the desk's props and monitor. The first helper starts 3 px in and the pill
// grows to the right, so nothing is cut at the room's left.
function belowBadge(n) {
  const f = frameOf()?.frame || null;
  let ink = C.bg;
  let base = div().absolute().top(25).left(19).h(10).px(2).flex().items_center().gap(2).rounded(5).bg(C.ink);
  if (f === "neon") { ink = bar(1); base = div().absolute().top(25).left(19).h(10).px(2).flex().items_center().gap(2).border(1).border_color(bar(1)).bg(C.bg); }
  else if (f === "crt") { ink = bar(0); base = div().absolute().top(25).left(19).h(10).px(2).flex().items_center().gap(2).rounded(2).border(1).border_color(bar(0)).bg("#000000"); }
  else if (f === "console") { ink = "#000000"; base = div().absolute().top(25).left(19).h(10).px(2).flex().items_center().gap(2).rounded(5).bg(bar(0)); }
  return base.tooltip(`${n} agent${n === 1 ? "" : "s"} below it`)
    .child(svg("mods/office/assets/icons/below.svg").size(7).text_color(ink))
    .child(div().flex_none().font_family(MONO).text_size(8).font_weight(800).text_color(ink).whitespace_nowrap().child(String(n)));
}

function helperBlob(helper, i, view, more = 0) {
  const id = safeId(helper.address);
  const cast = helper.cast || castByIndex(castIndex(helper.address)).id;
  const { st, busy } = helperState(helper);
  const pose = st === "blocked" ? "hand" : busy ? "sit" : "doze";
  // Lower than the desk front's top, so they stand in front of it with
  // room under them for their label.
  const top = 52;
  // Its name if whoever started it gave one (`hc run --name lint`), else
  // what it runs.
  const label = helper.title || helper.command || "";
  return stop(div().id(`helper-${id}`).absolute().left(3 + i * 64).w(30).h(34).cursor_pointer()
    .on_click((_e, cx) => { cx.stop_propagation(); view.showHelper(helper.address, cx); })
    // Busy and idle are placed the same way (a loop) so they line up exactly;
    // idle just breathes slowly instead of bobbing.
    .loop("top", busy ? { from: top, to: top - 3, period: 480 + i * 70 } : { from: top - 1, to: top - 2, period: 3200 })
    .child(image(art(`${cast}-${pose}`)).w(30).h(34).opacity(busy || st === "blocked" ? 1 : 0.7))
    // A one-liner under each: what it runs, else its name.
    // Both labels stay inside the card's frame (desk-local -14..178).
    .when(!!label, (el) => el.child(div().absolute().top(33).left(-15).w(60).flex().justify_center()
      .child(div().px(3).rounded(4).bg(C.label).font_family("Geist Mono").text_size(8).font_weight(700)
        .text_color(busy ? statusOf("working").fg : st === "blocked" ? statusOf("blocked").fg : C.dim).whitespace_nowrap()
        .child(keepDashSpaces(truncate(label, more > 0 ? 6 : 10)) + (more > 0 ? ` +${more}` : "")))))
    .when(helper.below > 0, (el) => el.child(belowBadge(helper.below)))
    .when(st === "blocked", (el) => el.child(div().absolute().top(-12).left(11).text_size(12).font_weight(800).text_color(statusOf("blocked").fg).child("!")))
    // Started against its parent's permissions: a red ring and a tag.
    .when(!!helper.notAllowed, (el) => el
      .child(div().absolute().left(-3).top(-3).w(36).h(40).rounded(18).border(2).border_color("#f06a6a"))
      .child(div().absolute().top(-14).left(-10).w(50).flex().justify_center()
        .child(div().px(3).rounded(4).bg("#3a1a1a").text_size(8).font_weight(800).text_color("#ffb4b4").child("not allowed")))));
}


function deskArt(desk, person, view, helpers = [], space = null) {
  const st = statusOf(person.status);
  const typing = person.status === "working";
  const here = typing || person.status === "shell";
  const id = safeId(person.address);
  const color = castBody(person.cast);
  const [propA, propB] = deskProps(person.address);
  const dragging = view.deskDrag && view.deskDrag.address === person.address;
  const deskPic = roleArt("desk", desk.role);
  const monitorPic = roleArt("monitor", desk.role);
  const themedDesk = !!deskPic;
  const flat = themedDesk && isFlat(desk.role);
  // Where a flat console's status line goes: in the desk's recess, or for the
  // tactical station in the slot of its long rail.
  const readout = desk.role === "tactical" ? { left: 28, top: 23, w: 108 } : { left: 32, top: 55, w: 100 };
  const themedMonitor = !!monitorPic && !flat;
  // Labels get their own lines under the name (three at most, then "+N"):
  // the name moves up a little and the desk grows to hold them, up to the
  // slot's height (148), so they never reach the desk below.
  const tagRows = deskLabelFit(typeof view.labelsOf === "function" ? view.labelsOf(person) : person.labels || []).rows;
  const nameTop = tagRows >= 3 ? 79 : tagRows === 2 ? 86 : 93;
  const deskH = Math.min(148, Math.max(128, nameTop + 20 + tagRows * 15 + 4));
  return div().id(tokenId(`desk-${id}`, view.lookKey)).absolute().left(desk.x + 4).top(desk.y + 4).w(164).h(deskH).cursor_pointer()
    // Desks slide to their new seat after a drop.
    .transition("left", { duration: 260, easing: "ease-in-out" })
    .transition("top", { duration: 260, easing: "ease-in-out" })
    .when(dragging, (el) => el.opacity(0.7))
    // The aft tactical bank: a long console wrapped around its officer, this
    // desk set into the middle of it. Drawn first, so everything else stands in it.
    .when(desk.role === "tactical" && hasArt("tactical-bank"), (el) => el
      .child(image(art("tactical-bank")).absolute().left(-52).top(6).w(268).h(96)))
    .on_mouse_down("left", (e, _cx) => view.pressDesk(person.address, space, e))
    // Every release ends the press, wherever it lands; a move with no
    // button down must never start a drag.
    .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
    .on_hover((on, cx) => view.overDesk(person.address, space, on, cx))
    .when(!!view.deskDrag && view.deskDrag.space !== space, (el) => el.cursor_not_allowed())
    .on_click((e, cx) => { cx.stop_propagation(); if (view.consumeDragClick()) return; view.focusAgent(person.address, cx, (e && e.click_count >= 2) === true); })
    // Their pane has the keyboard: Herdr's own focus color, as on the pane
    // border below. On screen but not focused (a split tab): a faint outline.
    // Just hired or re-hired (hireinto.js): a frame in the "go" colour for a few seconds.
    .when(landedNow(view.landed, person.address, Date.now()), (el) => el.child(div().absolute().left(-16).top(-20).w(196).h(Math.min(deskH + 24, 166)).rounded(13)
      .border(2).border_color(C.good).bg(alpha(C.good, "18"))
      .child(div().absolute().right(6).top(4).px(5).h(14).flex().items_center().rounded(7).bg(C.good).text_size(9).font_weight(800).text_color(C.bg).child("NEW"))))
    .when(person.focused || person.shown, (el) => el.child(div().absolute().left(-14).top(-18).w(192).h(Math.min(deskH + 20, 162)).rounded(12)
      .border(person.focused ? 2 : 1).border_color(person.focused ? FOCUS : C.faint)
      .bg(person.focused ? "#e0a15a12" : "#00000000")))
    // A theme's own monitor (a CRT, a slim console display) is drawn around
    // the screen, which stays where it was, so the text and status ring fit.
    .when(themedMonitor, (el) => el.child(image(monitorPic).absolute().left(58).top(-8).w(86).h(56)))
    .when(!flat, (el) => el.child(div().absolute().left(68).top(0).w(66).h(36).rounded(themedMonitor ? 6 : 3).bg(C.screen).border(2).border_color(here ? st.fg : C.faint)
      .px(3).py(3).overflow_hidden()
      .child(monitorText(person, id))))
    .when(!themedMonitor && !flat, (el) => el.child(div().absolute().left(98).top(36).w(6).h(4).bg(C.faint)))
    // Asleep: the Zzz floats over their empty desk, not over them in the lounge.
    .when(person.status === "idle" || person.status === "unsure", (el) => el.child(
      div().id(`zzz-${id}`).absolute().left(14).top(4).text_size(12).font_weight(700).text_color(C.dim)
        .loop("opacity", { from: 0.3, to: 1, period: 1600 })
        .loop("top", { from: 18, to: 6, period: 1600 })
        .frames(["z", "z Z", "z Z z", "z Z z"], 600),
    ))
    .when(!themedDesk, (el) => el.child(div().absolute().left(0).top(40).w(164).h(10).rounded(2).bg(C.desk)))
    .when(themedDesk, (el) => el.child(image(deskPic).absolute().left(0).top(40).w(164).h(34)))
    // A flat console has no monitor: its status line is set into the desk, in the
    // recess the picture leaves for it (x 30 to 134, y 54 to 71 of the card).
    .when(flat, (el) => el.child(div().absolute().left(readout.left).top(readout.top).w(readout.w).h(15).rounded(3).bg(C.screen).border(2).border_color(here ? st.fg : C.faint)
      .px(4).overflow_hidden().child(monitorText(person, id))))
    .when(propsOn(), (el) => el
      .child(deskProp(propA, 42, 41, `${id}-a`, typing))
      .child(deskProp(propB, 142, 41, `${id}-b`, typing)))
    .child(div().absolute().left(12).top(42).w(28).h(5).rounded(1).bg("#2a3140"))
    // Only once they have had time to walk over: the desk is drawn at once
    // but the person takes 900ms to get there.
    .when(typing && person.statusMs >= 1000 && !walkingNow(view, person.address), (el) => el
      .child(div().id(`tapl-${id}`).absolute().left(12).w(9).h(5).rounded(3).bg(color).loop("top", { from: 40, to: 37, period: 260 }))
      .child(div().id(`tapr-${id}`).absolute().left(31).w(9).h(5).rounded(3).bg(color).loop("top", { from: 37, to: 40, period: 310 })))
    .when(!themedDesk, (el) => el
      .child(div().absolute().left(6).top(50).w(152).h(22).rounded(2).bg(C.deskFront))
      .child(div().absolute().left(64).top(55).w(28).h(2).rounded(1).bg("#5a4630"))
      .child(div().absolute().left(64).top(63).w(28).h(2).rounded(1).bg("#5a4630")))
    .children(helpers.slice(0, HELPERS_SHOWN).map((helper, i) => helperBlob(helper, i, view,
      i === HELPERS_SHOWN - 1 ? Math.max(0, helpers.length - HELPERS_SHOWN) : 0)))
    // Name, then tab and labels on one line, at the bottom of the desk card.
    .child(v_flex().absolute().left(0).top(nameTop).w(164).items_center().pb(4)
      .child(nameTag(person, false, view))
      .child(deskTags(person, view, id)));
}

// Under a desk's name: its labels (the tab is not shown for now, see issue
// #44), wrapping onto up to three lines inside the desk's slot; what does not
// fit is a "+N" chip that opens the card, where all of them are. A chip
// filters the floor to that label, as on the card.
function deskTags(person, view, id) {
  const labels = typeof view.labelsOf === "function" ? view.labelsOf(person) : person.labels || [];
  const query = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
  const on = new Set(labelTerms(query));
  const fit = deskLabelFit(labels);
  return v_flex().items_center().gap(2).w(160)
    .when(labels.length > 0, (col) => col.child(h_flex().flex_wrap().justify_center().gap(3).w(160)
      .children(labels.slice(0, fit.shown).map((label) => {
        const k = labelKey(label);
        const lit = on.has(k);
        return stop(div().id(`desk-label-${id}-${safeId(k)}`).px(4).h(12).flex().items_center().rounded(6).cursor_pointer()
          .bg(lit ? C.accent : C.chip).text_size(8).text_color(lit ? C.accentInk : C.soft)
          .tooltip(lit ? "Show everyone again" : `Show only #${k}`)
          .on_click((_e, cx) => { cx.stop_propagation(); view.toggleLabelFilter(label); cx.notify(); })
          .child(`#${truncate(label, 14)}`));
      }))
      .when(fit.more > 0, (row) => row.child(stop(div().id(`desk-label-more-${id}`).px(4).h(12).flex().items_center().rounded(6).cursor_pointer()
        .bg(C.chip).text_size(8).text_color(C.soft).tooltip(labels.slice(fit.shown).map((l) => `#${l}`).join(" "))
        .on_click((_e, cx) => { cx.stop_propagation(); view.focusAgent(person.address, cx, true); })
        .child(`+${fit.more}`))))));
}


// The card's content: a column the card types fill (detailCard, helperCard).
// cardFrame puts it on the floor.
function cardShell() {
  return v_flex().w_full().p(12).gap(6);
}

// The card itself, pinned to the floor's top right and as tall as what is on
// it. It sits in a clear column down the floor's right edge, which scrolls
// when the card is taller than the floor. Built like the floor's own scroll:
// a box with a fixed size (top to bottom of the floor) holding a full-size
// scroller, so the card inside keeps its natural height.
// The card's ×. In a neon frame the card's cut corner is drawn under the
// card's content, so it never covers the button.
function cardClose(view) {
  return skinKey(div().id("detail-close").tooltip("Close").on_click((_e, cx) => view.clear(cx)), { under: C.card, px: 7 },
    (sk) => [skinText(sk, "×", "md", 700)],
    (el) => el.px(6).cursor_pointer().text_color(C.dim).child("×"));
}

// While a card is open, the floor (or the graph in its place) takes the
// keyboard when pressed, so Esc there closes the card (view.floorKey).
export function withFloorKeys(el, model, view) {
  return el.when(!!(model && model.selected) && !!view.floorFocus, (e2) => e2.track_focus(view.floorFocus).on_key_down((e, cx) => view.floorKey(e, cx)));
}

function cardFrame(view, body, top = 12) {
  return div().absolute().right(12).top(top).bottom(12).w(268)
    .child(div().id("office-detail-scroll").size_full().overflow_y_scrollbar()
      .child(div().id("office-detail").w_full().rounded(12)
        .when(!!view.cardFocus, (el) => el.track_focus(view.cardFocus).on_key_down((e, cx) => view.cardKey(e, cx)))
        // Only × and Esc put it away (and a click on empty floor, drawFloor):
        // a press outside it (a divider, a pane border, a terminal, the header
        // or the rail) leaves it open. A press on it goes no further, so the
        // floor or graph under it neither drags nor pans.
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => cx.stop_propagation())
        .bg(C.card).border(1).border_color(C.line)
        .when(!!crt(), (el) => el.relative().overflow_hidden().child(scanlines(220, bar(0))))
        .when(!!frameOf(), (el) => frameBox(el.relative(), 1, C.floor))
        .child(div().relative().child(body))));
}

const helperBusy = (h) => h.status === "working" || (!!h.command && h.status !== "blocked" && h.status !== "done");
const helperPose = (h) => (h.status === "blocked" ? "hand" : helperBusy(h) ? "type" : "doze");
const helperWord = (h) => (h.status === "blocked" ? "NEEDS YOU" : helperBusy(h) ? "BUSY" : statusOf(h.status).label);
const helperColor = (h) => (h.status === "blocked" ? statusOf("blocked").fg : helperBusy(h) ? statusOf("working").fg : C.dim);

// One row of a helper tree, built like a person on the floor: its sprite, its
// name, what it is doing (BUSY, NEEDS YOU, DONE, IDLE, SHELL for a plain
// terminal) and for how long, a chevron at the right. Nesting is drawn as
// thin connector lines (e.guides, subtree.js layoutTree) plus the indent, and
// a row whose parent is not the row above says "of <parent>". A click shows
// that helper's own window (drawHelperView).
const TREE_ROW_PX = 24;
const TREE_HEAD_PX = 18;
const TREE_GUT = 14;

function treeRow(e, view, mono = false, narrow = false) {
  const f = frameOf()?.frame || null;
  const line = f ? alpha(bar(0), "99") : C.dim;
  const hover = f ? alpha(bar(0), "26") : C.chip;
  const word = helperWord(e);
  const depth = e.guides.length;
  const lines = [];
  e.guides.forEach((g, i) => {
    const x = 4 + TREE_GUT * i + 7;
    if (g === "pass") lines.push(div().absolute().left(x).top(0).w(1).h(TREE_ROW_PX).bg(line));
    else if (g === "tee" || g === "elbow") {
      lines.push(div().absolute().left(x).top(0).w(1).h(g === "tee" ? TREE_ROW_PX : TREE_ROW_PX / 2).bg(line));
      lines.push(div().absolute().left(x).top(TREE_ROW_PX / 2).w(TREE_GUT - 5).h(1).bg(line));
    }
  });
  const nameText = truncate(e.name, narrow ? 12 : 16);
  return stop(h_flex().id(`trow-${safeId(e.address)}`).relative().w_full().h(TREE_ROW_PX).flex_none().pl(4 + TREE_GUT * depth + 3).pr(6).gap(6).items_center().rounded(4).cursor_pointer()
    .hover((x) => x.bg(hover))
    .on_click((_e, cx) => { cx.stop_propagation(); view.showHelper(e.address, cx); })
    .children(lines)
    .child(image(art(`${e.cast}-${helperPose(e)}`)).flex_none().w(14).h(17))
    .child(div().flex_none().whitespace_nowrap().text_size(ts("xs")).font_weight(700).text_color(C.ink).when(mono, (el) => el.font_family(MONO)).child(mono ? nameText.toUpperCase() : nameText))
    .when(!!e.ofName && !narrow, (el) => el.child(div().flex_none().whitespace_nowrap().text_size(ts("xs")).text_color(C.dim).when(mono, (x) => x.font_family(MONO)).child(mono ? `OF ${truncate(e.ofName, 10).toUpperCase()}` : `of ${truncate(e.ofName, 10)}`)))
    .child(div().flex_1().min_w(0))
    .child(div().flex_none().whitespace_nowrap().text_size(ts("xs")).font_weight(700).text_color(helperColor(e)).when(mono, (el) => el.font_family(MONO)).child(word))
    .when(!narrow, (el) => el.child(div().flex_none().w(34).flex().justify_end().whitespace_nowrap().text_size(ts("xs")).text_color(C.dim).when(mono, (x) => x.font_family(MONO)).child(e.forText || "")))
    .child(div().flex_none().text_size(ts("md")).text_color(C.soft).child("›")));
}

// Entries for treeRow from a depth-first list of { address, depth, parent, name,
// cast, status, command, forText }.
function treeEntries(list, rootAddress) {
  const names = new Map(list.map((e) => [e.address, e.name]));
  return layoutTree(list).map((e) => ({ ...e, ofName: e.of && e.of !== rootAddress ? names.get(e.of) || e.of : null }));
}

// Below this many rows the whole tree shows in the card; above it only the
// first level does, each row saying how many are below it.
const CARD_TREE_ROWS = 8;

// The helpers section of an agent's card: one row each; a row shows that
// helper's terminal and card (drawHelperView). What is below a helper hangs
// under it, indented, while the tree is short.
function helperRows(helpers, view, byParent = null, ownerName = "") {
  const below = (h) => (byParent ? descendants(byParent, h.address) : []);
  const total = helpers.length + helpers.reduce((n, h) => n + below(h).length, 0);
  const open = total <= CARD_TREE_ROWS;
  const rows = [];
  for (const h of helpers) {
    const sub = below(h);
    rows.push(stop(h_flex().id(`hrow-${safeId(h.address)}`).h(30).px(4).gap(8).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(C.chip))
      .on_click((_e, cx) => { cx.stop_propagation(); view.showHelper(h.address, cx); })
      .child(image(art(`${h.cast}-${helperPose(h)}`)).w(18).h(22))
      .child(v_flex().flex_1()
        .child(div().text_size(ts("xs")).font_weight(700).text_color(C.ink).child(truncate(h.name, 20)))
        .child(div().font_family("Geist Mono").text_size(ts("xs")).text_color(C.soft).child((h.command ? keepDashSpaces(truncate(h.command, open || !sub.length ? 22 : 14)) : "—") + (!open && sub.length ? `  +${sub.length} below` : ""))))
      .child(v_flex().items_end()
        .child(div().text_size(ts("xs")).font_weight(700).text_color(helperColor(h)).child(helperWord(h)))
        .child(div().text_size(ts("xs")).text_color(C.dim).child(formatDuration(h.statusMs) || "0s")))
      .child(div().text_size(ts("xs")).text_color(C.dim).child("›"))));
    if (open) {
      const list = sub.map(({ node, depth }) => ({ ...node, depth, forText: formatDuration(node.statusMs) || "0s" }));
      for (const e of treeEntries(list, h.address)) rows.push(treeRow(e, view));
    }
  }
  return v_flex().gap(2).mt(4).pt(6).border_t(1).border_color(C.line)
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(`${ownerName ? `helpers of ${truncate(ownerName, 16)}` : "helpers"}${total > helpers.length ? ` (+${total - helpers.length} below)` : ""}`))
    .children(rows);
}

// A helper's window: its card on top of its live terminal, shown at once by
// a click on the helper (main.js showHelper). Herdr can show a terminal in a
// window overlay with a layout (as its peek does): a block for this mod
// (role "helper") over a terminal block. The window is over the layout, so
// closing it leaves the layout as it was. The layout itself is painted in
// the theme's frame colours (the mod draws only the card part), so the frame
// runs on around the terminal. The card's height is the block's: keep the
// content inside HELPER_CARD_PX at K.
const HELPER_CARD_PX = 80;

function helperViewLook() {
  const f = frameOf()?.frame || null;
  if (f === "console") return { bg: C.bg, border: null, term: null, pad: 6, gap: 6 };
  if (f === "neon") return { bg: C.bg, border: bar(0), term: alpha(bar(0), "66"), pad: 6, gap: 6 };
  if (f === "crt") return { bg: C.bg, border: alpha(bar(0), "99"), term: alpha(bar(0), "55"), pad: 6, gap: 6 };
  return { bg: C.card, border: C.line, term: null, pad: 0, gap: 0 };
}

// What is below a helper, for its window: the floor publishes the addresses
// (depth first, with depth and parent), the status is read live here. At most
// WINDOW_TREE_ROWS rows, then a "+N more" line.
const WINDOW_TREE_ROWS = 5;

function windowTree(address) {
  const infos = shared("office.helpers") || {};
  const list = (infos[address] && infos[address].below) || [];
  const live = new Map(terminals().filter((t) => t && t.address).map((t) => [t.address, t]));
  const out = [];
  for (const { address: a, depth, parent } of list) {
    const t = live.get(a);
    const info = infos[a];
    if (!t || !info) continue;
    // A terminal with no agent status is a plain shell (the floor says so too).
    const status = t.status ? officeStatus(t.status) : "shell";
    const ms = info.since && info.sinceStatus === status ? Date.now() - info.since : null;
    out.push({
      address: a, depth, parent, status, command: info.command || null,
      cast: info.cast || castByIndex(castIndex(a)).id,
      name: info.name || t.name || t.program?.name || a,
      forText: ms != null ? formatDuration(ms) || "0s" : "",
    });
  }
  return out;
}

// The rows the window shows, with its "+N more" line counted as one.
export function helperTreeSize(address) {
  const n = windowTree(address).length;
  return n ? Math.min(n, WINDOW_TREE_ROWS) + (n > WINDOW_TREE_ROWS ? 1 : 0) : 0;
}

// The tree's height in the card block, in the block's own (unscaled) pixels:
// the mod draws everything at K, so the rows are K times their nominal size.
function treeBlockPx(address) {
  const n = windowTree(address).length;
  if (!n) return 0;
  const rows = Math.min(n, WINDOW_TREE_ROWS);
  return Math.ceil((TREE_HEAD_PX + rows * TREE_ROW_PX + (n > WINDOW_TREE_ROWS ? TREE_HEAD_PX : 0) + 10) * K);
}

// The extra height of the switches row, in the block's own pixels (the mod
// draws at K).
function permsBlockPx(address, narrow = false) {
  const info = (shared("office.helpers") || {})[address];
  if (!info) return 0;
  const t = termOf(address);
  const msg = info.notAllowed || (t && t.status === "blocked" && info.ask) ? (narrow ? 2 * MSG_ROW_PX : MSG_ROW_PX) + 2 : 0;
  // In a narrow window the switches take two lines, and the buttons a row of their own.
  const perms = info.perms ? (narrow ? 2 * PERMS_ROW_PX + 4 : PERMS_ROW_PX + 4) : 0;
  return Math.ceil((perms + msg + (narrow ? NARROW_BUTTONS_PX : 0)) * K);
}

// What the window's height depends on; the window is reopened in place when
// this changes (tree rows, the switches row appearing).
export function helperShape(address, narrow = false) {
  return `${helperTreeSize(address)}:${permsBlockPx(address, narrow)}`;
}

function windowTreeView(view, mono, narrow = false) {
  const all = windowTree(view.helperAddress);
  if (!all.length) return null;
  const shown = all.length > WINDOW_TREE_ROWS ? all.slice(0, WINDOW_TREE_ROWS) : all;
  const owner = ((shared("office.helpers") || {})[view.helperAddress] || {}).name || view.helperAddress;
  const head = `Helpers of ${truncate(owner, 20)} · ${all.length}`;
  return v_flex().w_full().flex_none().mt(2).pt(2).border_t(1).border_color(C.line)
    .child(h_flex().h(TREE_HEAD_PX).items_center().px(4).text_size(ts("xs")).font_weight(700).text_color(C.dim).when(mono, (el) => el.font_family(MONO)).child(mono ? head.toUpperCase() : head))
    .children(treeEntries(shown, view.helperAddress).map((e) => treeRow(e, view, mono, narrow)))
    .when(all.length > shown.length, (el) => el.child(div().h(TREE_HEAD_PX).pl(8).text_size(ts("xs")).text_color(C.dim).when(mono, (x) => x.font_family(MONO)).child(`+${all.length - shown.length} more helpers below`)));
}

export function openHelperView(address, narrow = false) {
  const look = helperViewLook();
  const term = { type: "block", content: { terminal: address } };
  if (look.term) term.border = { width: 1, color: look.term };
  const root = {
    type: "column",
    resizable: false,
    background: look.bg,
    shadow: "lg",
    padding: look.pad,
    gap: look.gap,
    children: [
      { type: "block", size: { px: HELPER_CARD_PX + treeBlockPx(address) + permsBlockPx(address, narrow) }, content: { mod: "office", props: { role: "helper", terminal: address, narrow } } },
      term,
    ],
  };
  if (look.border) root.border = { width: 1, color: look.border };
  // A narrow app window (the least Herdr allows is 480 px) gets nearly all of its width: a share of 0.62 would leave 300 px.
  return openOverlay({ kind: "window", key: "office-helper", width: narrow ? 0.96 : 0.62, height: narrow ? 0.75 : 0.6, frame: "none", layout: root });
}

// What the card says: the floor's published entry (name, look, parent, what
// it runs, permissions) and the terminal's live status.
function helperViewData(view) {
  const address = view.helperAddress;
  const info = (shared("office.helpers") || {})[address] || {};
  const t = termOf(address) || null;
  const h = {
    address,
    status: t && !t.status ? "shell" : officeStatus(t ? t.status : null),
    command: info.command || null,
    cast: info.cast || castByIndex(castIndex(address)).id,
    name: info.name || (t && (t.name || t.program?.name)) || address,
  };
  const meta = [];
  // A message (not allowed, or what it asks) gets a line of its own under the
  // title: beside the buttons it was squeezed down to a few letters.
  let msg = null;
  if (info.notAllowed) msg = { text: `Not allowed: ${info.notAllowed}`, color: C.bad };
  else if (h.status === "blocked" && info.ask) msg = { text: info.ask, color: statusOf("blocked").fg };
  meta.push({ k: "helper of", text: info.parentName || (t && t.parent) || "—" });
  meta.push({ k: "branch", text: view.helperBranch || "—" });
  if (h.command && !(h.status === "blocked" && info.ask)) meta.push({ k: "running", text: h.command });
  const ms = info.since && info.sinceStatus === h.status ? Date.now() - info.since : null;
  return { h, info, meta, msg, word: helperWord(h), color: helperColor(h), forText: ms != null ? formatDuration(ms) || "0s" : null };
}

const PERMS_ROW_PX = 24;
const MSG_ROW_PX = 16;
const NARROW_BUTTONS_PX = 30;

// A helper's own switches, on its window: what it may do comes from the tree
// above it ("Inherited from <desk>"), and this card only narrows, so only the
// choices at or below the inherited ones are offered.
function helperViewPerms(view, d, narrow = false) {
  const perms = d.info.perms;
  const ceiling = d.info.ceiling;
  if (!perms || !ceiling) return null;
  const f = frameOf()?.frame || null;
  const hireWord = { off: "Off", helpers: "Helpers" };
  const talkWord = { off: "Off", family: "Family", space: "Space", all: "Anyone" };
  const hireOpts = HIRE.filter((o) => HIRE.indexOf(o) <= HIRE.indexOf(ceiling.hire));
  const talkOpts = TALK.filter((o) => TALK.indexOf(o) <= TALK.indexOf(ceiling.talk));
  const maxTop = Math.min(maxLimit(), ceiling.max);
  const id = safeId(d.h.address);
  const ask = (change) => view.askHelperPerm(d.h.address, change);
  const from = `Inherited from ${truncate(d.info.from || "its desk", 20)}`;
  const label = (text) => div().flex_none().text_size(ts("xs")).text_color(C.dim).when(!!f, (el) => el.font_family(MONO)).child(f ? text.toUpperCase() : text);
  const step = (sid, text, to) => stop(div().id(`${sid}-${id}`).px(5).h(18).flex().items_center().rounded(4).bg(C.card).border(1).border_color(C.line).text_size(ts("xs")).text_color(C.soft).cursor_pointer()
    .on_click((_e, cx) => { cx.stop_propagation(); ask({ max: to }); }).child(text));
  const inherited = div().flex_none().text_size(ts("xs")).font_weight(700).text_color(C.good).when(!!f, (el) => el.font_family(MONO)).child(f ? from.toUpperCase() : from);
  const hireEls = [
    label("hire"),
    div().flex_none().child(choices(`hv-hire-${id}`, hireOpts, perms.hire, (o) => hireWord[o], (o) => ask({ hire: o }))),
  ];
  const maxEl = perms.hire !== "off" ? h_flex().gap(3).items_center()
    .child(step("hv-max-dn", "−", Math.max(1, perms.max - 1)))
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.ink).child(`${perms.max}`))
    .when(perms.max < maxTop, (x) => x.child(step("hv-max-up", "+", Math.min(maxTop, perms.max + 1)))) : null;
  const talkEls = [
    label("talk"),
    div().flex_none().child(choices(`hv-talk-${id}`, talkOpts, perms.talk, (o) => talkWord[o], (o) => ask({ talk: o }))),
  ];
  const line = () => h_flex().w_full().h(PERMS_ROW_PX).flex_none().gap(8).items_center().overflow_hidden();
  if (narrow) {
    return v_flex().w_full().flex_none()
      .child(line().child(inherited).children(hireEls).when(!!maxEl, (el) => el.child(maxEl)))
      .child(line().children(talkEls));
  }
  return line().child(inherited).children(hireEls).when(!!maxEl, (el) => el.child(maxEl)).children(talkEls);
}

function helperViewButtons(view, d) {
  const id = safeId(d.h.address);
  const keys = [];
  if (d.info.notAllowed) keys.push(wideKey(`hv-allow-${id}`, "Allow this one", C.good, (cx) => view.askAllowHelper(d.h.address, cx)));
  if (view.ending === d.h.address) {
    keys.push(wideKey(`hv-end-ok-${id}`, "End it (stops and removes)", C.bad, (cx) => view.endHelper(d.h.address, cx)));
    keys.push(wideKey(`hv-end-no-${id}`, "Cancel", C.dim, (cx) => view.cancelEnd(cx)));
  } else {
    keys.push(wideKey(`hv-promote-${id}`, "Promote to desk", C.good, (cx) => view.promoteHelper(d.h.address, cx)));
    keys.push(wideKey(`hv-end-${id}`, "End", C.bad, (cx) => view.endHelper(d.h.address, cx)));
  }
  keys.push(skinKey(div().id("hv-close").tooltip("Close").on_click((_e, cx) => { cx.stop_propagation(); view.closeHelperView(); }), { under: neon() ? C.card : C.bg, px: 7, h: 20 },
    (sk) => [skinText(sk, "×", "md", 700)],
    (el) => el.px(6).cursor_pointer().text_size(ts("lg")).text_color(C.dim).child("×")));
  return h_flex().flex_none().gap(6).items_center().children(keys);
}

// The name and status, in the frame's type.
function helperViewTitle(d) {
  const name = truncate(d.h.name, 28);
  const status = `${d.word}${d.forText ? ` for ${d.forText}` : ""}`;
  const f = frameOf()?.frame || null;
  const statusEl = div().flex_none().text_size(ts("xs")).font_weight(700).text_color(d.color).when(!!f, (el) => el.font_family(MONO)).child(f ? status.toUpperCase() : status);
  let nameEl;
  if (f === "neon") nameEl = glitch(name.toUpperCase(), bar(1), "md");
  else if (f === "crt") nameEl = div().flex_none().font_family(MONO).text_size(ts("md")).font_weight(700).text_color(bar(0)).child(`${name.toUpperCase()} _`);
  else if (f === "console") nameEl = div().flex_none().text_size(ts("md")).font_weight(800).text_color(bar(0)).child(name.toUpperCase());
  else nameEl = div().flex_none().text_size(ts("md")).font_weight(800).text_color(C.ink).child(name);
  return h_flex().min_w(0).gap(8).items_center().child(nameEl).child(statusEl);
}

function helperViewMeta(d, narrow = false) {
  const f = frameOf()?.frame || null;
  // Narrow: what it runs is in its terminal below; the row keeps the parent and the branch whole.
  const meta = narrow ? d.meta.filter((m) => m.k !== "running") : d.meta;
  return h_flex().min_w(0).gap(14).items_center().overflow_hidden()
    // The keyed items ("helper of h0", "branch") keep their full width: the key
    // must never wrap or lose letters (in the console frame, upper case and the
    // narrower column cut "HELPER OF H0" down to "HELPER 0"). A long message
    // (a question, "Not allowed: ...") shrinks instead, and the last item may clip.
    .children(meta.map((m, i) => h_flex().gap(5).items_center()
      .when(!!m.k && i < meta.length - 1, (el) => el.flex_none())
      .when(!m.k, (el) => el.flex_initial().min_w(0).overflow_hidden())
      .when(i === meta.length - 1, (el) => el.min_w(0).overflow_hidden())
      .when(!!m.k, (el) => el.child(div().flex_none().whitespace_nowrap().text_size(ts("xs")).text_color(C.dim).when(!!f, (x) => x.font_family(MONO)).child(f ? m.k.toUpperCase() : m.k)))
      .child(div().text_size(ts("xs")).font_weight(m.k ? 400 : 700).text_color(m.color || C.ink).whitespace_nowrap().child(truncate(String(m.text), m.k ? 30 : 44)))));
}

export function drawHelperView(view) {
  const d = helperViewData(view);
  const pose = image(art(`${d.h.cast}-${helperPose(d.h)}`)).flex_none().w(26).h(30);
  const narrow = !!view.helperNarrow;
  const titled = h_flex().w_full().gap(10).items_center()
    .child(pose)
    .child(v_flex().flex_1().min_w(0).gap(4).child(helperViewTitle(d)).child(helperViewMeta(d, narrow)));
  // Narrow: the buttons get a row under the title instead of squeezing it.
  const top = narrow
    ? v_flex().w_full().gap(4).child(titled).child(h_flex().h(NARROW_BUTTONS_PX - 4).items_center().child(helperViewButtons(view, d)))
    : titled.child(helperViewButtons(view, d));
  const note = view.note ? div().flex_none().text_size(ts("xs")).text_color(C.bubbleInk).child(view.note) : null;
  const f = frameOf()?.frame || null;
  const tree = windowTreeView(view, !!f, narrow);
  const permsEl = d.info.perms ? helperViewPerms(view, d, narrow) : null;
  // Narrow: the message gets two lines instead of one cut-off one.
  const msgEl = d.msg ? div().w_full().flex_none().h(narrow ? 2 * MSG_ROW_PX : MSG_ROW_PX).overflow_hidden().when(!narrow, (el) => el.whitespace_nowrap()).text_size(ts("xs")).font_weight(700).text_color(d.msg.color).child(truncate(d.msg.text, narrow ? 110 : 110)) : null;
  if (f === "console") {
    // An elbow down the left, a bar along the top, the card on black.
    return h_flex().id("helper-view").size_full().gap(6).bg(C.bg).text_color(C.ink)
      .child(v_flex().w(48).flex_none().h_full().gap(4)
        .child(div().h(18).flex_none().rounded_tl(16).bg(bar(0)))
        .child(div().flex_1().rounded_bl(12).bg(bar(2))))
      .child(v_flex().flex_1().min_w(0).h_full().gap(4)
        .child(h_flex().h(10).flex_none().gap(4).child(div().flex_1().h_full().rounded_r(5).bg(bar(1))).child(div().w(60).flex_none().h_full().rounded(5).bg(bar(3))))
        .child(v_flex().flex_1().min_h(0).px(10).justify_center().rounded(10).bg(CONSOLE_BLACK).child(top).when(!!msgEl, (el) => el.child(msgEl)).when(!!permsEl, (el) => el.child(permsEl)).when(!!tree, (el) => el.child(tree)))
        .when(!!note, (el) => el.child(note)));
  }
  let box = v_flex().id("helper-view").size_full().px(12).justify_center().gap(2).bg(C.card).text_color(C.ink);
  if (f === "neon") box = frameBox(box.relative(), 0, C.bg);
  else if (f === "crt") box = frameBox(box.relative().overflow_hidden().child(scanlines(40, bar(0))), 0, C.bg);
  else box = box.border_b(1).border_color(C.line);
  return box.child(div().relative().w_full().child(top)).when(!!msgEl, (el) => el.child(msgEl)).when(!!permsEl, (el) => el.child(permsEl)).when(!!tree, (el) => el.child(tree)).when(!!note, (el) => el.child(note));
}

// The card for the selected desk as a floating panel, for a view that draws
// over the floor (the Graph view); null when nobody is selected.
export function cardOverlay(model, view, top = 12) {
  const body = detailCard(model, view);
  return body ? cardFrame(view, body, top) : null;
}

// "WORKING" as the header says it: "Working".
const statusWord = (label) => (label ? label.charAt(0) + label.slice(1).toLowerCase() : "");

// The card header's pencil: Rename and the looks, folded away until asked.
function cardEditKey(view, address, editing, id) {
  return skinKey(div().id(`card-edit-key-${id}`).tooltip(editing ? "Done" : "Rename or change look").on_click((_e, cx) => { cx.stop_propagation(); view.toggleCardEdit(address, cx); }), { under: C.card, on: editing, h: 18, px: 4 },
    (sk) => [svg("mods/office/assets/icons/pencil.svg").size(11).text_color(sk.ink)],
    (el) => el.px(4).h(18).flex().items_center().rounded(4).cursor_pointer().bg(editing ? C.pick : "#00000000").hover((x) => x.bg(C.hover))
      .child(svg("mods/office/assets/icons/pencil.svg").size(11).text_color(editing ? C.ink : C.dim)));
}

function detailCard(model, view) {
  const person = model.selected;
  if (!person) return null;
  const helpers = (model.helpers && model.helpers.get(person.address)) || [];
  const st = statusOf(person.status);
  const shift = model.shift;
  const id = safeId(person.address);
  // A desk on another machine: whether the office tools run there (remote.js).
  const tools = person.machine && !demoOn() ? cardToolsLine(person.machine, (shared(REMOTES_DOC) || {})[person.machine]) : null;
  // It stays open while you work elsewhere (cardFrame); pressing another
  // person switches it to them (focusAgent).
  const editing = view.cardEdit === person.address;
  const dirt = dirtWords(person.dirt);
  const head = headWords(person.head);
  // The header says who, what and for how long (the name, program, status,
  // and the shift clock while one runs); the rows below are only what is set
  // or can be changed. The pencil opens Rename and the looks.
  return cardShell()
    .child(h_flex().items_center().gap(8)
      .child(image(art(`${person.cast}-${person.status === "blocked" ? "hand" : person.status === "idle" || person.status === "unsure" ? "doze" : "sit"}`)).w(36).h(42))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center()
          .child(div().flex_shrink(1).min_w(0).truncate().text_size(ts("md")).font_weight(800).text_color(C.ink).child(truncate(person.name, 20)))
          .child(div().flex_shrink(1).min_w(0).truncate().text_size(ts("sm")).text_color(C.dim).child([person.programName, person.model].filter(Boolean).join(" · ")))
          .child(cardEditKey(view, person.address, editing, id)))
        .child(h_flex().gap(6).items_center().min_w(0).overflow_hidden()
          .child(div().size(7).flex_none().rounded(4).bg(st.fg))
          .child(div().flex_none().text_size(ts("xs")).font_weight(700).text_color(st.fg).child(statusWord(st.label)))
          .child(div().flex_none().text_size(ts("xs")).text_color(C.dim).child(`${person.assumed ? "~" : ""}${formatDuration(person.statusMs) || "0s"}`))
          .when(!!shift, (el) => el.child(div().id(`card-shift-${id}`).flex_shrink(1).min_w(0).truncate().text_size(ts("xs")).text_color(C.dim).tooltip("Time on shift").child(`· ${formatDuration(shift.onShift)}`)))))
      .child(cardClose(view)))
    .when(editing, (el) => el.child(v_flex().id(`card-edit-${id}`).gap(6).p(6).rounded(6).bg(C.chip)
      .child(renameRow("name", person.name === person.castName ? person.name : `${person.name} (${person.castName})`, `rename-agent-${id}`,
        () => view.renameAgent(person.address)))
      .child(lookRow(person, view))))
    .child(permsBlock(person, model, view, id))
    .child(labelsRow(person, view, id))
    .when(typeof view.threadsWarningOf === "function", (el) => el.children(threadsLine(view, person, view.threadsWarningOf(person.address), !(tools && tools.bad), model, id)))
    .when(!!tools, (el) => el.child(toolsLine(tools)))
    .when(!!person.branch, (el) => el.child(line("branch", person.branch)))
    .when(!!dirt, (el) => el.child(line("changes", dirt)))
    .when(!!head, (el) => el.child(line("context", head)))
    .when(person.status === "blocked", (el) => el.child(askBlock(person, model, view, id)))
    .when(view.replyFor === person.address && !!view.replyInput, (el) => el.child(
      v_flex().gap(6).mt(4)
        .child(Input.new(view.replyInput).h(30).px(8).rounded(6).border(1).border_color(C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink))
        .child(wideKey(`card-send-${id}`, model.allowSend ? "Send words" : "Sending is off", C.bubbleInk, (cx) => view.answer(person.address, "words", cx))),
    ))
    .when(helpers.length > 0, (el) => el.child(helperRows(helpers, view, model.helpers, person.name)))
    .child(exitRow(person, helpers, view, id))
    .when(!!view.note, (el) => el.child(div().text_size(ts("xs")).text_color(C.bubbleInk).child(view.note)));
}

// The other end of + Hire, last on the card. Two presses: the first says what
// will happen (its pane closes and the program in it ends), the second does it.
// The words come from the plan stored when the confirm appeared (`exitShown`),
// not a fresh read: the press must not do more than these words say.
function exitRow(person, helpers, view, id) {
  const base = v_flex().gap(4).mt(4).pt(6).border_t(1).border_color(C.line);
  if (view.exiting !== person.address) {
    return base.child(h_flex().child(wideKey(`exit-${id}`, "Exit agent", C.bad, (cx) => view.exitAgent(person, cx))));
  }
  const warn = [
    person.status === "working" ? "It is working right now." : null,
    person.dirt && person.dirt.files > 0 ? `Uncommitted changes (${person.dirt.files} ${person.dirt.files === 1 ? "file" : "files"}) stay on disk.` : null,
    // Herdr ends a closed pane's dependent children; only ones started with
    // --outlive-parent keep running. Helpers with their own pane are desks,
    // not listed here.
    helpers.length ? `${helpers.length === 1 ? "Its helper ends" : `Its ${helpers.length} helpers end`} with it, unless started to outlive it.` : null,
  ].filter(Boolean);
  const plan = view.exitShown;
  if (plan?.kind === "space") warn.unshift(`It is the last pane in ${truncate(plan.name || "its space", 18)}: the space closes too.`);
  return base
    .child(div().text_size(ts("xs")).text_color(C.alertInk).child(`Close ${truncate(person.name, 16)}'s pane and end ${person.programName || "its program"}?`))
    .children(warn.map((w) => div().text_size(ts("xs")).text_color(C.soft).child(w)))
    .child(h_flex().gap(6).items_center()
      .child(wideKey(`exit-ok-${id}`, plan?.kind === "space" ? "Exit and close the space" : "Exit (ends its terminal)", C.bad, (cx) => view.exitAgent(person, cx)))
      .child(wideKey(`exit-no-${id}`, "Cancel", C.dim, (cx) => view.cancelExit(cx))));
}

const keyWords = (keys) => (keys || []).join(" ");

// The TUI card's blocked section: what they are stuck on, what they last said,
// and the keys each answer will send, read off their screen before you press.
function askBlock(person, model, view, id) {
  const choice = person.choice;
  const armed = view.trust && view.trust.address === person.address ? view.trust : null;
  const block = v_flex().gap(4).mt(4).pt(6).border_t(1).border_color(C.line)
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.bubbleInk).child("stuck on"))
    .child(div().text_size(ts("sm")).text_color(C.ink).child(person.ask ? truncate(person.ask, 160) : "could not spot the question"));
  if (person.askCommand && person.askCommand.length) {
    const box = v_flex().mt(2).px(6).py(4).rounded(4).bg(C.screen).border(1).border_color(C.line);
    for (const [i, row] of person.askCommand.entries()) {
      box.child(div().font_family("Geist Mono").text_size(ts("xs")).text_color(i ? C.soft : C.ink).child(keepDashSpaces(truncate(row, 90))));
    }
    block.child(box);
  }
  if (person.said && person.said.length) {
    block.child(div().mt(2).text_size(ts("xs")).font_weight(700).text_color(C.dim).child("last said"));
    for (const said of person.said) block.child(div().text_size(ts("xs")).text_color(C.soft).child(truncate(said, 120)));
  }
  if (!choice) return block.child(div().text_size(ts("xs")).text_color(C.dim).child("reading their screen…"));
  block.child(h_flex().gap(6).mt(4).flex_wrap().children([
    wideKey(`card-y-${id}`, "Y", C.good, (cx) => view.answer(person.address, "approve", cx)),
    wideKey(`card-n-${id}`, "N", C.bad, (cx) => view.answer(person.address, "deny", cx)),
    wideKey(`card-s-${id}`, "S words", C.bubbleInk, (cx) => view.answer(person.address, "s", cx)),
  ]));
  if (choice.always) {
    block.child(armed
      ? h_flex().gap(6).items_center()
        .child(wideKey(`card-A-ok-${id}`, `Confirm: ${truncate(choice.always.label, 26)}`, "#ffd27a", (cx) => view.confirmTrust(cx)))
        .child(wideKey(`card-A-no-${id}`, "Cancel", C.dim, (cx) => view.cancelTrust(cx)))
      : wideKey(`card-A-${id}`, `A always · ${truncate(choice.always.label, 30)}`, "#ffd27a", (cx) => view.armTrust(person.address, cx)));
  }
  return block.child(div().text_size(ts("xs")).text_color(C.dim).child(model.allowSend
    // The keys each button sends stay visible, just out of the buttons.
    ? `press Y or N · Y sends ${keyWords(choice.approve)} · N sends ${keyWords(choice.deny)}`
    : `Y ${keyWords(choice.approve)} · N ${keyWords(choice.deny)} · sending is off, buttons focus only`));
}

// A row of choices, the current one filled; `tip(opt)` says what each does.
function choices(id, options, current, label, pick, tip = null) {
  return h_flex().gap(3).flex_wrap().children(options.map((opt) => {
    const on = opt === current;
    return stop(div().id(`${id}-${opt}`).when(!!tip, (el) => el.tooltip(tip(opt))).px(6).h(18).flex().items_center().rounded(4).cursor_pointer()
      .bg(on ? C.accent : C.card).border(1).border_color(on ? C.good : C.line)
      .text_size(ts("xs")).font_weight(on ? 700 : 500).text_color(on ? C.accentInk : C.soft)
      .hover((s2) => s2.bg(on ? C.accent : C.chip))
      .on_click((_e, cx) => { cx.stop_propagation(); pick(opt, cx); })
      .child(label(opt)));
  }));
}

// "3 of 6 helpers": the desk's one budget, counted over every level of its
// tree. Agents over it are flagged (or ended, with End extra helpers on),
// newest first. The words are graph-layout.js budgetWords, so the card and
// the Agent Graph say the same thing.
export function budgetText(b) {
  return budgetWords(b);
}

// What is wrong with a desk's helpers, in the card's own terms, or null when
// nothing is: `p` is what the card's switches show (so the line never
// contradicts them), `b` the tree's budget (who is running, who is over).
// Hire Off with helpers still running: "3 helpers running, hire is Off".
// Over the count: "7 helpers, 1 over the limit".
export function budgetTrouble(b, p) {
  if (!b || !p || !(b.used > 0)) return null;
  const n = (k) => `${k} helper${k === 1 ? "" : "s"}`;
  if (p.hire === "off") return `${n(b.used)} running, hire is Off`;
  // The tree's own list of who is over (budget.js: the newest first, over
  // every level), or at least what the card's count leaves out.
  const over = Math.max(Array.isArray(b.over) ? b.over.length : 0, b.used - (Number.isInteger(p.max) ? p.max : b.max));
  return over > 0 ? `${n(b.used)}, ${over} over the limit` : null;
}

// The card's helper count: click it to type a number (main.js openMax);
// Enter or leaving the box sets it, from 1 up to the helper limit.
function maxCount(view, address, max, id) {
  if (view.maxFor === address && view.maxInput) {
    return stop(div().id(`max-box-${id}`).w(44).child(Input.new(view.maxInput).id(`max-input-${id}`).h(18).px(4).rounded(4).border(1).border_color(C.accent).bg(C.input).text_size(ts("xs")).font_weight(700).text_color(C.ink)));
  }
  if (typeof view.openMax !== "function") return div().text_size(ts("xs")).font_weight(700).text_color(C.ink).child(`${max}`);
  return stop(div().id(`max-n-${id}`).min_w(18).px(3).h(18).flex().items_center().justify_center().rounded(4).cursor_text()
    .hover((s) => s.bg(C.hover)).tooltip(`Type a number, 1 to ${maxLimit()}`)
    .on_click((_e, cx) => { cx.stop_propagation(); view.openMax(address, cx); })
    .text_size(ts("xs")).font_weight(700).text_color(C.ink).child(`${max}`));
}

// What this agent may do: hire helpers (and how many), talk to whom. Saved
// as labels on its terminal; each choice's tooltip says what it does, which
// is "asked" and "watched", never "blocked" (Herdr has no gate). Lines show
// only what needs attention: the budget when over it, a grant set outside.
// The switches show what the card set; a grant made outside it (hc label,
// maybe by the agent itself) is shown under them, to keep or undo.
function permsBlock(person, model, view, id) {
  const p = view.permsOf(person.address);
  const outside = typeof view.permsOutside === "function" ? view.permsOutside(person.address) : [];
  const hireWord = { off: "Off", helpers: "Helpers" };
  const talkWord = { off: "Off", family: "Family", space: "Space", all: "Anyone" };
  const budget = typeof view.budgetOf === "function" ? view.budgetOf(person.address) : null;
  // The tree's helpers, under the hire switch, only when something is wrong
  // with them, in the card's own terms (budgetTrouble).
  const count = budgetTrouble(budget, p);
  return v_flex().gap(5)
    .child(h_flex().gap(8).items_center()
      .child(div().w(64).flex_none().text_size(ts("xs")).text_color(C.dim).child("hire"))
      .child(choices(`hire-${id}`, HIRE, p.hire, (o) => hireWord[o], (o, cx) => view.setPerm(person.address, { hire: o }, cx), (o) => permTip("hire", o, p, model.enforce)).flex_none())
      .when(p.hire !== "off", (el) => el.child(h_flex().gap(3).items_center()
        .child(stop(div().id(`max-dn-${id}`).px(5).h(18).flex().items_center().rounded(4).bg(C.card).text_size(ts("xs")).text_color(C.soft).cursor_pointer()
          .on_click((_e, cx) => { cx.stop_propagation(); view.setPerm(person.address, { max: Math.max(1, p.max - 1) }, cx); }).child("−")))
        .child(maxCount(view, person.address, p.max, id))
        .child(stop(div().id(`max-up-${id}`).px(5).h(18).flex().items_center().rounded(4).bg(C.card).text_size(ts("xs")).text_color(C.soft).cursor_pointer()
          .on_click((_e, cx) => { cx.stop_propagation(); view.setPerm(person.address, { max: Math.min(maxLimit(), p.max + 1) }, cx); }).child("+"))))))
    // Under the switch, lined up with it, once the tree has helpers.
    .when(!!count, (el) => el.child(div().id(`budget-${id}`).pl(72).text_size(ts("xs")).font_weight(700).text_color(C.bad).child(count)))
    .when(!!count && !!view.endPaused && p.hire !== "off", (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).child("Extras are only flagged for now. They can be ended after your next change here.")))
    .child(h_flex().gap(8).items_center()
      .child(div().w(64).flex_none().text_size(ts("xs")).text_color(C.dim).child("talk"))
      .child(choices(`talk-${id}`, TALK, p.talk, (o) => talkWord[o], (o, cx) => view.setPerm(person.address, { talk: o }, cx), (o) => permTip("talk", o, p, model.enforce))))
    .when(outside.length > 0, (el) => el.child(v_flex().gap(4).p(6).rounded(6).bg("#3a1a1a").border(1).border_color("#f06a6a")
      .child(div().text_size(ts("xs")).font_weight(700).text_color("#ffb4b4")
        .child(`Its labels also say: ${outside.join(", ")}. Not set on this card, so not counted.`))
      .child(h_flex().gap(6)
        .child(wideKey(`perm-keep-${id}`, "Keep it", C.good, (cx) => view.keepOutside(person.address, cx)))
        .child(wideKey(`perm-undo-${id}`, "Undo it", C.bad, (cx) => view.undoOutside(person.address, cx))))));
}

// Pick a look: the seven blobs, the current one ringed. Clicking one gives it
// to this agent; whoever had it gets the next free one.
function lookRow(person, view) {
  return h_flex().gap(2).items_center()
    .child(h_flex().flex_1().flex_wrap().gap(2).children(CAST.map((cast, i) => {
      const on = cast.id === person.cast;
      return stop(div().id(`look-${safeId(person.address)}-${cast.id}`).w(24).h(26).rounded(6).cursor_pointer()
        .border(on ? 2 : 1).border_color(on ? C.ink : "#00000000")
        .hover((s2) => s2.bg(C.chip))
        .on_click((_e, cx) => { cx.stop_propagation(); view.pickLook(person.address, i, cx); })
        .child(image(art(`${cast.id}-sit`)).w(20).h(23).ml(1)));
    })));
}

// Labels: chips that filter the floor to that label, each with × to remove,
// and "+ label" for a box (Enter adds, commas for several, Esc cancels).
function labelsRow(person, view, id) {
  const list = view.labelsOf(person);
  const query = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
  const on = new Set(labelTerms(query));
  const chips = list.map((label) => {
    const k = labelKey(label);
    const lit = on.has(k);
    return h_flex().id(`label-${id}-${safeId(k)}`).h(18).pl(6).pr(2).gap(2).items_center().rounded(9)
      .bg(lit ? C.accent : C.chip).border(1).border_color(lit ? C.accent : C.line)
      .child(stop(div().id(`label-pick-${id}-${safeId(k)}`).cursor_pointer().text_size(ts("xs")).text_color(lit ? C.accentInk : C.ink)
        .tooltip(lit ? "Show everyone again" : `Show only #${k}`)
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleLabelFilter(label); cx.notify(); })
        .child(truncate(label, 16))))
      .child(stop(div().id(`label-drop-${id}-${safeId(k)}`).px(3).cursor_pointer().text_size(ts("xs")).text_color(lit ? C.accentInk : C.dim)
        .tooltip("Remove label")
        .on_click((_e, cx) => { cx.stop_propagation(); view.dropLabel(person.address, label, cx); })
        .child("×")));
  });
  const editing = view.labelFor === person.address && !!view.labelInput;
  const add = editing
    ? div().w(120).on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); view.cancelLabel(cx); } })
      .child(Input.new(view.labelInput).id(`label-input-${id}`).h(20).px(6).rounded(6).border(1).border_color(C.accent).bg(C.input).text_size(ts("xs")).text_color(C.ink))
    : stop(div().id(`label-add-${id}`).px(6).h(18).flex().items_center().rounded(4).text_size(ts("xs")).text_color(C.soft).cursor_pointer()
      .hover((s2) => s2.bg(C.hover))
      .when(list.length >= LABEL_MAX, (el) => el.opacity(0.5))
      .tooltip(list.length >= LABEL_MAX ? `At most ${LABEL_MAX} labels` : "Add a label")
      .on_click((_e, cx) => { cx.stop_propagation(); if (list.length < LABEL_MAX) view.openLabel(person.address, cx); })
      .child("+ label"));
  const bad = editing ? parseLabels(view.labelInput.value() || "").bad : [];
  return h_flex().gap(8).items_start()
    .child(div().w(64).flex_none().pt(2).text_size(ts("xs")).text_color(C.dim).child("labels"))
    .child(v_flex().flex_1().gap(2)
      .child(h_flex().flex_wrap().gap(4).items_center().children(chips).child(add))
      .when(editing, (el) => el.child(labelHint(bad, view.labelError))));
}

// Under a label box: the rule, red while something typed breaks it, or why
// the last Enter added nothing.
function labelHint(bad, error = null) {
  const red = !!error || bad.length > 0;
  return div().text_size(ts("xs")).text_color(red ? C.bad : C.dim)
    .child(error || (bad.length ? `Only ${LABEL_RULE}: ${truncate(bad[0], 16)}` : `${LABEL_RULE}; commas for several`));
}

// A card row with a Rename key: Herdr asks for the new name.
function renameRow(k, v, id, action) {
  return h_flex().gap(8).items_center()
    .child(div().w(64).flex_none().text_size(ts("xs")).text_color(C.dim).child(k))
    .child(div().flex_1().text_size(ts("xs")).text_color(C.ink).child(truncate(String(v ?? "—"), 22)))
    .child(skinKey(div().id(id).on_click((_e, cx) => { cx.stop_propagation(); action(); cx.notify(); }), { under: C.card, h: 18, px: 6 },
      (sk) => [skinText(sk, "Rename", "xs", 600)],
      (el) => el.px(6).h(18).flex().items_center().rounded(4).text_size(ts("xs")).text_color(C.soft).cursor_pointer().hover((s) => s.bg(C.hover)).child("Rename")));
}

// Threads, only when the desk cannot use them yet (steering.js
// threadsWarning: no office tools and no passed check): one line, red with
// the reason when the check failed, dim while it has not run, and a Fix key
// that types the check into the desk (fixKey: only into an idle one, with
// sending on). No line at all when it works. An array, for .children.
function threadsLine(view, person, w, tools, model, id) {
  if (!w) return [];
  const key = person.programKey === "shell" ? null : fixKey({ status: person.status, allowSend: model.allowSend, tools });
  return [h_flex().id(`threads-warn-${id}`).gap(8).items_center()
    .child(div().w(64).flex_none().text_size(ts("xs")).text_color(C.dim).child("threads"))
    .child(div().flex_1().min_w(0).text_size(ts("xs")).text_color(w.state === "failed" ? C.bad : C.dim).child(truncate(w.text, 60)))
    .when(!!key, (el) => el.child(skinKey(div().id(`threads-fix-${id}`).tooltip(key.tip).on_click((_e, cx) => { cx.stop_propagation(); if (key.on) view.fixThreads(person.address, cx); }), { under: C.card, h: 18, px: 6, color: key.on ? null : C.faint },
      (sk) => [skinText(sk, key.label, "xs", 600)],
      (e) => e.px(6).h(18).flex().items_center().rounded(4).text_size(ts("xs")).text_color(key.on ? C.soft : C.faint).when(key.on, (x) => x.cursor_pointer().hover((st) => st.bg(C.hover))).child(key.label))))];
}

// A desk on another machine: can the office tools run there (remote.js)?
// Wraps, since the reason is longer than a card line.
function toolsLine(t) {
  return h_flex().gap(8)
    .child(div().w(64).flex_none().text_size(ts("xs")).text_color(C.dim).child("tools"))
    .child(div().flex_1().min_w(0).text_size(ts("xs")).text_color(t.bad ? C.bad : C.ink).child(String(t.text || "—")));
}

// Keys in a fixed-width column so every value starts at the same x.
function line(k, v) {
  return h_flex().gap(8)
    .child(div().w(64).flex_none().text_size(ts("xs")).text_color(C.dim).child(k))
    .child(div().flex_1().text_size(ts("xs")).text_color(C.ink).child(truncate(String(v ?? "—"), 28)));
}

function wideKey(id, label, color, action) {
  return skinKey(div().id(id).on_click((_e, cx) => { cx.stop_propagation(); action(cx); }), { color, under: C.card, h: 20, px: 6 },
    (sk) => [skinText(sk, label, "xs", 700)],
    (el) => el.px(6).h(20).flex().items_center().rounded(4).bg("#241e12").border(1).border_color(color)
      .text_size(ts("xs")).font_weight(700).text_color(color).cursor_pointer().child(label));
}

// The backdrop pictures are drawn on this canvas (see make-starship-art.mjs).
const BACKDROP_W = 1600;
const BACKDROP_H = 900;
// Room kept above the rooms for a theme's viewscreen.
const VIEWSCREEN_PAD = 150;
const VIEWSCREEN_RATIO = 5.5;

// What decides the floor's scale: the pane's size, the look's arrangement,
// the room and lounge sizes, and who sits where (each person's address and
// status, by room). Not the time, so wandering does not search again.
function scaleKey(view, model) {
  const rooms = (model.groups || []).map((g) => `${g.id}:${(g.people || []).map((p) => `${p.address}/${p.status}/${(p.helpers || []).length}`).join(",")}`).join("|");
  return [view.width, view.height, arrangement(), arcDepthNow(), hasArt("viewscreen") ? 1 : 0, view.themeId(), JSON.stringify(view.roomShares || {}), JSON.stringify(view.rowShares || {}), view.loungeW ?? "", view.loungeSeats ? view.loungeSeats.size : 0, rooms].join("~");
}

export function drawFloor(model, view) {
  // Layout works in unscaled units; the builders scale everything. At the
  // normal size K, unless the pane is too short for the office: then the
  // floor shrinks (down to MIN_K) until it fits, and grows back when there
  // is room. Twice, because a smaller scale fits more desks per row.
  const lay = (k) => layoutFloor({ width: view.width / k, height: view.height / k, groups: model.groups, arrange: arrangement(), arcDepth: arcDepthNow(), topPad: hasArt("viewscreen") && arrangement() !== "bridge" ? VIEWSCREEN_PAD : 0, roomShares: view.roomShares, rowShares: view.rowShares, loungeW: view.loungeW, loungeSeats: view.loungeSeats, wander: { now: Date.now(), asleep: (address) => activityOf(address) === "nap" } });
  // The largest scale that fits: a smaller scale can fit more desks per row
  // and need fewer rows, so "shrink by the overflow" overshoots. A short
  // binary search over [MIN_K, K] finds the biggest one that fits.
  // "Fits" means fits at the app's zoom: view.height is in zoomed points (the
  // pane divided by the zoom, see main.js), so a zoomed-in app never draws the
  // floor taller than its pane, which would push its bottom (a bridge's
  // viewscreen, the bottom row of desks) out of sight. Zooming in still makes
  // the office bigger while the pane has room for it; once the floor fills
  // its pane, only the terminals grow.
  const room = view.height;
  const fits = (k) => { const sc = lay(k); return { sc, ok: sc.contentH * k <= room + 1 }; };
  // The search lays the floor out up to nine times; its answer depends only
  // on what scaleKey covers, so it is kept until that changes and a frame
  // lays out once.
  const key = scaleKey(view, model);
  const kept = view.scaleMemo && view.scaleMemo.key === key ? view.scaleMemo.k : null;
  let k = kept ?? K;
  let best = fits(k);
  if (kept === null && !best.ok) {
    let lo = MIN_K;
    let hi = K;
    let found = null;
    for (let i = 0; i < 7; i += 1) {
      const mid = (lo + hi) / 2;
      const t = fits(mid);
      if (t.ok) { found = { k: mid, t }; lo = mid; } else hi = mid;
    }
    if (found) { k = found.k; best = found.t; } else { k = MIN_K; best = fits(MIN_K); }
  }
  view.scaleMemo = { key, k };
  k = setScale(k);
  // The tokens below are named for the look they are drawn for (lookkey.js), and what each person
  // remembers of their last walk belongs to the old look: a switch starts them in place.
  const look = view.themeId();
  if (view.lookKey !== look) { view.lookKey = look; view.walks = new Map(); }
  let scene = best.sc;
  view.scaleNow = k;
  view.scene = scene;
  const drag = view.deskDrag;
  // At least the pane's height (min_h_full) and at least the content's, so
  // the bottom-anchored lounge, couch and rugs always have a real bottom.
  const world = div().id("office-world").relative().w_full().min_h_full().h(scene.contentH)
    .on_mouse_move((e, cx) => view.moveDesk(e, cx))
    .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
    .on_hover((on, cx) => { if (!on) view.cancelDeskDrag(cx); })
    .when(!!drag, (el) => el.cursor_grabbing())
    .child(div().absolute().left(scene.lounge.x).top(scene.lounge.y).w(scene.lounge.w).when(scene.fits, (el) => el.bottom(12 + (scene.lift || 0))).when(!scene.fits, (el) => el.h(scene.lounge.h)).rounded(16).bg(C.lounge).border(1).border_color(C.loungeEdge).when(!!frameOf(), (el) => frameBox(el, 0, C.floor)))
    .child(div().absolute().left(scene.lounge.x + (consoleFrame() ? 24 : 12)).top(scene.lounge.y + (consoleFrame() ? 10 : 8)).text_size(10).font_weight(700).text_color(C.dim).child(labelFor("lounge", "Lounge").toUpperCase()))
    // The coffee machine stands on a small table.
    .child(div().absolute().left(scene.coffee.x - 6).top(scene.coffee.y + scene.coffee.h - 6).w(scene.coffee.w + 12).h(7).rounded(2).bg(C.desk))
    .child(div().absolute().left(scene.coffee.x - 2).top(scene.coffee.y + scene.coffee.h + 1).w(5).h(26).bg(C.deskFront))
    .child(div().absolute().left(scene.coffee.x + scene.coffee.w - 3).top(scene.coffee.y + scene.coffee.h + 1).w(5).h(26).bg(C.deskFront))
    .child(image(art("coffee")).absolute().left(scene.coffee.x).top(scene.coffee.y).w(scene.coffee.w).h(scene.coffee.h))
    // Steam off the mug: two soft wisps that rise and fade, out of step.
    .child(div().id("steam-a").absolute().left(scene.coffee.x + 12).w(3).h(7).rounded(2).bg("#9bb7c9")
      .loop("top", { from: scene.coffee.y + 54, to: scene.coffee.y + 42, period: 2200 })
      .loop("opacity", { from: 0.6, to: 0, period: 2200 }))
    .child(div().id("steam-b").absolute().left(scene.coffee.x + 17).w(3).h(6).rounded(2).bg("#9bb7c9")
      .loop("top", { from: scene.coffee.y + 52, to: scene.coffee.y + 38, period: 2900 })
      .loop("opacity", { from: 0.5, to: 0, period: 2900 }))
    .child(image(art("shelf")).absolute().left(scene.shelf.x).top(scene.shelf.y).w(scene.shelf.w).h(scene.shelf.h))
    // A theme's viewscreen: the big screen at the front of the bridge.
    .when(!!scene.bridge && hasArt("viewscreen"), (el) => {
      const b = scene.bridge;
      const vh = b.h;
      const vw = Math.min(b.w * 0.8, vh * VIEWSCREEN_RATIO);
      return el.child(image(art("viewscreen")).absolute().left(b.x + (b.w - vw) / 2).top(b.y).w(vw).h(vh));
    })
    // The couch is drawn from shapes (same colors as couch.svg) so it can be
    // as wide as the lounge with one cushion under each seat: the svg keeps
    // its shape and its two cushions, so wider seats missed them.
    .child(div().absolute().left(scene.couch.x + 8).bottom(scene.couch.bottom + 22).w(scene.couch.w - 16).h(36).rounded(12).bg(C.couchBack))
    .child(div().absolute().left(scene.couch.x + 4).bottom(scene.couch.bottom + 10).w(scene.couch.w - 8).h(28).rounded(10).bg(C.couch))
    .children((scene.couchSeats || []).map((c) => div().absolute().left(c - 28).bottom(scene.couch.bottom + 16).w(56).h(18).rounded(6).bg(C.couchSeat)))
    .child(div().absolute().left(scene.couch.x + 2).bottom(scene.couch.bottom + 10).w(18).h(30).rounded(8).bg(C.couchArm))
    .child(div().absolute().left(scene.couch.x + scene.couch.w - 20).bottom(scene.couch.bottom + 10).w(18).h(30).rounded(8).bg(C.couchArm));

  for (const rug of scene.rugs) {
    const tint = rug.tint || { fill: "#222a38", edge: "#3c4a60" };
    // A theme's backdrop is centered in each room, cropped to it, behind the room's
    // tinted panel. Images are fitted inside their box, so it is sized to cover
    // the room (a room's size is what the panel below is given).
    if (hasArt("backdrop")) {
      const worldW = view.width / k;
      const worldH = Math.max(view.height / k, scene.contentH);
      const rw = rug.last ? worldW - rug.x - 12 : rug.w;
      const rh = rug.bottomRow && scene.fits ? worldH - rug.y - 12 : rug.h;
      const fit = Math.max(rw / BACKDROP_W, rh / BACKDROP_H);
      const iw = BACKDROP_W * fit;
      const ih = BACKDROP_H * fit;
      world.child(div().absolute().left(rug.x + 1).top(rug.y + 1).w(rw - 2).h(rh - 2).rounded(15).overflow_hidden()
        .child(image(art("backdrop")).absolute().left((rw - 2 - iw) / 2).top((rh - 2 - ih) / 2).w(iw).h(ih)));
    }
    world.child(div().absolute().left(rug.x).top(rug.y)
      .when(rug.last, (el) => el.right(12)).when(!rug.last, (el) => el.w(rug.w))
      .when(rug.bottomRow && scene.fits, (el) => el.bottom(12)).when(!(rug.bottomRow && scene.fits), (el) => el.h(rug.h)).rounded(16).bg(rugFill(tint.fill)).border(1).border_color(roomEdge(tint.edge))
      .when(!!frameOf(), (el) => frameBox(el, (scene.rugs.indexOf(rug) + 1), C.floor)));
    // The back wall: one long panel across the room behind the back row, its ends
    // curving forward, built from thin slices along its outline. An odd number of
    // equal slices, so the panel and its seams mirror about the room's middle.
    if (rug.aft && aftOn()) {
      const { aft } = rug;
      const at = (x) => aft.top + 18 + wallDrop(aft.points, x);
      const span = aft.x1 - aft.x0;
      const count = Math.max(1, Math.round(span / 3)) | 1;
      const slice = span / count;
      const mid = (count - 1) / 2;
      for (let i = 0; i < count; i += 1) {
        const x = aft.x0 + i * slice;
        // Each slice spans both ends of its stretch of curve (the higher end is its
        // top, and it is as tall as the drop), so the trim reads as one unbroken
        // curve instead of stairs.
        const here = Math.round(at(x));
        const next = Math.round(at(x + slice));
        const top = Math.min(here, next);
        const step = Math.abs(next - here);
        const seam = (i - mid) % 30 === 0;
        world.child(div().absolute().left(x).top(top).w(slice + 1).h(36 + step).bg(seam ? C.line : C.aft));
        world.child(div().absolute().left(x).top(top).w(slice + 1).h(2.4 + step).bg(C.aftTrim));
        world.child(div().absolute().left(x).top(top + 14).w(slice + 1).h(1.6 + step).bg(C.aftGlow).opacity(0.55));
      }
    }
    world.child(div().absolute().left(rug.x + (consoleFrame() ? 24 : 12)).top(rug.y + (consoleFrame() ? 10 : 6)).text_size(10).font_weight(700).text_color(C.soft).child(truncate(String(rug.name || "space").toUpperCase(), 28)));
    // + Hire into this room's space (hireinto.js: Hire opens on it).
    if (!demoOn() && rug.id && rug.w >= 160) world.child(stop(div().id(`room-hire-${safeId(rug.id)}`).absolute().left(rug.x + rug.w - 62).top(rug.y + (consoleFrame() ? 8 : 4))
      .px(6).h(16).flex().items_center().rounded(4).cursor_pointer().text_size(9).font_weight(700).text_color(C.dim)
      .hover((x) => x.text_color(C.good).bg(C.hover)).tooltip(`Hire into ${rug.name || "this space"}`)
      .on_click((_e, cx) => { cx.stop_propagation(); view.openHire(rug.id); })
      .child("+ HIRE")));
    // A machine that cannot run the office tools (remote.js): one quiet line in its first room.
    const toolsNote = roomToolsNotice(rug, scene.rugs);
    if (toolsNote) {
      world.child(div().absolute().left(rug.x + (consoleFrame() ? 24 : 12)).top(rug.y + (consoleFrame() ? 24 : 19)).when(rug.last, (el) => el.right(24)).when(!rug.last, (el) => el.w(Math.max(60, rug.w - 24)))
        .text_size(9).text_color(C.dim).truncate().tooltip(toolsNote).child(toolsNote));
    }
    // A bridge room has its own viewscreen at the front of the room.
    if (rug.screen && hasArt("viewscreen")) {
      world.child(image(art("viewscreen")).absolute().left(rug.screen.x).top(rug.screen.y).w(rug.screen.w).h(rug.screen.h));
    }
    // The command chair, when the theme has one.
    if (rug.chair && hasArt("chair")) {
      world.child(image(art("chair")).absolute().left(rug.chair.x).top(rug.chair.y).w(rug.chair.w).h(rug.chair.h));
    }
  }
  // Seated people go down before the desks so the desk is drawn in front of them.
  const seated = (person) => scene.spots[person.address]?.where === "desk";
  const nowMs = Date.now();
  const walking = (person, spot) => {
    const w = walkFor(view, person.address, spot, nowMs);
    return { ...w, moving: nowMs < w.at + w.delay + w.dur };
  };
  for (const person of model.visible) {
    if (seated(person)) world.child(personToken(person, { ...scene.spots[person.address], walk: walking(person, scene.spots[person.address]) }, model, view));
  }
  for (const rug of scene.rugs) {
    for (const desk of rug.desks) {
      const person = model.visible.find((p) => p.address === desk.address);
      if (person) world.child(deskArt(desk, person, view, model.helpers ? model.helpers.get(person.address) || [] : [], rug.id));
    }
  }
  // Pairs on the couch get a script; the first talks, the second answers.
  // Neighbours by seat number, not list order, so the pairs match who is
  // actually sitting together.
  // One conversation in the lounge at a time, so it can be followed: a
  // visit if anyone is on one (the visitor talks first), else the couch pairs
  // take turns, a different pair each round (chatter.js).
  const visits = [];
  const seen = new Set();
  for (const person of model.visible) {
    const spot = scene.spots[person.address];
    if (!spot || !spot.talkWith || seen.has(person.address)) continue;
    const visitor = spot.errand && spot.errand.away ? person.address : spot.talkWith;
    const host = visitor === person.address ? spot.talkWith : person.address;
    if (!scene.spots[visitor] || !scene.spots[host]) continue;
    visits.push([visitor, host]);
    seen.add(visitor);
    seen.add(host);
  }
  visits.sort((p, q) => p[0].localeCompare(q[0]));
  const couch = model.visible.filter((p) => scene.spots[p.address]?.seat === "couch" && !seen.has(p.address))
    .sort((a, b) => scene.spots[a.address].chat - scene.spots[b.address].chat);
  const couchPairs = [];
  for (let i = 0; i + 1 < couch.length; i += 2) couchPairs.push([couch[i].address, couch[i + 1].address]);
  const pair = oneConversation(visits, couchPairs, nowMs);
  if (pair) {
    const script = pickScript(pair[0], pair[1]);
    scene.spots[pair[0]] = { ...scene.spots[pair[0]], talk: chatLine(script, 0) };
    scene.spots[pair[1]] = { ...scene.spots[pair[1]], talk: chatLine(script, 1) };
  }
  const talkers = [];
  for (const person of model.visible) {
    const spot = scene.spots[person.address];
    if (!spot || seated(person)) continue;
    const walk = walking(person, spot);
    world.child(personToken(person, { ...spot, walk }, model, view));
    if (spot.talk && !walk.moving && spot.bottom != null) talkers.push({ person, spot });
  }
  // Speech on top of everyone, so a neighbour or a name tag never covers it.
  // The bubble is edged in the speaker's own color with a tail down to them.
  // Above the speaker when it fits under the lounge's top edge (clear of the
  // LOUNGE label), else below them with the tail pointing up.
  const loungeTop = (scene.worldH || scene.contentH) - scene.lounge.y - 26;
  for (const { person, spot } of talkers) {
    const color = castBody(person.cast);
    const above = spot.bottom + 86;
    const fits = above + 28 <= loungeTop;
    const tail = div().absolute().left(0).right(0).flex().justify_center()
      .child(div().w(10).h(6).bg(color).rounded(3));
    world.child(div().absolute().left(spot.x - 36).bottom(fits ? above : Math.max(4, spot.bottom - 26)).w(180).flex().justify_center()
      .child(div().relative().px(8).py(3).rounded(9).bg("#f4f1ea").border(2).border_color(color)
        .text_size(10).font_weight(600).text_color("#2a2418").whitespace_nowrap()
        .child(spot.talk)
        // The tail, part of the bubble so the two never come apart.
        .child(fits ? tail.bottom(-6) : tail.top(-6))));
  }
  // Drag handle on the lounge's right edge. Drawn last so the people at the
  // first desk, whose boxes overlap this edge, do not swallow the press.
  world.child((div().id("lounge-grip").absolute().left(scene.lounge.x + scene.lounge.w + 1).top(scene.lounge.y + 16).w(10)
    .when(scene.fits, (el) => el.bottom(16)).when(!scene.fits, (el) => el.h(Math.max(40, scene.lounge.h - 32)))
    .flex().justify_center().cursor_col_resize()
    .hover((s2) => s2.bg(C.line))
    .on_mouse_down("left", (e, cx) => view.startLoungeDrag(e, scene.lounge.w, cx))
    .child(div().w(2).h_full().rounded(1).bg(view.drag?.kind === "lounge" ? "#e0a15a" : C.line))));
  // The edges between neighbouring rooms drag the same way: the room on the
  // left and the one on the right trade width, and a double-click puts the row
  // back to its default split.
  for (const edge of scene.edges || []) {
    world.child(div().id(`room-grip-${safeId(edge.key)}`).absolute().left(edge.x).top(edge.y).w(edge.w).h(edge.h)
      .flex().justify_center().cursor_col_resize()
      .hover((s2) => s2.bg(alpha(C.line, "88")))
      .on_mouse_down("left", (e, cx) => view.startRoomDrag(e, edge, cx))
      .child(div().w(2).h_full().rounded(1).bg(view.drag?.kind === "room" && view.drag.row.ids.join("|") === edge.row.ids.join("|") ? "#e0a15a" : alpha(C.line, "66"))));
  }
  // The edges between stacked rows, the same kind of grip lying down: the row
  // above and the one below trade height, never below their own desks, and a
  // double-click puts the rows back to their default heights.
  for (const edge of scene.rowEdges || []) {
    world.child(div().id(`row-grip-${safeId(edge.key)}`).absolute().left(edge.x).top(edge.y).w(edge.w).h(edge.h)
      .flex().flex_col().justify_center().cursor_row_resize()
      .hover((s2) => s2.bg(alpha(C.line, "88")))
      .on_mouse_down("left", (e, cx) => view.startRowDrag(e, edge, cx))
      .child(div().h(2).w_full().rounded(1).bg(view.drag?.kind === "row" && view.drag.r === edge.r ? "#e0a15a" : alpha(C.line, "66"))));
  }
  if (!model.all.length) {
    world.child(div().absolute().left(scene.lounge.w + 48).top(80).text_size(14).text_color(C.soft).child("No agents yet. Team ▾ below, then + Hire, starts one."));
  }

  // Clicking empty floor puts the card away; people and desks stop the click.
  const root = withFloorKeys(div().id("office-floor").relative().size_full().bg(C.floor), model, view)
    .on_size_change((size, cx) => view.resized(size, cx))
    .on_click((_e, cx) => {
      // Both are consumed on every click, so neither carries over to the next.
      const afterDesk = view.consumeDragClick();
      const afterEdge = view.consumeEdgeClick();
      if (!afterDesk && !afterEdge) view.clear(cx);
    })
    // Edge drags follow the pointer through the whole window and end on a
    // release anywhere (edgedrag.js), so none outlives its button. Passive:
    // Herdr's own handling (its dividers, terminals) is untouched.
    .on_window_mouse_move((e, cx) => view.moveLoungeDrag(e, cx))
    .on_window_mouse_up("left", (_e, cx) => view.endLoungeDrag(cx))
    .on_mouse_up("left", (_e, cx) => view.dropDesk(cx))
    .child(div().size_full().overflow_y_scrollbar().child(world));
  if (model.selected) {
    const body = detailCard(model, view);
    if (body) root.child(cardFrame(view, body));
  }
  return root;
}

// The office-tools notice for a room on another machine, only in that
// machine's first room on the floor, so it is said once per machine.
function roomToolsNotice(rug, rugs) {
  const machine = spaceMachine(rug && rug.id);
  if (!machine || demoOn()) return null;
  const first = (rugs || []).find((r) => spaceMachine(r && r.id) === machine);
  if (first !== rug) return null;
  const all = shared(REMOTES_DOC);
  return nodeNotice(machine, all && all[machine]);
}

export function drawHire(view) {
  const spaceId = view.spaceId;
  const space = spaces().find((s) => s.id === spaceId) || spaces().find((s) => s.active);
  // A space on another machine: the agents that machine has (remote.js keeps them), and whether
  // the office tools are there (no Node.js says so; Kiro's entry is then asked of kiro-cli there).
  const hireMachine = spaceMachine(space?.id) || space?.machine || null;
  const remoteSt = hireMachine ? (shared(REMOTES_DOC) || {})[hireMachine] || null : null;
  const remoteReady = !!(remoteSt && copyUsable(remoteSt.install));
  const realCatalog = hireMachine && remoteSt && Array.isArray(remoteSt.catalog) && remoteSt.catalog.length ? remoteSt.catalog : Array.isArray(view.catalog) ? view.catalog : null;
  const catalog = demoOn() ? demoCatalog(realCatalog) : realCatalog;
  // Office MCP for new hires is on but Kiro would not get the tools (kiromcp.js).
  const kiroWarn = kiroHireWarning({ mcpOn: mcpOn(shared(MCP_DOC)), catalog, remote: !!hireMachine && !remoteReady, status: shared(kiroDoc(hireMachine)), machine: hireMachine });
  const nodeWarn = hireMachine ? nodeNotice(hireMachine, remoteSt) : null;
  const start = hireStart(space, shared(START_DOC));
  const folder = dirBase(start.folder) || "home";
  const from = start.from === "space" ? "this space's start folder" : start.from === "default" ? "the default start folder" : "the space's own folder";
  const choicesNow = pickable(spaces(), archivedIds(shared("office.archive")));
  // One header row: the New tab is "Hire into SPACE ▾" (where it goes, a
  // dropdown), then Closed, then ×. No title: the tab says it.
  // A field in one row, its label beside its box. `err`: a short message
  // drawn inside the box's right end, with a red border; the text is cut
  // before it, never under it.
  const row = (title, state, id, tip, err = null) => h_flex().items_center().gap(8)
    .child(div().w(60).flex_none().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(title))
    .child(h_flex().id(`${id}-box`).flex_1().min_w(0).h(30).items_center().rounded(6).border(1).border_color(err ? C.bad : C.line).bg(C.input).tooltip(tip)
      .child(div().flex_1().min_w(0).child(Input.new(state).id(id).h(28).px(8).border(0).bg(C.input).text_size(ts("sm")).text_color(C.ink)))
      .when(!!err, (el) => el.child(div().id(`${id}-error`).flex_none().pr(8).text_size(ts("xs")).font_weight(700).text_color(C.bad).child(err))));
  const typed = view.hireLabelsInput ? parseLabels(view.hireLabelsInput.value() || "") : { labels: [], bad: [] };
  const labelsErr = hireLabelsError(typed);
  const root = v_flex().id("office-hire").size_full().p(16).gap(10).bg(C.card).text_color(C.ink)
    .child(hireHeader(view, space, folder, from))
    .when(view.hireIntoOpen && view.hireTab !== "closed", (el) => el.child(spaceList(view, space, "hire-into", choicesNow, (id) => view.pickHireInto(id))));
  if (view.hireTab === "closed") return root.child(drawClosed(view, space));
  return root
    // Name and labels, set when it starts (the card changes them later).
    // The labels' rule is the tooltip; what is typed that breaks it turns
    // the box red with a short message inside it (hireLabelsError).
    .when(!!view.agentNameInput, (el) => el.child(row("Name", view.agentNameInput, "hire-agent-name", "What to call it, on the floor and its card")))
    .when(!!view.hireLabelsInput, (el) => el.child(row("Labels", view.hireLabelsInput, "hire-labels",
      labelsErr ? `${labelsErr.tip}. ${LABEL_RULE}; commas for several, at most ${LABEL_MAX}` : `${LABEL_RULE}; commas for several, at most ${LABEL_MAX}`, labelsErr ? labelsErr.text : null)))
    .when(!!nodeWarn, (el) => el.child(div().id("hire-node-warning").px(10).py(6).rounded(6).bg(C.chip).border(1).border_color(C.line)
      .text_size(ts("xs")).text_color(C.soft).child(nodeWarn)))
    .when(!!kiroWarn, (el) => el.child(stop(h_flex().id("hire-kiro-warning").gap(8).items_center().px(10).py(6).rounded(6).bg(C.chip).border(1).border_color(C.line)
      .child(div().flex_1().text_size(ts("xs")).text_color(C.soft).child(kiroWarn))
      .child(smallKey("hire-kiro-setup", "Set up", C.accent, () => view.openKiroTools("add", hireMachine))))))
    .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(catalogBody(catalog, view)));
}

// What is wrong with the labels typed in Hire, or null: { text, tip }.
// A label that breaks the rule is left out; past LABEL_MAX, the first ones
// are kept. Each has its own short word, so the person knows which rule.
export function hireLabelsError(typed) {
  const t = typed || { labels: [], bad: [] };
  if (t.bad && t.bad.length) return { text: "bad label", tip: `Left out: ${truncate(t.bad[0], 16)}${t.bad.length > 1 ? ` and ${t.bad.length - 1} more` : ""}` };
  if (new Set((t.labels || []).map((l) => l.toLowerCase())).size > LABEL_MAX) return { text: `${LABEL_MAX} at most`, tip: `Only the first ${LABEL_MAX} are kept` };
  return null;
}

// Hire's header, one row: the New tab, "Hire into SPACE ▾" (the space is a
// dropdown; its tooltip says where the new tab starts), the Closed tab, ×.
function hireHeader(view, space, folder, from) {
  const closed = shared("office.closed");
  const n = closed && Array.isArray(closed.list) ? closed.list.length : 0;
  const isNew = view.hireTab !== "closed";
  const tab = (id, on, kids, action) => stop(h_flex().id(`hire-tab-${id}`).gap(6).items_center().px(4).pb(6).cursor_pointer()
    .border_b(2).border_color(on ? C.accent : "#00000000")
    .on_click((_e, cx) => action(cx))
    .children(kids));
  const word = (text, on) => div().text_size(ts("sm")).font_weight(700).text_color(on ? C.ink : C.dim).child(text);
  const into = stop(h_flex().id("hire-into-btn").gap(4).items_center().px(8).h(24).rounded(6).cursor_pointer()
    .bg(C.chip).border(1).border_color(view.hireIntoOpen && isNew ? C.accent : C.line).hover((st) => st.border_color(C.accent))
    .tooltip(`Pick the space. It starts in ${folder} (${from})`)
    .on_click((_e, cx) => { if (!isNew) view.setHireTab("new", cx); else { view.toggleHireInto(); cx.notify(); } })
    .child(div().text_size(ts("sm")).font_weight(700).text_color(C.ink).child(truncate(spaceLabel(space), 28)))
    .child(div().text_size(ts("xs")).text_color(C.dim).child("▾")));
  return h_flex().w_full().gap(14).items_end().border_b(1).border_color(C.line)
    .child(tab("new", isNew, [word("Hire into", isNew), into], (cx) => view.setHireTab("new", cx)))
    .child(tab("closed", !isNew, [word(n ? `Closed · ${n}` : "Closed", !isNew)], (cx) => view.setHireTab("closed", cx)))
    .child(div().flex_1())
    .child(div().pb(6).child(skinKey(div().id("hire-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.px(4).cursor_pointer().text_size(ts("md")).text_color(C.dim).child("×"))));
}

// The spaces to pick from under an Into button (hireinto.js), the current one lit.
function spaceList(view, space, id, choices, pick) {
  return v_flex().id(`${id}-list`).gap(1).p(4).rounded(8).bg(C.input).border(1).border_color(C.line)
    .children(choices.map((sp) => stop(h_flex().id(`${id}-${safeId(sp.id)}`).gap(6).items_center().px(8).h(24).rounded(5).cursor_pointer()
      .bg(sp.id === space?.id ? C.pick : "#00000000").hover((s) => s.bg(C.hover))
      .on_click((_e, cx) => { pick(sp.id); cx.notify(); })
      .child(div().text_size(ts("sm")).text_color(sp.id === space?.id ? C.ink : C.soft).child(truncate(spaceLabel(sp), 40)))
      .when(!!sp.active, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).child("selected"))))));
}

// "Into: harbor ▾" and, open, the spaces to pick from (hireinto.js): where a
// hire or a re-hire goes. `after` is drawn beside the button (the folder).
function intoRow(view, space, id, open, toggle, pick, choices, after = null, lead = "Into:") {
  const button = stop(h_flex().id(`${id}-btn`).gap(4).items_center().px(8).h(24).rounded(6).cursor_pointer()
    .bg(C.chip).border(1).border_color(open ? C.accent : C.line).hover((s) => s.border_color(C.accent))
    .on_click((_e, cx) => { toggle(); cx.notify(); })
    .child(div().text_size(ts("sm")).font_weight(700).text_color(C.ink).child(truncate(spaceLabel(space), 34)))
    .child(div().text_size(ts("xs")).text_color(C.dim).child("▾")));
  const head = h_flex().gap(8).items_center()
    .child(div().text_size(ts("sm")).text_color(C.soft).child(lead))
    .child(button)
    .when(!!after, (el) => el.child(after));
  if (!open) return head;
  return v_flex().gap(4).child(head).child(spaceList(view, space, id, choices, pick));
}

// The Closed tab: this space's closed agents, newest first (or every space's,
// grouped, with their machine), each with what can be done about it.
function drawClosed(view, space) {
  const data = shared("office.closed") || {};
  const store = { machines: { all: Array.isArray(data.list) ? data.list : [] } };
  const here = space?.id || null;
  const total = store.machines.all.length;
  // Until the toggle is used: this space, or every space when this one has none.
  const all = view.closedAll ?? (total > 0 && !entriesFor(store, { space: here }).length);
  const rows = entriesFor(store, { space: here, all });
  const ready = new Set((machinesNow() || []).filter((m) => m && m.name && m.layout === "ready").map((m) => m.name));
  const offline = new Set(store.machines.all.map((e) => e.machine).filter((m) => m && !ready.has(m)));
  // Desks that show a plain shell now (an agent that quit can come back there).
  const shells = new Set((panes() || []).filter((p) => p && p.terminal && !agentOf(p.terminal)).map((p) => p.terminal));
  const ctx = { now: Date.now(), live: liveSessions(terminals()), offline, shells, busy: new Set(Array.isArray(data.busy) ? data.busy : []), folders: new Map(store.machines.all.filter((e) => e.folderGone).map((e) => [`${e.machine || ""}\n${e.cwd}`, "missing"])) };
  const toggle = (id, label, on, action) => stop(div().id(id).px(8).h(22).flex().items_center().cursor_pointer()
    .bg(on ? C.chip : "#00000000").text_size(ts("xs")).font_weight(600).text_color(on ? C.ink : C.dim)
    .on_click((_e, cx) => action(cx)).child(label));
  const bar = h_flex().items_center().gap(10).pt(4)
    .child(h_flex().rounded(6).border(1).border_color(C.line).overflow_hidden()
      .child(toggle("closed-here", truncate(space?.name || "this space", 18), !all, (cx) => view.setClosedAll(false, cx)))
      .child(toggle("closed-all", `All spaces · ${total}`, all, (cx) => view.setClosedAll(true, cx))))
    .child(div().text_size(ts("xs")).text_color(C.dim).child("Kept 30 days"));
  const list = v_flex().gap(2);
  let group = null;
  for (const e of rows) {
    const g = all ? `${e.spaceName || "no space"}${e.machine ? ` · on ${e.machine}` : ""}` : null;
    if (g && g !== group) {
      group = g;
      list.child(div().pt(8).pb(2).px(4).text_size(ts("xs")).font_weight(700).text_color(C.faint).child(g.toUpperCase()));
    }
    list.child(closedRow(view, e, rowState(e, ctx)));
  }
  const empty = div().pt(16).text_size(ts("sm")).text_color(C.dim)
    .child(total ? `Nothing closed in ${space?.name || "this space"}. All spaces shows the other ${total}.` : emptyClosedText(data.since, Date.now()));
  return v_flex().flex_1().min_h(0).gap(4)
    .child(bar)
    .when(!!data.note, (el) => el.child(div().px(10).py(6).rounded(6).bg(C.chip).text_size(ts("xs")).text_color(C.soft).child(String(data.note))))
    .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(rows.length ? list : empty))
    .child(div().pt(6).border_t(1).border_color(C.line).text_size(ts("xs")).text_color(C.dim)
      .child("Agents closed outside the office: a tab closed, a quit, a crash, Herdr stopped. Helpers the office ended are not kept."));
}

// A re-hire row's destination, with the picker to send it elsewhere (spaces on its machine).
function rehireInto(view, e) {
  const hidden = archivedIds(shared("office.archive"));
  const picked = view.rehireInto ? view.rehireInto.get(e.id) || null : null;
  const target = rehireTarget(e, { picked, spaces: spaces(), hidden });
  const sp = spaces().find((x) => x.id === target.space) || null;
  const open = view.rehireIntoOpen === e.id;
  return div().pt(2).child(intoRow(view, sp, `rehire-into-${safeId(e.id)}`, open, () => view.toggleRehireInto(e.id), (id) => view.pickRehireInto(e.id, id),
    pickable(spaces(), hidden, e.machine || null),
    div().text_size(ts("xs")).text_color(target.moved ? statusOf("blocked").fg : C.dim).child(intoText(e, target, spaces()).replace(/^into [^›(]*/, "").trim()),
    "Into:"));
}

const homeHere = () => {
  try {
    return home();
  } catch {
    return null;
  }
};

function closedRow(view, e, st) {
  const cast = castByIndex(Number.isInteger(e.cast) ? e.cast : castIndex(e.address));
  const faded = st.action === "fresh" || st.action === "offline";
  const can = resumableHelpers(e);
  const skip = (view.closedSkip && view.closedSkip.get(e.id)) || new Set();
  const picked = can.filter((h) => !skip.has(h.address)).length;
  const key = (bid, text, go, action, off = false) => skinKey(div().id(bid).on_click((_e, cx) => { if (!off) action(cx); }), { go: go && !off, under: C.card, h: 26, px: 10 },
    (sk) => [skinText(sk, text, "xs", 700)],
    (el) => el.px(10).h(26).flex().items_center().rounded(6).bg(go && !off ? C.accent : C.chip).text_size(ts("xs")).font_weight(700)
      .text_color(go && !off ? C.accentInk : off ? C.faint : C.ink).when(!off, (x) => x.cursor_pointer()).child(text));
  const link = (bid, text, action) => stop(div().id(bid).text_size(ts("xs")).text_color(C.dim).cursor_pointer().hover((s) => s.text_color(C.ink))
    .on_click((_e, cx) => action(cx)).child(text));
  const acts = v_flex().flex_none().items_end().gap(4);
  const sid = safeId(e.id);
  if (st.action === "rehire" && st.here) {
    acts.child(key(`closed-here-${sid}`, "Resume in its tab", true, () => view.rehireClosed(e.id, true, true)));
    acts.child(key(`closed-go-${sid}`, "Re-hire in a new tab", false, () => view.rehireClosed(e.id, true)));
  } else if (st.action === "rehire") {
    if (can.length) acts.child(key(`closed-go-${sid}`, picked ? `Re-hire with ${picked} helper${picked === 1 ? "" : "s"}` : "Re-hire alone", true, () => view.rehireClosed(e.id, !picked)));
    else acts.child(key(`closed-go-${sid}`, st.moved ? "Re-hire in another folder" : "Re-hire", true, () => view.rehireClosed(e.id, true)));
    if (can.length && picked) acts.child(key(`closed-alone-${sid}`, "Re-hire alone", false, () => view.rehireClosed(e.id, true)));
  } else if (st.action === "goto") acts.child(key(`closed-goto-${sid}`, "Go to it", false, () => view.gotoClosed(st.address)));
  else if (st.action === "fresh") acts.child(key(`closed-fresh-${sid}`, "Hire fresh in the same folder", false, () => view.freshClosed(e.id)));
  else if (st.action === "offline") acts.child(key(`closed-off-${sid}`, "Re-hire", false, () => {}, true));
  else acts.child(div().text_size(ts("xs")).text_color(C.dim).child("Re-hiring…"));
  if (st.action !== "busy") acts.child(link(`closed-forget-${sid}`, "Forget", (cx) => view.forgetClosed(e.id, cx)));
  const where = [e.spaceName, e.parent ? `helper of ${e.parentName || e.parent}` : e.tab ? e.tabName : null].filter(Boolean).join(" › ");
  const helperChip = (h) => {
    const ok = can.includes(h);
    const on = ok && !skip.has(h.address);
    return stop(h_flex().id(`closed-h-${sid}-${safeId(h.address)}`).gap(4).items_center().px(6).h(20).rounded(10).bg(C.chip).border(1).border_color(C.line)
      .when(ok, (el) => el.cursor_pointer().on_click((_ev, cx) => view.toggleClosedHelper(e.id, h.address, cx)))
      .child(div().text_size(ts("xs")).text_color(on ? C.good : C.faint).child(ok ? (on ? "☑" : "☐") : "–"))
      .child(div().text_size(ts("xs")).text_color(ok ? C.soft : C.faint).child(truncate(h.name || h.address, 18)))
      .when(!ok, (el) => el.tooltip("No session was recorded for it: hire it fresh")));
  };
  const main = v_flex().flex_1().min_w(0).gap(2)
    .child(h_flex().gap(8).items_center().min_w(0)
      .child(div().flex_none().text_size(ts("sm")).font_weight(700).child(truncate(e.name || cast.name, 24)))
      .child(div().flex_none().px(6).rounded(5).bg(C.chip).text_size(ts("xs")).text_color(C.soft).child(truncate(e.agentName || e.agent || "agent", 16)))
      .when(!!where, (el) => el.child(div().min_w(0).truncate().text_size(ts("xs")).text_color(C.dim).child(where))))
    .child(div().text_size(ts("xs")).text_color(C.dim)
      .child(`${agoText(e.finished, Date.now())} · ${e.liveShell && !st.here ? "quit" : e.why}${e.helpers && e.helpers.length ? ` · ${e.helpers.length} helper${e.helpers.length === 1 ? "" : "s"}` : ""}${e.cwd ? ` · ${truncate(tildePath(e.cwd, homeHere()), 40)}` : ""}`))
    .when(!!st.why, (el) => el.child(div().text_size(ts("xs")).text_color(st.action === "fresh" && e.failed ? C.bad : statusOf("blocked").fg).child(st.why)))
    .when(st.action === "rehire" && !st.here, (el) => el.child(rehireInto(view, e)))
    .when(!!(e.helpers && e.helpers.length), (el) => el.child(h_flex().flex_wrap().gap(4).pt(4).children(e.helpers.map(helperChip))));
  return h_flex().id(`closed-row-${sid}`).gap(10).items_start().px(8).py(8).rounded(8)
    .hover((s) => s.bg(C.input))
    .child(div().flex_none().w(36).h(42).when(faded, (el) => el.opacity(0.45)).child(image(art(`${cast.id}-sit`)).w(36).h(42)))
    .child(main)
    .child(acts);
}

// What a hire can start, as one row of choices (it wraps when there are many):
// a plain Terminal first (cd wherever you want, then start the agent
// yourself; once it runs Herdr detects it and it takes a desk like any other
// hire), then every installed agent. Ones not installed are listed under it
// (a few, "+ N more" for all); clicking one says how to get it.
const MISSING_SHOWN = 6;

function catalogBody(catalog, view) {
  if (view.catalogError) return div().text_size(ts("sm")).text_color(C.bad).child(view.catalogError);
  if (!catalog) return div().text_size(ts("sm")).text_color(C.dim).child("Looking up agents…");
  const installed = catalog.filter((a) => a && a.installed && Array.isArray(a.run));
  const missing = catalog.filter((a) => a && !a.installed && (a.name || a.key));
  // One row of big tiles: a click starts it at once. No hover on the demo
  // floor: the pointer is not part of a tour picture.
  const choice = (id, icon, name, tip, action) => stop(h_flex().id(id).h(44).px(14).items_center().gap(8).rounded(10).cursor_pointer()
    .bg(C.chip).border(1).border_color(C.line).when(!demoOn(), (el) => el.hover((s) => s.bg(C.hover).border_color(C.accent)))
    .tooltip(tip)
    .on_click(() => action())
    .child(icon)
    .child(div().text_size(ts("sm")).font_weight(700).child(name)));
  const terminal = choice("hire-terminal", div().w(20).text_size(ts("md")).font_weight(700).text_color(C.soft).child(">_"), "Terminal",
    "A plain shell: pick your own directory", () => view.pickTerminal());
  const agents = installed.map((agent, i) => ((id) => demoRing(id, choice(id, iconOf(agent, 20) || div().size(20), agent.name || agent.key || "agent",
    `Start ${agent.name || agent.key || "the agent"}`, () => view.pickAgent(agent))))(`hire-${safeId(agent.key || String(i))}`));
  const shown = view.hireMore ? missing : missing.slice(0, MISSING_SHOWN);
  const small = (id, text, on, action, tip) => stop(div().id(id).px(6).h(20).flex().items_center().rounded(6).cursor_pointer()
    .bg(on ? C.chip : "#00000000").border(1).border_color(on ? C.accent : C.line)
    .text_size(ts("xs")).text_color(on ? C.ink : C.dim).hover((s) => s.text_color(C.ink))
    .tooltip(tip)
    .on_click((_e, cx) => action(cx))
    .child(text));
  const help = missing.find((a) => agentId(a) === view.hireHelp) || null;
  // Under the tiles, the agents that are not installed, folded ("4 more
  // agents ▾"). Open, they are listed, and one of them shows how to get it.
  const open = !!view.hireMissing;
  return v_flex().gap(10)
    .child(h_flex().flex_wrap().gap(8).children([terminal, ...agents]))
    .when(missing.length > 0, (el0) => el0.child(h_flex().gap(8).items_center()
      .child(div().flex_1())
      .child(small("hire-missing-toggle", `${missing.length} more agent${missing.length === 1 ? "" : "s"} ${open ? "▴" : "▾"}`, open,
        (cx) => view.toggleHireMissing(cx), open ? "Hide the agents that are not installed" : "Agents Hire knows that are not installed here"))))
    // The install box goes above the list it came from, so it is in view
    // even when the whole list is open.
    .when(open && !!help, (el) => el.child(installBox(help, view)))
    .when(open && missing.length > 0, (el) => el
      .child(h_flex().flex_wrap().gap(4).items_center()
        .children(shown.map((a, i) => small(`hire-missing-${safeId(agentId(a)) || i}`, a.name || a.key, view.hireHelp === agentId(a),
          (cx) => view.showInstall(agentId(a), cx), `How to get ${a.name || a.key}`)))
        .when(missing.length > MISSING_SHOWN, (row) => row.child(small("hire-missing-more",
          view.hireMore ? "show fewer" : `+ ${missing.length - MISSING_SHOWN} more`, false, (cx) => view.toggleHireMore(cx),
          view.hireMore ? "Show fewer" : "Show every agent Hire knows")))));
}

// For a not-installed agent, in two short rows: what it is, then the
// command Hire would run beside its install page (or a web search, for one
// without a known page).
function installBox(agent, view) {
  const name = agent.name || agent.key;
  const { url, page } = installHelp(agent);
  const cmd = runLine(agent);
  return v_flex().id("hire-install").gap(6).px(10).py(8).rounded(8).bg(C.input).border(1).border_color(C.line)
    .child(h_flex().items_center().gap(6)
      .child(div().text_size(ts("sm")).font_weight(700).child(`${name} is not installed`))
      .child(div().flex_1().text_size(ts("xs")).text_color(C.dim).child("install it, then open Hire again"))
      .child(stop(div().id("hire-install-close").cursor_pointer().text_size(ts("sm")).text_color(C.dim).tooltip("Close")
        .on_click((_e, cx) => view.showInstall(agentId(agent), cx)).child("×"))))
    .child(h_flex().items_center().gap(8)
      .child(div().flex_1().min_w(0).overflow_hidden().px(8).h(26).flex().items_center().rounded(4).bg(C.screen)
        .tooltip(cmd ? "Hire starts it with this command" : "Hire's command for it")
        .child(div().text_size(ts("xs")).font_weight(600).text_color(C.ink).child(cmd ? truncate(cmd, 30) : "—")))
      .child(stop(div().id("hire-install-open").flex_none().px(10).h(26).flex().items_center().rounded(6).cursor_pointer()
        .bg(C.accent).text_color(C.accentInk).text_size(ts("sm")).font_weight(700)
        .tooltip(page ? `Opens ${url}` : "No known page: a web search")
        .on_click((_e, cx) => view.openInstall(url, cx))
        .child(page ? "Open install page" : "Search the web"))))
    .when(!!view.installNote, (el) => el.child(div().text_size(ts("xs")).text_color(C.bad).child(view.installNote)));
}

// New space, when Herdr knows more than one machine: a name and where it goes.
// The machines are Herdr's own names (this computer first). The buttons are
// the frame's, like every other dialog's.
export function drawNewSpace(view) {
  const choices = view.machineChoices();
  const remote = view.machinePick !== null && view.machinePick !== undefined;
  const root = v_flex().id("office-newspace").relative().size_full().p(16).gap(10).bg(C.card).text_color(C.ink);
  const framed = !!frameOf();
  return (framed ? frameBox(root, 0, C.bg) : root)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(ts("lg")).font_weight(800).when(!!crt() || !!neon(), (el) => el.font_family(MONO)).child(consoleFrame() ? "NEW SPACE" : "New space"))
      .child(skinKey(div().id("newspace-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("×"))))
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child("Name"))
    .child(stop(div().child(Input.new(view.spaceNameInput).id("newspace-name").h(32).px(8).rounded(6).border(1).border_color(C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink))))
    .child(startFolderField(view, remote ? view.machinePick : null, remote ? "A folder on " + view.machinePick + "; ~ is its home. Empty: new hires start in the space's folder." : "Empty: new hires start in the space's folder (or the default, ◐ menu)."))
    .when(choices.length > 1, (el) => el.child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child("Machine")))
    .when(choices.length > 1, (el) => el.child(v_flex().gap(6).children(choices.map((c, i) => {
      const on = view.machinePick === c.name;
      const label = c.name === null ? "This computer" : c.name;
      const note = c.ready ? null : c.layout === "loading" ? "connecting" : "offline";
      return skinKey(h_flex().id(`newspace-machine-${i}`).on_click((_e, cx) => { if (c.ready) view.pickMachine(c.name, cx); }), { on, under: C.card, h: 30, px: 12 },
        (sk) => [skinText(sk, `${on ? "● " : "○ "}${label}`, "sm", 700), ...(note ? [skinText(sk, note, "xs", 500)] : [])],
        (el) => el.h(30).px(12).gap(8).flex().items_center().rounded(6).bg(on ? C.pick : C.chip).border(1).border_color(on ? C.accent : C.line).text_color(c.ready ? C.ink : C.dim).cursor_pointer()
          .child(div().text_size(ts("sm")).font_weight(on ? 700 : 500).child(`${on ? "● " : "○ "}${label}`))
          .when(!!note, (e2) => e2.child(div().text_size(ts("xs")).text_color(C.dim).child(note))));
    }))))
    .child(div().text_size(ts("xs")).text_color(C.dim).child(remote ? "Starts in that machine's home. Empty name: named after where it starts." : "Empty name: named after its folder."))
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end()
      .child(skinKey(div().id("newspace-cancel").on_click(() => view.closeHire()), { under: C.card, h: 30, px: 14 },
        (sk) => [skinText(sk, "Cancel", "sm", 700)],
        (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(C.chip).text_size(ts("sm")).font_weight(700).text_color(C.ink).cursor_pointer().child("Cancel")))
      .child(skinKey(div().id("newspace-create").on_click((_e, cx) => view.createSpace(cx)), { go: true, under: C.card, h: 30, px: 14 },
        (sk) => [skinText(sk, "Create", "sm", 700)],
        (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(C.accent).text_size(ts("sm")).font_weight(700).text_color(C.accentInk).cursor_pointer().child("Create"))));
}

// "Start folder for new hires": a box with Clear, and under it the error
// (view.settingsNote, in the bad colour) or `hint`. Used by the space's
// settings, the default's form and New space.
// The same box for the Artifacts folder (view.artFolderInput): new artifacts are
// stored there; existing ones stay where they are.
function artifactFolderField(view, machine, hint) {
  const note = view.artNote;
  return v_flex().gap(4)
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(machine ? `Artifacts folder (on ${machine})` : "Artifacts folder"))
    .child(h_flex().gap(6).items_center()
      .child(stop(div().flex_1().min_w(0).child(Input.new(view.artFolderInput).id("artifacts-folder").h(32).px(8).rounded(6).border(1).border_color(note ? C.bad : C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink))))
      .when(view.canPickFolder(machine), (el) => el.child(skinKey(div().id("artifacts-folder-browse").tooltip("Choose a folder on this computer").on_click((_e, cx) => view.browseStartFolder(machine, cx, "art")), { under: C.card, h: 30, px: 12 },
        (sk) => [skinText(sk, "Browse…", "sm", 700)],
        (e2) => e2.px(12).h(30).flex().items_center().rounded(6).bg(C.chip).text_size(ts("sm")).font_weight(700).text_color(C.ink).cursor_pointer().child("Browse…"))))
      .child(skinKey(div().id("artifacts-folder-clear").tooltip("Empty the box; Save then removes the setting").on_click((_e, cx) => view.clearStartFolder(cx, "art")), { under: C.card, h: 30, px: 12 },
        (sk) => [skinText(sk, "Clear", "sm", 700)],
        (el) => el.px(12).h(30).flex().items_center().rounded(6).bg(C.chip).text_size(ts("sm")).font_weight(700).text_color(C.ink).cursor_pointer().child("Clear"))))
    .child(div().text_size(ts("xs")).line_height(1.4).text_color(note ? C.bad : C.dim).child(note || hint));
}

function startFolderField(view, machine, hint) {
  const note = view.settingsNote;
  return v_flex().gap(4)
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(machine ? `Start folder for new hires (on ${machine})` : "Start folder for new hires"))
    .child(h_flex().gap(6).items_center()
      .child(stop(div().flex_1().min_w(0).child(Input.new(view.startFolderInput).id("start-folder").h(32).px(8).rounded(6).border(1).border_color(note ? C.bad : C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink))))
      // The system's folder picker, this computer only (main.js browseStartFolder).
      .when(view.canPickFolder(machine), (el) => el.child(skinKey(div().id("start-folder-browse").tooltip("Choose a folder on this computer").on_click((_e, cx) => view.browseStartFolder(machine, cx)), { under: C.card, h: 30, px: 12 },
        (sk) => [skinText(sk, "Browse…", "sm", 700)],
        (e2) => e2.px(12).h(30).flex().items_center().rounded(6).bg(C.chip).text_size(ts("sm")).font_weight(700).text_color(C.ink).cursor_pointer().child("Browse…"))))
      .child(skinKey(div().id("start-folder-clear").tooltip("Empty the box; Save then removes the start folder").on_click((_e, cx) => view.clearStartFolder(cx)), { under: C.card, h: 30, px: 12 },
        (sk) => [skinText(sk, "Clear", "sm", 700)],
        (el) => el.px(12).h(30).flex().items_center().rounded(6).bg(C.chip).text_size(ts("sm")).font_weight(700).text_color(C.ink).cursor_pointer().child("Clear"))))
    .child(div().text_size(ts("xs")).line_height(1.4).text_color(note ? C.bad : C.dim).child(note || hint));
}

// A space's settings (its gear in the space menu): its name and where new
// hires start. With no space (the ◐ menu's row) it is the default start
// folder, for spaces on this computer. Enter in a box saves.
export function drawSpaceSettings(view) {
  const id = view.settingsFor;
  const space = id ? spaces().find((sp) => sp.id === id) : null;
  const machine = space ? space.machine ?? null : null;
  const saved = cleanStartPaths(shared(START_DOC));
  let here = null;
  try { here = home(); } catch { here = null; }
  const short = (p) => truncate(tildePath(p, here), 40);
  let hint;
  if (!id) hint = "For spaces on this computer without a start folder of their own. Empty: each space's folder.";
  else if (machine) hint = `A folder on ${machine}; ~ is its home. Empty: the space's folder (the default is for this computer only).`;
  else hint = saved.default ? `Empty: the default, ${short(saved.default)}.` : "Empty: the space's folder.";
  const artOnly = view.settingsKind === "artifacts";
  const artSaved = cleanStartPaths(shared(ART_FOLDER_DOC));
  let artHint;
  if (artOnly) artHint = "Where new artifacts are stored, for spaces on this computer without a folder of their own. Empty: the office's own folder. Only new artifacts: those already stored stay where they are and keep working.";
  else if (machine) artHint = `A folder on ${machine}. Empty: that machine's own folder. Only new artifacts use it.`;
  else artHint = (artSaved.default ? `Empty: the default, ${short(artSaved.default)}. ` : "Empty: the office's own folder. ") + "Only new artifacts use it; stored ones stay where they are.";
  const title = id ? "Space settings" : artOnly ? "Artifacts folder" : "Default start folder";
  const root = v_flex().id("office-spacesettings").relative().size_full().p(16).gap(10).bg(C.card).text_color(C.ink);
  const framed = !!frameOf();
  const button = (bid, text, go, action) => skinKey(div().id(bid).on_click((_e, cx) => action(cx)), { go, under: C.card, h: 30, px: 14 },
    (sk) => [skinText(sk, text, "sm", 700)],
    (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(go ? C.accent : C.chip).text_size(ts("sm")).font_weight(700).text_color(go ? C.accentInk : C.ink).cursor_pointer().child(text));
  return (framed ? frameBox(root, 0, C.bg) : root)
    .child(h_flex().justify_between().items_center()
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(div().flex_none().text_size(ts("lg")).font_weight(800).when(!!crt() || !!neon(), (el) => el.font_family(MONO)).child(consoleFrame() ? title.toUpperCase() : title))
        .when(!!space, (el) => el.child(div().min_w(0).truncate().text_size(ts("sm")).text_color(C.dim).child(truncate(space.name || "space", 24) + (machine ? ` · on ${machine}` : "")))))
      .child(skinKey(div().id("spacesettings-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("×"))))
    .when(!!view.spaceNameInput, (el) => el
      .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child("Name"))
      .child(stop(div().child(Input.new(view.spaceNameInput).id("spacesettings-name").h(32).px(8).rounded(6).border(1).border_color(C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink)))))
    .when(!artOnly, (el) => el.child(startFolderField(view, machine, hint)))
    .child(artifactFolderField(view, machine, artHint))
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end()
      .child(button("spacesettings-cancel", "Cancel", false, () => view.closeHire()))
      .child(button("spacesettings-save", view.settingsBusy ? "Checking…" : "Save", true, (cx) => view.saveSpaceSettings(cx))));
}

// Settings' Helper limit / New cards allow (a number) and Default Hire /
// Default Talk (a choice). Cards already set keep their own values.
// The Update dialog (main.js startUpdate): what it will run, or why not and
// what to run by hand; then the commands' output and the new version.
export function drawUpdate(view) {
  const u = view.upd || { state: "checking" };
  const root = v_flex().id("office-update").relative().size_full().p(16).gap(10).bg(C.card).text_color(C.ink);
  const framed = !!frameOf();
  const mono = (lines, color = C.ink) => v_flex().id(`upd-${lines.length}-${String(lines[0] || "").length}`).p(8).gap(1).rounded(6).bg(C.input).border(1).border_color(C.line).overflow_y_scrollbar().max_h(150)
    .children(lines.map((t) => div().font_family(MONO).text_size(ts("xs")).text_color(color).child(keepDashSpaces(t) || " ")));
  const tail = (text) => String(text || "").split("\n").slice(-12);
  const button = (bid, text, go, action) => skinKey(div().id(bid).on_click((_e, cx) => action(cx)), { go, under: C.card, h: 30, px: 14 },
    (sk) => [skinText(sk, text, "sm", 700)],
    (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(go ? C.accent : C.chip).text_size(ts("sm")).font_weight(700).text_color(go ? C.accentInk : C.ink).cursor_pointer().child(text));
  const label = (t) => div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(t);
  const words = (t, color = C.soft) => div().text_size(ts("sm")).line_height(1.4).text_color(color).child(t);
  const title = u.state === "done" ? "Updated" : u.state === "failed" ? "Update failed" : u.state === "refused" ? "Not updating" : "Update";
  let body = v_flex().gap(8).flex_1().min_h(0);
  if (u.state === "checking") body = body.child(words("Checking the checkout…"));
  if (u.state === "ready" || u.state === "running") {
    body = body.child(words(`${u.plan.text} The office runs, in ${u.dir}:`))
      .child(mono(u.plan.commands.map((c) => `$ ${c}`)))
      .child(words("Your terminals keep running; the office reloads at the end.", C.dim));
    if (u.state === "running") body = body.child(words(u.pull ? "Installing…" : "Pulling…", C.good));
  }
  if (u.state === "refused") {
    body = body.child(words(u.plan.text, C.bad))
      .child(label("To update by hand"))
      .child(mono(u.plan.manual.map((c) => `$ ${c}`)));
  }
  if (u.state === "done" || u.state === "failed") {
    body = body
      .child(words(u.state === "done" ? (u.to ? `Now on v${u.to}.` : "Done.") : (u.note || "It did not finish."), u.state === "done" ? C.good : C.bad))
      .when(!!u.pull, (el) => el.child(label("git pull --ff-only")).child(mono(tail(u.pull))))
      .when(!!u.install, (el) => el.child(label("install.sh --reload")).child(mono(tail(u.install))));
  }
  const buttons = h_flex().gap(8).justify_end()
    .when(u.state === "ready", (el) => el.child(button("update-cancel", "Cancel", false, () => view.closeHire())).child(button("update-go", "Update", true, (cx) => view.confirmUpdate(cx))))
    .when(u.state !== "ready" && u.state !== "running" && u.state !== "checking", (el) => el.child(button("update-close", "Close", u.state === "done", () => view.closeHire())));
  return (framed ? frameBox(root, 0, C.bg) : root)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(ts("lg")).font_weight(800).when(!!crt() || !!neon(), (el) => el.font_family(MONO)).child(consoleFrame() ? title.toUpperCase() : title))
      .child(skinKey(div().id("update-x").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("×"))))
    .child(body)
    .child(buttons);
}

export function drawHireLimit(view) {
  const root = v_flex().id("office-hirelimit").relative().size_full().p(16).gap(10).bg(C.card).text_color(C.ink);
  const framed = !!frameOf();
  const note = view.limitNote;
  const which = view.limitWhich || "limit";
  const start = which === "start";
  const hire = which === "hire";
  const talk = which === "talk";
  const choice = hire || talk;
  const title = hire ? "Default Hire" : talk ? "Default Talk" : start ? "New cards allow" : "Helper limit";
  const button = (bid, text, go, action) => skinKey(div().id(bid).on_click((_e, cx) => action(cx)), { go, under: C.card, h: 30, px: 14 },
    (sk) => [skinText(sk, text, "sm", 700)],
    (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(go ? C.accent : C.chip).text_size(ts("sm")).font_weight(700).text_color(go ? C.accentInk : C.ink).cursor_pointer().child(text));
  const body = choice
    ? choices(hire ? "hire-default-pick" : "talk-default-pick", hire ? HIRE : TALK, hire ? hireDefault() : talkDefault(), (o) => (hire ? HIRE_WORD : TALK_WORD)[o], (o, cx) => view.savePermDefault(o, cx))
    : stop(div().w(120).child(Input.new(view.limitInput).id("hirelimit-input").h(32).px(8).rounded(6).border(1).border_color(note ? C.bad : C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink)));
  const hint = hire
    ? "Hire switch a new card starts with. Cards already set keep their own."
    : talk
      ? "Talk switch a new card starts with. Cards already set keep their own."
      : start
        ? `1 to ${maxLimit()} (the Helper limit). Cards already set keep their number.`
        : "A lower limit cuts cards above it down to it while it is set; the extras are flagged, and not ended before your next change on a card.";
  return (framed ? frameBox(root, 0, C.bg) : root)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(ts("lg")).font_weight(800).when(!!crt() || !!neon(), (el) => el.font_family(MONO)).child(consoleFrame() ? title.toUpperCase() : title))
      .child(skinKey(div().id("hirelimit-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("×"))))
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(hire ? "Off, or helpers" : talk ? "Off, family, space, or anyone" : start ? "Helpers a new card starts with" : "The most helpers any card may allow"))
    .child(body)
    .child(div().text_size(ts("xs")).line_height(1.4).text_color(note ? C.bad : C.dim)
      .child(note || hint))
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end()
      .child(button("hirelimit-cancel", choice ? "Close" : "Cancel", false, () => view.closeHire()))
      .when(!choice, (el) => el.child(button("hirelimit-save", "Save", true, (cx) => view.saveHireLimit(cx)))));
}

// Set up or Remove the office tools for Kiro: the exact command, what it
// changes, then Run; afterwards what kiro-cli said, and the allow-rule hint.
export function drawKiroTools(view) {
  const root = v_flex().id("office-kirotools").relative().size_full().p(16).gap(10).bg(C.card).text_color(C.ink);
  const framed = !!frameOf();
  const which = view.kiroWhich || "add";
  // On another machine: its own kiro-cli, and the office's copy there (remote.js).
  const machine = view.kiroMachine || null;
  const install = machine ? ((shared(REMOTES_DOC) || {})[machine] || {}).install : null;
  const t = kiroConfirmText(which, appHome(), machine, install && install.say);
  const done = view.kiroResult;
  const button = (bid, text, go, action) => skinKey(div().id(bid).on_click((_e, cx) => action(cx)), { go, under: C.card, h: 30, px: 14 },
    (sk) => [skinText(sk, text, "sm", 700)],
    (el) => el.px(14).h(30).flex().items_center().rounded(6).bg(go ? C.accent : C.chip).text_size(ts("sm")).font_weight(700).text_color(go ? C.accentInk : C.ink).cursor_pointer().child(text));
  return (framed ? frameBox(root, 0, C.bg) : root)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(ts("lg")).font_weight(800).when(!!crt() || !!neon(), (el) => el.font_family(MONO)).child(consoleFrame() ? t.title.toUpperCase() : t.title))
      .child(skinKey(div().id("kirotools-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("×"))))
    .child(div().text_size(ts("xs")).font_weight(700).text_color(C.dim).child(done ? "Ran" : machine ? `This runs on ${machine}, in its login shell` : "This runs, in your login shell"))
    .child(v_flex().px(8).py(6).rounded(6).bg(C.input).border(1).border_color(C.line).text_size(ts("xs")).font_family(MONO).text_color(C.ink)
      .children(kiroLineParts(t.line).map((part, i) => div().id(`kirotools-line-${i}`).child(part))))
    .child(div().text_size(ts("xs")).line_height(1.4).text_color(C.dim).child(t.what))
    .when(!!done, (el) => el.child(div().text_size(ts("xs")).line_height(1.4).text_color(done.ok ? C.good : C.bad).child(done.text)))
    .when(!!done && done.ok && which === "add", (el) => el.child(div().text_size(ts("xs")).line_height(1.4).text_color(C.soft).child(KIRO_ALLOW_NOTE)))
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end()
      .child(button("kirotools-cancel", done ? "Close" : "Cancel", false, () => view.closeHire()))
      .when(!done, (el) => el.child(button("kirotools-run", view.kiroBusy ? "Running…" : which === "remove" ? "Remove" : "Set up", true, (cx) => view.runKiroTools(cx)))));
}

export function drawStandup(view) {
  const idle = agents().filter((a) => a.status === "idle");
  const casts = shared("office.cast") || {};
  const send = shared("office.allowSend") === true;
  const names = idle.map((a) => personName(a, null, castByIndex(casts[a.address])));
  return v_flex().id("office-standup").size_full().p(16).gap(10).bg(C.card).text_color(C.ink)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(ts("lg")).font_weight(800).child("Standup"))
      .child(skinKey(div().id("standup-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("close"))))
    .child(div().text_size(ts("sm")).text_color(C.soft).child(idle.length ? `Idle: ${names.join(", ")}` : "Nobody is idle."))
    .child(div().text_size(ts("sm")).text_color(send ? C.bubbleInk : C.dim).child(send
      ? "This types the same line into each idle terminal."
      : "Sending is off. Set the floor prop send to true after you have checked it. Nothing is typed."))
    .when(!!view.replyInput, (el) => el.child(Input.new(view.replyInput).h(34).px(8).rounded(6).border(1).border_color(C.line).bg(C.input).text_size(ts("sm")).text_color(C.ink)))
    .child(skinKey(div().id("standup-send").on_click((_e, cx) => view.sendStandup(cx)), { go: send, color: send ? null : C.dim, under: C.card, h: 32, px: 12 },
      (sk) => [skinText(sk, send ? `Send to ${idle.length}` : "Sending is off", "sm", 700)],
      (el) => el.px(12).h(32).flex().items_center().rounded(8).bg(send ? C.accent : C.chip).text_color(send ? C.accentInk : C.dim).font_weight(700).cursor_pointer()
        .child(send ? `Send to ${idle.length}` : "Sending is off")))
    .when(!!view.note, (el) => el.child(div().text_size(ts("sm")).text_color(C.bubbleInk).child(view.note)));
}

// ---- Schedules (the header's ⏰) ------------------------------------------
//
// A dialog: the list of schedules with Pause all, or the form for a new or
// changed one. Everything is kept in the shared document office.schedules
// (schedule.js); the floor sends them.

const toneColor = (tone) => (tone === "good" ? C.good : tone === "bad" ? C.bad : tone === "wait" ? statusOf("blocked").fg : C.dim);

function schedButton(id, text, go, action, opts = {}) {
  return skinKey(div().id(id).when(!!opts.tip, (el) => el.tooltip(opts.tip)).on_click((_e, cx) => action(cx)), { go, color: opts.color, fill: opts.fill, under: C.card, h: opts.h || 30, px: opts.px ?? 14 },
    (sk) => [skinText(sk, text, opts.size || "sm", 700)],
    (el) => el.px(opts.px ?? 14).h(opts.h || 30).flex().items_center().rounded(6).bg(opts.fill || (go ? C.accent : C.chip)).text_size(ts(opts.size || "sm")).font_weight(700)
      .text_color(opts.fill ? C.bg : go ? C.accentInk : opts.color || C.ink).cursor_pointer().child(text));
}

function schedIcon(id, icon, tip, color, action, armed) {
  return skinKey(div().id(id).tooltip(tip).on_click((_e, cx) => action(cx)), { color, fill: armed ? color : null, under: C.card, h: 22, px: 6 },
    (sk) => [svg(icon).size(13).text_color(sk.ink)],
    (el) => el.px(5).h(22).flex().items_center().rounded(5).bg(armed ? color : "#00000000").cursor_pointer().hover((x) => x.bg(armed ? color : C.hover))
      .child(svg(icon).size(14).text_color(armed ? C.bg : color)));
}

function schedSwitch(id, on, tip, action) {
  return stop(div().id(id).tooltip(tip).flex_none().px(8).h(20).flex().items_center().rounded(10).cursor_pointer()
    .bg(on ? C.good : C.chip).text_size(ts("xs")).font_weight(700).text_color(on ? C.header : C.dim)
    .when(!!crt() || !!neon(), (el) => el.font_family(MONO))
    .on_click((_e, cx) => action(cx)).child(on ? "on" : "off"));
}

function scheduleRow(view, s, desks, paused, now) {
  const found = desks.find((d) => d.address === s.target.address) || null;
  const name = s.target.name || s.target.address;
  const where = s.target.machine ? ` · ${s.target.machine}` : "";
  const res = resultWords(s, now, paused);
  const armed = view.schedDelete === s.id;
  const first = s.prompt.split("\n")[0];
  return h_flex().id(`sched-${safeId(s.id)}`).w_full().px(10).py(7).gap(10).items_center().rounded(8).bg(C.input).border(1).border_color(C.line)
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(h_flex().gap(6).items_center().min_w(0)
        .child(div().flex_none().size(7).rounded(4).bg(found ? statusOf(found.status).fg : C.faint))
        .child(div().flex_none().text_size(ts("sm")).font_weight(700).text_color(C.ink).child(truncate(name, 22) + where))
        .child(div().min_w(0).truncate().text_size(ts("sm")).text_color(C.soft).child(describeSpec(s.spec))))
      .child(div().min_w(0).truncate().text_size(ts("xs")).text_color(C.dim).child(`“${truncate(first, 70)}”`))
      .child(h_flex().gap(8).min_w(0)
        .child(div().flex_none().text_size(ts("xs")).text_color(C.soft).child(nextWords(s, now, paused)))
        .child(div().min_w(0).truncate().text_size(ts("xs")).text_color(toneColor(res.tone)).child(res.text))))
    .child(schedSwitch(`sched-on-${safeId(s.id)}`, s.on, s.on ? "Turn this schedule off" : "Turn this schedule on", (cx) => view.toggleSchedule(s.id, cx)))
    .child(schedButton(`sched-run-${safeId(s.id)}`, "▶ Run now", false, (cx) => view.runScheduleNow(s.id, cx), { h: 22, px: 8, size: "xs", tip: "Send it now, or as soon as the desk is idle" }))
    .child(schedIcon(`sched-edit-${safeId(s.id)}`, "mods/office/assets/icons/pencil.svg", "Edit", C.soft, (cx) => view.editSchedule(s.id, cx)))
    .child(schedIcon(`sched-del-${safeId(s.id)}`, "mods/office/assets/icons/trash.svg", armed ? "Delete this schedule? Press again" : "Delete", C.bad, (cx) => view.deleteSchedule(s.id, cx), armed));
}

function schedulesList(view) {
  const doc = cleanSchedules(shared(SCHEDULES_DOC));
  const desks = view.scheduleDesks();
  const now = Date.now();
  const rows = doc.list.map((s) => scheduleRow(view, s, desks, doc.paused, now));
  const empty = v_flex().p(14).gap(6)
    .child(div().text_size(ts("sm")).text_color(C.soft).child("No schedules yet."))
    .child(div().text_size(ts("xs")).line_height(1.45).text_color(C.dim).child("A schedule types a prompt into a desk at set times, while the office is open. A busy desk gets it once it is idle."));
  return [
    h_flex().flex_none().gap(8).items_center()
      .child(div().flex_1().text_size(ts("xs")).text_color(C.dim).child(doc.paused ? "Everything is paused: nothing is sent until you resume." : "Runs only while the office is open; missed runs are not caught up."))
      .child(div().flex_none().text_size(ts("xs")).font_weight(700).text_color(C.dim).child("Pause all"))
      .child(schedSwitch("sched-pause-all", doc.paused, doc.paused ? "Resume all schedules" : "Pause every schedule", (cx) => view.togglePauseAll(cx))),
    div().id("sched-list").flex_1().min_h(0).overflow_y_scrollbar()
      .child(v_flex().w_full().gap(6).children(rows.length ? rows : [empty])),
    h_flex().flex_none().gap(8).items_center()
      .when(!!view.schedNote, (el) => el.child(div().flex_1().text_size(ts("xs")).text_color(C.bad).child(view.schedNote)))
      .when(!view.schedNote, (el) => el.child(div().flex_1()))
      .child(schedButton("sched-new", "+ New schedule", true, (cx) => view.newSchedule(cx))),
  ];
}

function schedChip(id, label, on, action) {
  return stop(div().id(id).px(8).h(22).flex().items_center().rounded(5).cursor_pointer()
    .bg(on ? C.accent : C.input).border(1).border_color(on ? C.good : C.line)
    .text_size(ts("xs")).font_weight(on ? 700 : 500).text_color(on ? C.accentInk : C.soft)
    .when(!!crt() || !!neon(), (el) => el.font_family(MONO))
    .hover((x) => x.bg(on ? C.accent : C.chip))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(label));
}

const schedField = (input, id, w) => stop(div().w(w).flex_none().child(fieldLook(Input.new(input).id(id).h(30))));

function scheduleForm(view) {
  const f = view.schedForm;
  const desks = view.scheduleDesks();
  const got = view.scheduleFormSpec();
  const now = Date.now();
  const runs = got.spec ? nextRuns(got.spec, now, 3, now) : [];
  const t = f.target;
  const live = t ? desks.find((d) => d.address === t.address) : null;
  const targets = desks.slice(0, 30).map((d) => schedChip(`sched-target-${safeId(d.address)}`, `${truncate(d.name, 18)}${d.machine ? ` · ${d.machine}` : ""}`, !!t && t.address === d.address, (cx) => view.pickScheduleTarget(d, cx)));
  if (t && !live) targets.unshift(schedChip("sched-target-gone", `${truncate(t.name || t.address, 18)} (gone)`, true, () => {}));
  const kinds = KINDS.map((k) => schedChip(`sched-kind-${k}`, KIND_WORDS[k], f.kind === k, (cx) => view.setScheduleField("kind", k, cx)));
  const when = h_flex().gap(8).items_center().flex_wrap();
  let whenRow;
  if (f.kind === "every") whenRow = when.child(div().text_size(ts("sm")).text_color(C.soft).child("Every")).child(schedField(view.schedEvery, "sched-every", 70)).child(div().text_size(ts("sm")).text_color(C.soft).child("minutes (5 or more)"));
  else if (f.kind === "hourly") whenRow = when.child(div().text_size(ts("sm")).text_color(C.soft).child("At minute")).child(schedField(view.schedMinute, "sched-minute", 70)).child(div().text_size(ts("sm")).text_color(C.soft).child("past every hour"));
  else if (f.kind === "cron") whenRow = when.child(schedField(view.schedCron, "sched-cron", 220)).child(div().text_size(ts("xs")).text_color(C.dim).child("minute hour day month weekday"));
  else {
    whenRow = when;
    if (f.kind === "weekly") whenRow = whenRow.child(h_flex().gap(3).children(DAYS.map((d, i) => schedChip(`sched-day-${i}`, d.slice(0, 3), f.day === i, (cx) => view.setScheduleField("day", i, cx))))).child(div().text_size(ts("sm")).text_color(C.soft).child("at"));
    else whenRow = whenRow.child(div().text_size(ts("sm")).text_color(C.soft).child("At"));
    whenRow = whenRow.child(schedField(view.schedTime, "sched-time", 80)).child(div().text_size(ts("xs")).text_color(C.dim).child("HH:MM, 24-hour, local time"));
  }
  const preview = got.error
    ? div().text_size(ts("xs")).text_color(C.bad).child(got.error)
    : div().text_size(ts("xs")).text_color(C.soft).child(`${describeSpec(got.spec)} · next: ${runs.map((r) => whenWords(r, now)).join(", ") || "never"}`);
  return [
    div().id("sched-form").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().w_full().gap(8)
      .child(formLabel("Send to"))
      .child(h_flex().gap(4).flex_wrap().children(targets.length ? targets : [div().text_size(ts("sm")).text_color(C.dim).child("No desks open")]))
      .child(formLabel("Prompt"))
      .child(stop(div().child(fieldLook(Textarea.new(view.schedPrompt).id("sched-prompt").py(6)))))
      .child(formLabel("When"))
      .child(h_flex().gap(4).flex_wrap().children(kinds))
      .child(whenRow)
      .child(preview)
      .child(div().text_size(ts("xs")).line_height(1.4).text_color(C.dim).child("A busy desk gets the prompt once it is idle; a newer run replaces one still waiting. Nothing runs while Herdr is closed."))),
    h_flex().flex_none().gap(8).items_center()
      .child(div().flex_1().min_w(0).text_size(ts("xs")).text_color(C.bad).child(view.schedNote || ""))
      .child(schedButton("sched-cancel", "Cancel", false, (cx) => view.cancelScheduleForm(cx)))
      .child(schedButton("sched-save", "Save", true, (cx) => view.saveScheduleForm(cx))),
  ];
}

export function drawSchedules(view) {
  const form = !!view.schedForm;
  const title = form ? (view.schedForm.id ? "Edit schedule" : "New schedule") : "Schedules";
  const root = v_flex().id("office-schedules").relative().size_full().p(16).gap(10).bg(C.card).text_color(C.ink);
  const framed = !!frameOf();
  return (framed ? frameBox(root, 0, C.bg) : root)
    .child(h_flex().flex_none().justify_between().items_center()
      .child(div().text_size(ts("lg")).font_weight(800).when(!!crt() || !!neon(), (el) => el.font_family(MONO)).child(consoleFrame() ? title.toUpperCase() : title))
      .child(skinKey(div().id("schedules-close").tooltip("Close").on_click(() => view.closeHire()), { under: C.card }, (sk) => [skinText(sk, "×", "md", 700)], (el) => el.cursor_pointer().text_color(C.dim).child("×"))))
    .children(form ? scheduleForm(view) : schedulesList(view));
}

// The frame pieces the Agent Graph window (graph.js) draws with.
export { threadsFrameView, iconButton, headButton, frameOf, bar, alpha, MONO, skinKey, skinText };
