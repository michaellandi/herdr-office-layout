import { View, div } from "gpui-kit";
import { K, setScale } from "./src/scale.js";
import { InputState, TextareaState, ScrollHandle } from "gpui-base";
import { demoStep, parseStepCommand } from "./src/demo-steps.js";
import { agents, spaces, panes, terminals, demoOn, demoPermsOf, demoOpen, DEMO_READS, DEMO_ADDRESSES, termOf, agentOf, paneOfTerminal, paneById, sharedOnce, setShared, run, hc, turnToken } from "./src/source.js";
import { theme as appTheme } from "herdr";
// pickFolder is read from here, so a Herdr without it still loads the mod.
import * as herdrApi from "herdr";
import {
  props, shared, exec, checking, layout, nextCommand, focused, window as osWindow,
  machines, knownAgents, home, openOverlay, closeOverlay, setWindowTitle, setBadge, setAgentOrder, settings, notify, appHome, readTextFile,
} from "herdr";
import { openCommand } from "./src/links.js";
import { shownThread } from "./src/pick.js";
import { dropdownAt, menuHeight, fitSize } from "./src/dropdown.js";
import { dragRoomEdge, dragRowEdge, sharesOf, cleanShares, forgetRow, pruneShares } from "./src/roomsize.js";
import { pressEdge, moveEdge, releaseEdge, swallowsEdgeClick } from "./src/edgedrag.js";
import { defaultMachine, newSpaceArgs } from "./src/spaces-machine.js";
import { ART_FOLDER_DOC, cleanFilters, filtersKey, keptFilters } from "./src/artifactui.js";
import { START_DOC, cleanStartPaths, storedStartPaths, withStartPath, parseStartPath, withStartFolder, pruneStartPaths, newSpaceId, missingNote, tildePath, spaceMachine } from "./src/startpath.js";
import { workingMembers, workingShown, sizedChunk, capWindow, DRAW_BUDGET, DRAW_MAX, MESSAGE_WINDOW } from "./src/working.js";
import { CHARS_SHOWN } from "./src/text.js";
import { panelFolder, readVerdict, RECHECK_MS, FULL_DISK_URL } from "./src/access.js";
import { INDEX_DOC, threadDoc, readIndex, readStamps, readThread, sortThreads, threadState, renameThread, learnNames, cleanNames, viewThread, storeThread, viewPage, relayTargets, deliveryText, messageCount } from "./src/threads.js";
import { pageDoc, readPage, joinOlder, pageBefore } from "./src/threadstore.js";
import { summarize, planFetch, batches, fitShared, failReason, shownFull, needsLoad } from "./src/threadsum.js";
import { ARCHIVE_STORE, SPACE_ROWS, archivedIds, loadArchive, persistArchive, planArchive, planRestore, planSweep, spaceMenuRows } from "./src/archive.js";
import { officeStatus, C, applyTheme, cleanTheme, registerThemes, hasTheme, themeIds, defaultThemeId, hostIsLight } from "./src/theme.js";
import { assignCasts, castByIndex, castIndex, helperCast, pickCast } from "./src/identity.js";
import { assignSeats, moveSeat, swallowsClick } from "./src/seats.js";
import { assignRooms } from "./src/rooms.js";
import { resolveSettings, sendAllowed, SEND_DOC, ENFORCE_DOC } from "./src/settings.js";
import { briefText, briefAction } from "./src/brief.js";
import { MCP_DOC, mcpOn } from "./src/mcp.js";
import { UPDATE_DOC, UPDATE_SWITCH_DOC, UPDATE_RUN_DOC, RELEASES_URL, CURL_TIMEOUT_S, checkOn, checkDue, curlArgs, parseCurl, nextDoc, noticeOf, seenDoc, updatePlan, updateCommands, gatherFacts, modVersion, setRunningVersion, runningVersion } from "./src/update.js";
import { hirePlan, agentFor, launchable } from "./src/hire.js";
import { LANDED_DOC, LANDED_MS, hireTarget, rehireTarget, afterLanding } from "./src/hireinto.js";
import { CLOSED_STORE, CLOSED_DOC, REHIRE_DOC, ENDED_LABEL, GONE_WAIT_MS, LOCK_WAIT_MS, LOCK_GIVE_UP_MS, deskRecord, helperRecord, closeWhy, keepClosed, closedEntry, cleanStore, pruneStore, withSince, addEntry, attachHelper, findEntry, forgetEntry, updateEntry, closedCounts, liveSessions, rowState, resumeArgv, resumableHelpers, officeLabels, sessionOf, kiroStartTrouble, rejoinNote, programArgv, quitEntry, resumeLine, SESSION_LABEL } from "./src/rehire.js";
import { SETTINGS_DOC, settingsValue, machineSettings } from "./src/settingsdoc.js";
import { KIRO_DOC, KIRO_LIST_LINE, KIRO_REMOVE_LINE, kiroAddLine, kiroAddLineSay, kiroDoc, kiroShellArgs, parseKiroList, kiroStale, kiroSettingsNote } from "./src/kiromcp.js";
import { sayPath, threadsWarning, fixKey, fixText, BRIEFED_LABEL, MCP_LABEL, reportThreadOf, WIDE_TEAM, wideNote } from "./src/steering.js";
import { descendants, freeHelpers } from "./src/subtree.js";
import { buildPeople, groupsOf, cwdKey, withShells, helpersByParent, newHirePane, personName } from "./src/people.js";
import { dirtArgs, countDirt } from "./src/dirt.js";
import { exitCommit, exitPlan } from "./src/exit.js";
import { clampThreads, clampGraph, clampArtifacts, sizedFrom } from "./src/winsize.js";
import { addLabels, parseLabels, removeLabel, labelArg, toggleLabelTerm, LABEL_RULE, LABEL_MAX } from "./src/labels.js";
import { parseGauge } from "./src/head.js";
import { readAsk } from "./src/ask.js";
import { LABEL, HIRE, TALK, LIMIT_DOC, START_MAX_DOC, HIRE_DEFAULT_DOC, TALK_DEFAULT_DOC, setLimitSource, maxLimit, cleanLimit, cleanStart, startMax, hireDefault, talkDefault, cleanHireDefault, cleanTalkDefault, clampMax, readPerms, violations, noticeText, cardRecord, recordFor, recordLimits, clampPerms, effectiveAll, treeBudget, treeState, labelPlan, treeNotices, wideNotices, seedGrants, pruneGrants } from "./src/permissions.js";
import { PS_ARGS, parseProcessTable, paneProcesses } from "./src/ps.js";
import { runningCommand } from "./src/process.js";
import { notices } from "./src/notices.js";
import { REMOTES_DOC, NODE_PROBE, RETRY_MS, PROBE_MS, VERIFY_MS, parseProbe, pickNode, probeDue, remoteRoot, remoteHome, stableSay, copyUsable } from "./src/remote.js";
import { Clocks, dayKey } from "./src/punch.js";
import { matches } from "./src/filter.js";
import { answerText, deliver, deliverKeys, stillSameMenu } from "./src/send.js";
import { drawTour, spacesMenuWidth, drawNewSpace, drawFloor, drawHeader, drawRail, drawPane, drawHire, drawStandup, drawSpaces, drawTeam, drawThemes, drawAccess, drawThreads, drawThreadsDocked, threadsDock, mentionCandidates, drawHelperView, openHelperView, helperShape, cardOverlay, withFloorKeys } from "./src/draw.js";
// On its own line: scripts/sim-tree.sh used to patch the import line above.
import { demoCatalog, drawSpaceSettings, drawHireLimit, drawSettings, drawUpdate, drawSchedules, drawKiroTools, SAVED_NOT_SENT, settingsHeight } from "./src/draw.js";
import { SCHEDULES_DOC, cleanSchedules, foreignVersion, closedSince, stepSchedules, markFailed, withSchedule, withoutSchedule, toggled, pausedAll, runNow, specFromForm, formFromSpec, cleanPrompt, newScheduleId } from "./src/schedule.js";
import { deleteArtifact, deleteChoices } from "./src/artifactdelete.js";
import { drawArtifacts, artState } from "./src/artifactview.js";
import { LOUNGE_FILE, readLounge } from "./src/lounge.js";
import { setScripts } from "./src/chatter.js";
import { INDEX_DOC as ART_INDEX, SEEN_DOC as ART_SEEN, artifactDoc, readIndex as readArtIndex, readArtifact, versionOf as artVersion, latest as artLatest } from "./src/artifacts.js";
import { fetchVersion, failure as fetchFailure } from "./src/artifactfetch.js";
import { askedOpen, closeAction, storedPath, copyFileCommand, copyTextCommand, openFileCommand, revealCommand, downloadName, badgeCount, isPage, pageFile } from "./src/artifactui.js";
import { PAGE_READ, pagePart, htmlSegments } from "./src/pagehtml.js";
import { initGraph, initGraphState, drawGraph, openGraphWindow } from "./src/graph.js";
import { VIEW_DOC, viewNow } from "./src/view.js";
import { TOUR_STORE, TOUR_ACT_DOC, TOUR_DIALOG, tourPlan, tourDone, quietHome } from "./src/tour.js";
import { SPACE_VIEW_DOC, ALL as ALL_SPACES, ONE as ONE_SPACE, shownSpace, inView } from "./src/spaceview.js";
import { findNode, floorCollapsed, rememberSplit, collapseArgs, expandPlan, movePlan, railPosition, TOP_ID } from "./src/collapse.js";

const PUNCH_STORE = "office.punch.v1";
const SINCE_STORE = "office.since.v1";
const CAST_STORE = "office.cast.v1";
const SEAT_STORE = "office.seats.v1";
const CATALOG_STORE = "office.catalog.v1";
const LOUNGE_STORE = "office.lounge.v1";
const ROOMS_STORE = "office.rooms.v1";
// Heights of stacked rows of rooms, as fractions of the floor, by the row's space ids.
const ROWS_STORE = "office.roomRows.v1";
const THREADS_SIZE_STORE = "office.threadsSize.v1";
// The Team menu's height before the zoom: two rows of a name and a hint.
// + Hire, Standup and Re-hire (always shown, so it can be found).
const TEAM_ROWS = 3;
// Where Settings opens, under the header's gear, in points from the window's
// top: what its height leaves room for (openSettings).
const SETTINGS_TOP = 56;
// The demo rail's Team button (left edge, how far its top is above the
// window's bottom, height), measured in a 1280-point window at the tour
// recorder's 80% zoom and divided by it: where the demo script opens the Team
// menu (demoTeamMenu), as a press on the button would. The rail is flex, so
// at other window sizes or zooms the menu may sit a little off the button.
const DEMO_TEAM_AT = { x: 11, up: 34, h: 22 };
// Hire's size, fitted to the window: wide enough for the Closed tab's rows,
// as tall as its list on the Closed tab, and on New as tall as its tiles
// need (hireNewHeight). Herdr can't resize an open dialog, so a tab switch
// opens it again (setHireTab).
const HIRE_W = 640;
const HIRE_H = 604;
// The New tab, as tall as its content: the header, the Name and Labels rows
// (30 high, 10 apart; an error in the labels shows inside their box), the
// tiles in rows of about four, and, with agents that are not installed, the
// "N more agents" line. A warning or the opened list scrolls.
export const hireNewHeight = (tiles, fold = false) => 194 + 54 * Math.max(1, Math.ceil(Math.max(1, tiles) / 4)) + (fold ? 30 : 0);

// The app's zoom (settings().zoom), 1 when unknown.
function appZoom() {
  try {
    const z = Number(settings()?.zoom);
    return Number.isFinite(z) && z > 0.3 && z < 4 ? z : 1;
  } catch {
    return 1;
  }
}
const GRAPH_SIZE_STORE = "office.graphSize.v1";
const ARTIFACTS_SIZE_STORE = "office.artifactsSize.v1";
const GRANT_STORE = "office.grants.v1";
// Ending extra helpers (enforce "end") starts only after the person's first
// change under the tree rules: an upgrade from before inheritance must not end
// anything by itself, whatever the old records and labels were. Until then the
// extras are flagged, and the card says so.
const ARMED_STORE = "office.armed.v1";
// The program the update check runs (update.js curlArgs).
const UPDATE_CURL = "curl";
// The open split, so Collapse can put it back. The collapsed height itself
// is a layout click (Herdr keeps those), not this file. The rail copy writes
// it: local storage is per mod props, and the button lives on the rail.
const FLOOR_STORE = "office.floor.v1";

// The installed-agent list is slow to build (knownAgents() probes every program),
// so it is looked up once by the floor in the background, kept in shared state
// and local storage, and the Hire dialog shows that copy at once.
function cachedCatalog() {
  const live = shared("office.catalog");
  if (Array.isArray(live)) return live;
  const saved = readJson(CATALOG_STORE);
  return Array.isArray(saved) ? saved : null;
}

// What the person set on each agent's card (see cardRecord in
// permissions.js): shared between the office's views, kept in local storage.
// Null until the floor has seeded it once from the labels.
function cardGrants() {
  const live = shared("office.grants");
  if (live && typeof live === "object") return live;
  const saved = readJson(GRANT_STORE);
  return saved && typeof saved === "object" ? saved : null;
}

function saveGrants(grants) {
  setShared("office.grants", grants);
  writeJson(GRANT_STORE, grants);
}

function treeArmed() {
  return shared("office.treeArmed") === true || readJson(ARMED_STORE) === true;
}

function armTree() {
  if (treeArmed()) return;
  setShared("office.treeArmed", true);
  writeJson(ARMED_STORE, true);
}

// A lower helper limit (Settings) is a narrowing the person did not make on
// any card: as on the upgrade to tree rules, extras it makes are flagged and
// not ended until the person's next change on a card (armTree).
function disarmTree() {
  setShared("office.treeArmed", false);
  writeJson(ARMED_STORE, false);
}

// Every copy of the mod reads the helper limit from its shared document
// (permissions.js maxLimit).
setLimitSource((doc) => sharedOnce(doc));

// Core documents through one `hc connect`: doc.get for each name, as a Map of
// name -> { value, version }. A name whose answer is an error or missing is
// left out, so the caller can tell.
// `on`: another machine's core (a thread kept there, threads.js), else this computer's.
async function threadsAsk(names, on = null) {
  const lines = names.map((name, i) => JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: "doc.get", params: on ? { name, on } : { name } }));
  const r = await exec("sh", ["-c", 'printf "%s\\n" "$@" | hc connect', "office-threads", ...lines], { timeout: 8000 });
  const out = new Map();
  for (const line of String(r.stdout || "").split("\n")) {
    try {
      const msg = JSON.parse(line);
      if (msg && msg.result && Number.isInteger(msg.id)) out.set(names[msg.id - 1], { value: msg.result.value, version: msg.result.version });
    } catch {
      /* not a reply line */
    }
  }
  return out;
}

// doc.set if the version still matches: the new version, or an error with the
// core's kind (conflict, or invalid_params for a value over 1 MiB).
async function threadsPut(name, value, version, on = null) {
  const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "doc.set", params: on ? { name, value, version, on } : { name, value, version } });
  const r = await exec("sh", ["-c", 'printf "%s\\n" "$@" | hc connect', "office-threads", line], { timeout: 8000 });
  for (const row of String(r.stdout || "").split("\n")) {
    let msg = null;
    try {
      msg = JSON.parse(row);
    } catch {
      continue;
    }
    if (!msg || msg.id !== 1) continue;
    if (msg.error) {
      const e = new Error(msg.error.message || "refused");
      e.kind = msg.error.data?.kind || msg.error.message;
      throw e;
    }
    return msg.result?.version;
  }
  throw new Error("no answer");
}

// Where the person's pending message starts counting from: the thread's
// messages, or the summary's count while they are still being read.
// Counted as message numbers (threads.js messageCount): older messages read
// from archive pages in front do not move it.
const baseOf = (thread) => (thread.loading ? thread.count || 0 : messageCount(thread));
// The number of the first message a view's copy holds.
const firstOf = (thread) => (Number.isInteger(thread.first) ? thread.first : Number.isInteger(thread.base) ? thread.base : 0);

function readJson(key) {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* the day book is a convenience, not a record */
  }
}

export default class Office extends View {
  init(initial, cx) {
    const given = initial || props() || {};
    this.role = given.role || "floor";
    this.docked = given.docked === true;
    // The Threads view: which conversation to open on (screenshots, links).
    this.threadId = typeof given.thread === "string" ? given.thread : null;
    this.pinnedThread = !!this.threadId;
    this.paneId = given.pane || null;
    this.spaceId = given.space || null;
    this.hireTab = given.tab === "closed" ? "closed" : "new";
    // Where Hire's New tab puts the agent (hireinto.js): the space it was opened from, else Herdr's selected one.
    if (this.role === "hire") this.spaceId = hireTarget({ from: given.space || null, spaces: spaces(), hidden: archivedIds(shared("office.archive")) });
    this.width = 1200;
    this.height = 460;
    this.selected = null;
    this.loungeW = null;
    // Room widths the person dragged: space id -> fraction of its row.
    this.roomShares = {};
    this.rowShares = {};
    this.loungeSeats = new Map();
    // Desk drag: a press on a desk, then a drag once it has moved 6px.
    this.deskPress = null;
    this.deskDrag = null;
    this.dragClick = null;
    this.scene = null;
    // The card's own keyboard target: Y / N / S / A answer, Esc closes.
    this.cardFocus = this.role === "floor" && cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
    // The floor's own, tracked while a card is open: a press on the floor (or
    // the graph in its place) gives it the keyboard, so Esc there closes the
    // card. Esc in a terminal stays the agent's.
    this.floorFocus = this.role === "floor" && cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
    // An edge drag (edgedrag.js), and whether the current press began on an edge.
    this.drag = null;
    this.edgePressed = false;
    this.edgeReleasedAt = null;
    this.replyFor = null;
    this.replyText = "";
    this.note = null;
    this.hovered = false;
    this.notice = 0;
    this.catalog = null;
    this.catalogError = null;
    this.casts = {};
    this.seats = {};
    this.since = {};
    this.dirt = new Map();
    this.heads = new Map();
    this.commands = new Map();
    this.sniffing = false;
    this.clocks = null;
    this.ticks = 0;
    this.refreshing = false;
    this.title = "";
    this.reading = false;
    this.trust = null;
    this.exiting = null;
    // The plan the Exit confirm is showing. The second press may not do more
    // than this (exit.js); cleared with `exiting`.
    this.exitShown = null;
    this.model = null;

    if (this.role === "floor" || this.role === "standup") {
      const placeholder = this.role === "standup" ? "a job for everyone idle" : "answer in words";
      this.replyInput = InputState.new({ placeholder });
      this.replyInput.on("change", (_e, cx2) => {
        this.replyText = this.replyInput.value();
        cx2.notify();
      });
    }
    if (this.role === "threads") {
      const saved = shared("office.threadsSize");
      this.winSize = clampThreads(saved?.w, saved?.h);
      this.sizing = null;
      this.messagesScroll = ScrollHandle.new();
      this.scrolledFor = null;
      this.scrolledCount = 0;
      // Several lines, growing to five. Plain Enter sends, Shift+Enter adds a line.
      // Renaming the shown thread in place: Enter or leaving the field saves,
      // Esc cancels.
      this.renaming = null;
      this.renamedLocal = null;
      this.titleInput = InputState.new({ placeholder: "thread title" });
      this.titleFocus = cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
      this.titleInput.on("submit", (_e, cx2) => this.finishRename(true, cx2));
      this.titleInput.on("blur", (_e, cx2) => this.finishRename(true, cx2));
      // A short placeholder: a text area cannot cut its placeholder with an
      // ellipsis, and in a narrow column (the dock, the console frame's side
      // bars) a long one was clipped mid-word against the Send button.
      this.threadInput = TextareaState.new({ placeholder: "Reply…", rows: 1 });
      this.threadInput.set_auto_grow(1, 5);
      // The new-thread form: topic, who it is with (@names), a first message.
      this.newForm = null;
      this.newTopic = InputState.new({ placeholder: "what is it about?" });
      this.newWith = InputState.new({ placeholder: "with: type @ to pick" });
      this.newFirst = TextareaState.new({ placeholder: "first message (optional)", rows: 3 });
      this.newFirst.set_auto_grow(3, 6);
      this.withFocus = cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
      this.newWith.on("change", (_e, cx2) => this.updateMention(cx2, this.newWith));
      this.newWith.on("blur", (_e, cx2) => this.mentionBlur(this.newWith, cx2));
      this.newWith.on("submit", (_e, cx2) => {
        if (this.mention && this.mention.items.length) this.acceptMention(this.mention.sel, cx2);
      });
      this.pending = [];
      this.chase = null;
      // While a sent message is being chased, press scroll_to_item again until the
      // last row is really in view: a request is consumed once, after layout, and
      // is lost if the row was not laid out yet.
      // The "jump to newest" button: shown while the list is not at its end,
      // with a count of messages that came in meanwhile (per thread).
      this.jumpShow = false;
      this.jumpLit = false;
      this.unseen = {};
      // When this view first saw a terminal turn to working (for helpers, which
      // carry no status time of their own).
      this.workSeen = {};
      this.workKey = "";
      // The shown thread's messages, read by this view (threadsum.js): the
      // shared list has summaries only.
      this.full = null;
      this.fullBusy = false;
      this.fullAgain = false;
      this.fullError = null;
      cx.timer.every(150, (cx2) => {
        this.loadShown(cx2);
        this.chaseNewest(cx2);
        this.watchEnd(cx2);
        this.watchWorking(cx2);
      });
      this.replyPrev = "";
      this.shiftDown = false;
      this.modsLive = false;
      this.mention = null;
      this.mentionOff = -1;
      this.mentionFocus = cx && typeof cx.focus_handle === "function" ? cx.focus_handle() : null;
      this.threadInput.on("change", (_e, cx2) => this.replyChanged(cx2));
      // Tab moves the keyboard to the next field before any key handler sees it.
      // With the @ list open, losing focus is read as Tab: insert the entry and
      // take the focus back (a press on the list itself is not a Tab).
      this.threadInput.on("blur", (_e, cx2) => this.mentionBlur(this.threadInput, cx2));
      // Enter picks from the @ list when it is open, else sends.
      this.threadInput.on("submit", (e, cx2) => {
        if (e && e.shift) return;
        this.replyEnter(cx2);
      });
    }
    if (this.role === "floor") {
      // The card's "+ label" box: Enter adds (commas for several), Esc cancels.
      this.labelInput = InputState.new({ placeholder: "label, or a few: auth, ui" });
      this.labelInput.on("submit", (_e, cx2) => this.submitLabel(cx2));
      this.labelInput.on("change", (_e, cx2) => { this.labelError = null; cx2.notify(); });
      this.labelFor = null;
      this.labelPending = new Map();
      this.tabSync = new Map();
      // The card's helper count, typed: click the number, Enter or leaving the box sets it.
      this.maxInput = InputState.new({ placeholder: "" });
      this.maxInput.on("submit", (_e, cx2) => this.submitMax(cx2));
      this.maxInput.on("blur", (_e, cx2) => this.submitMax(cx2));
      this.maxFor = null;
    }
    if (this.role === "hirelimit") this.startHireLimit(cx);
    if (this.role === "update") this.startUpdate(cx);
    // The installed version (mod.json), for the update notice. Read by every
    // copy: Settings and the header compare it with the latest release.
    if (!runningVersion() && !checking()) {
      cx.spawn(async (cx2) => {
        try { setRunningVersion(modVersion(await readTextFile(`${appHome()}/mods/office/mod.json`))); } catch { /* no notice */ }
        cx2.notify();
      });
    }
    if (this.role === "kirotools") this.startKiroTools(cx);
    if (this.role === "settings" || this.role === "hire") this.kiroCheck(cx);
    // A Hire for a space on another machine asks kiro-cli there too.
    if (this.role === "hire") {
      const sp = spaces().find((x) => x.id === this.spaceId) || spaces().find((x) => x.active);
      const m = spaceMachine(sp?.id) || sp?.machine || null;
      if (m && this.remoteInstall(m)) this.kiroCheck(cx, false, m);
    }
    if (this.role === "newspace") this.startNewSpaceForm(cx);
    if (this.role === "spacesettings") this.startSpaceSettings(cx);
    if (this.role === "schedules") this.startSchedules(cx);
    if (this.role === "hire") {
      this.agentNameInput = InputState.new({ placeholder: "Name" });
      this.hireLabelsInput = InputState.new({ placeholder: "Labels: auth, ui" });
      this.hireLabelsInput.on("change", (_e, cx2) => cx2.notify());
      // Clicking into another field first means the late refocus below must
      // not pull the keyboard away from it.
      this.hireLabelsInput.on("focus", () => { this.hireMoved = true; });
    }
    if (this.role === "rail") {
      this.filterInput = InputState.new({ placeholder: "filter names, tabs, status…" });
      this.filterInput.on("change", () => {
        const query = this.filterInput.value() || "";
        this.filterSeen = query;
        setShared("office.filter", query);
      });
    }
    if (this.role === "helper") {
      this.helperAddress = typeof given.terminal === "string" ? given.terminal : null;
      this.helperNarrow = given.narrow === true;
      this.helperBranch = null;
      this.ending = null;
      if (checking()) return;
      cx.timer.every(1000, (cx2) => this.helperTick(cx2));
      this.helperTick(cx);
      // The window does not take the keyboard by itself, and pane.focus
      // cannot reach a terminal in a window ("no such pane"): a click in the
      // terminal gives it the keys.
      return;
    }
    // The Agent Graph window (graph.js).
    if (this.role === "graph") return initGraph(this, cx);
    if (this.role === "artifacts") {
      this.popped = given.popped === true;
      this.overlayId = props().overlay || null;
      // The open window is remembered by its overlay id, so a window the person closes (Esc, the close button)
      // clears the mark and the rail key opens the tab again; a resize reopens the window under a new id.
      if (this.popped && this.overlayId) setShared("office.artifactsWindow", this.overlayId);
      // The filters as this window left them (the panel and the pop-out keep their own).
      this.art = { ...artState(), ...cleanFilters(shared(filtersKey(this.popped))) };
      // The window's size (resize handles, startSizing) and the person's last pick.
      const savedArt = shared("office.artifactsSize");
      this.winSize = clampArtifacts(savedArt?.w, savedArt?.h);
      this.sizing = null;
      // A chip or the rail asks for one artifact to be shown (office.artifactsOpen).
      cx.timer.every(250, (cx2) => {
        // Every change replaces this.art, so a new object means redraw.
        if (this.art !== this.artDrawn) {
          this.artDrawn = this.art;
          cx2.notify();
        }
        const want = shared("office.artifactsOpen");
        if (want && want.stamp !== this.artAsked) {
          this.artAsked = want.stamp;
          // Only when this view is not already showing it, and without asking again (artifactui.js askedOpen).
          if (askedOpen(want, this.art.open)) this.openArtifact(want.id, want.v || null, want.machine || null, cx2, true);
        }
      });
      cx.timer.every(3000, (cx2) => cx2.notify());
      return;
    }
    if (checking()) return;

    // One listener. office.floor is delivered to every shown copy that asks,
    // so only the rail (the strip that stays when the floor is collapsed) asks.
    if (this.role === "rail") {
      // Can Herdr read the folder its Files and Changes panels show (access.js)?
      this.probeFolder(cx);
      cx.timer.every(3000, (cx2) => this.probeFolder(cx2));
      cx.timer.every(200, (cx2) => {
        this.demoTeamMenu();
        this.syncFilterInput(cx2);
        if (this.filterDrawn !== this.filterOpen) {
          this.filterDrawn = this.filterOpen;
          cx2.notify();
        }
        // A Threads view that just sent or changed something asks for a read now.
        const poke = shared("office.threadsPoke");
        if (poke && poke !== this.threadsPoked) {
          this.threadsPoked = poke;
          this.pollThreads(cx2);
        }
      });
      // Conversations between agents (threads.js), for the Threads view.
      // The dialog cannot reach this copy's storage, so it hands its size over
      // as shared state and the rail keeps it.
      const savedSize = readJson(THREADS_SIZE_STORE);
      if (savedSize) setShared("office.threadsSize", clampThreads(savedSize.w, savedSize.h));
      // The Agent Graph window's size, kept the same way.
      const graphSize = readJson(GRAPH_SIZE_STORE);
      if (graphSize) setShared("office.graphSize", clampGraph(graphSize.w, graphSize.h));
      // The Artifacts window's size, kept the same way.
      const artSize = readJson(ARTIFACTS_SIZE_STORE);
      if (artSize) setShared("office.artifactsSize", clampArtifacts(artSize.w, artSize.h));
      this.pollThreads(cx);
      this.startArtifactsRail(cx);
      cx.timer.every(4000, (cx2) => {
        const size = shared("office.threadsSize");
        if (size && JSON.stringify(size) !== this.threadsSizeSaved) {
          this.threadsSizeSaved = JSON.stringify(size);
          writeJson(THREADS_SIZE_STORE, size);
        }
        const asize = shared("office.artifactsSize");
        if (asize && JSON.stringify(asize) !== this.artSizeSaved) {
          this.artSizeSaved = JSON.stringify(asize);
          writeJson(ARTIFACTS_SIZE_STORE, asize);
        }
        const gsize = shared("office.graphSize");
        if (gsize && JSON.stringify(gsize) !== this.graphSizeSaved) {
          this.graphSizeSaved = JSON.stringify(gsize);
          writeJson(GRAPH_SIZE_STORE, gsize);
        }
        this.pollThreads(cx2);
      });
      cx.spawn(async (cx2) => {
        for (;;) {
          let command = "";
          try {
            command = await nextCommand();
          } catch {
            return;
          }
          if (command === "floor") this.toggleFloor();
          else if (command === "theme-next") this.nextThemeId();
          else if (command === "view-graph" || command === "view-office") setShared(VIEW_DOC, command.slice(5));
          else if (command === "tour") this.openTour();
          else if (parseStepCommand(command) !== undefined) {
            // The demo floor's script (demo-steps.js); nothing happens on a real floor.
            if (demoOn()) setShared("office.demo.step", parseStepCommand(command));
          }
          else if (command.startsWith("theme-") && hasTheme(command.slice(6))) setShared("office.theme", command.slice(6));
          cx2.notify();
        }
      });
      return;
    }

    if (this.role === "hire") {
      // The agent's name is the first thing to type.
      this.hireMoved = false;
      this.agentNameInput.focus();
      cx.timer.after(600, () => { if (!this.hireMoved) this.agentNameInput.focus(); });
      // Shown at once from the copy, then looked up again for next time, so an
      // agent installed since (see the install box) shows up when Hire next
      // opens. The list on screen is never swapped under the pointer: only
      // with no copy at all does the lookup fill it.
      this.catalog = cachedCatalog();
      this.hireMore = false;
      this.hireMissing = false;
      this.hireHelp = null;
      this.installNote = null;
      cx.spawn(async (cx2) => {
        try {
          const list = await knownAgents();
          if (Array.isArray(list)) {
            setShared("office.catalog", list);
            writeJson(CATALOG_STORE, list);
            if (!this.catalog) this.catalog = list;
          } else if (!this.catalog) {
            this.catalogError = "Could not list agents.";
          }
        } catch {
          if (!this.catalog) this.catalogError = "Could not list agents.";
        }
        cx2.notify();
      });
      return;
    }
    if (this.role !== "floor") return;

    // localStorage is per mod props, so only this floor copy reads and writes
    // the archive. The picker updates shared state; the next tick stores it.
    let savedText = null;
    try {
      if (typeof localStorage !== "undefined") savedText = localStorage.getItem(ARCHIVE_STORE);
    } catch {
      savedText = null;
    }
    const restored = loadArchive(savedText, shared("office.archive"));
    if (restored.replace) setShared("office.archive", restored.list);
    this.savedArchive = restored.snapshot;
    // The closed agents Team ▾ › Re-hire lists (rehire.js), kept from last time.
    this.publishClosed();

    const lounge = readJson(LOUNGE_STORE);
    if (lounge && Number.isFinite(lounge.w)) this.loungeW = lounge.w;
    this.roomShares = cleanShares(readJson(ROOMS_STORE));
    this.rowShares = cleanShares(readJson(ROWS_STORE));
    const castSaved = readJson(CAST_STORE);
    const seatSaved = readJson(SEAT_STORE);
    if (castSaved && typeof castSaved === "object") this.casts = castSaved;
    if (seatSaved && typeof seatSaved === "object") this.seats = seatSaved;
    const sinceSaved = readJson(SINCE_STORE);
    if (sinceSaved && sinceSaved.day === dayKey() && sinceSaved.entries) this.since = sinceSaved.entries;
    this.clocks = new Clocks();
    const punch = readJson(PUNCH_STORE);
    if (punch && punch.day === dayKey() && punch.snapshot) this.clocks.restore(punch.snapshot);
    // A desk to open the card on at start (screenshots).
    if (typeof given.selected === "string") this.selected = given.selected;
    // Demo floor: made-up people, nothing read or sent (see source.js).
    setShared("office.demo", given.demo === true);
    // Send and enforce are the person's, kept in shared documents (settings.js);
    // an update seeds them once from what the last version left, else the floor props.
    const now = resolveSettings({ send: shared(SEND_DOC), enforce: shared(ENFORCE_DOC), allowSend: shared("office.allowSend") }, given);
    if (now.seed.send !== undefined) setShared(SEND_DOC, now.seed.send);
    if (now.seed.enforce !== undefined) setShared(ENFORCE_DOC, now.seed.enforce);
    setShared("office.allowSend", sendAllowed(now.send, given.demo === true));
    if (given.demo === true) {
      for (const [address, read] of Object.entries(DEMO_READS.heads)) this.heads.set(address, { gauge: read.gauge, askFp: read.ask ? read.ask.fp : null, ask: read.ask || null });
      for (const [address, label] of Object.entries(DEMO_READS.commands)) this.commands.set(address, label);
      for (const [cwd, counts] of Object.entries(DEMO_READS.dirt)) this.dirt.set(cwdKey(null, cwd), counts);
    }
    cx.timer.every(2000, (cx2) => this.tick(cx2));
    // The lounge's conversations: a plain JSON file, read once here (saving it reloads the mod).
    this.loadLounge(cx);
    // The floor block's second view (graph.js): its folds and Fit, and the
    // seconds on its nodes, which move once a second while it shows.
    initGraphState(this, cx);
    cx.timer.every(1000, (cx2) => { if (viewNow() === "graph") cx2.notify(); });
    // Themes: the shipped folders and the person's own, now and every few seconds.
    this.findThemes(cx);
    cx.timer.every(5000, (cx2) => this.findThemes(cx2));
    // Warm the Hire list now, and again every ten minutes for new installs.
    const warm = (c) => c.spawn(async () => {
      try {
        const list = await knownAgents();
        if (Array.isArray(list)) {
          setShared("office.catalog", list);
          writeJson(CATALOG_STORE, list);
        }
      } catch {
        /* the dialog looks it up itself if there is no copy */
      }
    });
    if (!Array.isArray(shared("office.catalog"))) {
      const saved = readJson(CATALOG_STORE);
      if (Array.isArray(saved)) setShared("office.catalog", saved);
    }
    warm(cx);
    cx.timer.every(600000, (cx2) => warm(cx2));
    // Updates: is a newer release out? A cheap look every minute; it asks
    // GitHub only when the last answer is a day old (update.js checkDue).
    this.updateTick(cx);
    cx.timer.every(60000, (cx2) => this.updateTick(cx2));
    // An Update whose reload restarted the office: show how it went.
    this.resumeUpdate();
    cx.spawn(async (cx2) => {
      await this.refreshSlow();
      this.publish();
      cx2.notify();
    });
  }

  async close() {
    if (this.role === "floor") this.persist();
    if (this.role === "artifacts" && this.popped && this.overlayId && shared("office.artifactsWindow") === this.overlayId) setShared("office.artifactsWindow", false);
  }

  // on_size_change reports window points; the office draws in the app's
  // zoomed points, so at zoom 1.2 the floor would look 20% bigger than it
  // is (and people placed from its height would float off the lounge).
  resized(size, cx) {
    let zoom = 1;
    try {
      const z = Number(settings()?.zoom);
      if (Number.isFinite(z) && z > 0.3 && z < 4) zoom = z;
    } catch {
      /* no settings: assume 1 */
    }
    const width = Math.round((size?.width || 0) / zoom);
    const height = Math.round((size?.height || 0) / zoom);
    if (!width || !height || (width === this.width && height === this.height)) return;
    this.width = width;
    this.zoom = zoom;
    this.height = height;
    cx.notify();
  }

  // The rail's own width, for how much of it fits (drawRail, railLevel).
  railResized(size, cx) {
    let zoom = 1;
    try {
      const z = Number(settings()?.zoom);
      if (Number.isFinite(z) && z > 0.3 && z < 4) zoom = z;
    } catch {
      /* no settings: assume 1 */
    }
    const width = Math.round((size?.width || 0) / zoom);
    if (!width || width === this.railW) return;
    this.railW = width;
    cx.notify();
  }

  toggleRailFilter() {
    this.filterOpen = !this.filterOpen;
  }

  // Everyone with a desk: agents and plain terminals, once per turn (asked
  // for many times a tick).
  everyone() {
    const tok = turnToken();
    if (this.everyoneMemo && this.everyoneMemo.tok === tok) return this.everyoneMemo.list;
    const list = withShells(agents(), panes(), spaces());
    this.everyoneMemo = { tok, list };
    return list;
  }

  // Casts, seats and status times for everyone, brought up to date once per
  // turn (peopleNow and the tick both ask).
  ensure() {
    const tok = turnToken();
    if (this.ensuredFor === tok) return;
    this.ensuredFor = tok;
    const list = this.everyone();
    const addresses = list.map((a) => a.address).filter(Boolean);
    this.casts = assignCasts(addresses, this.casts || {});
    const bySpace = new Map();
    for (const agent of list) {
      if (!agent?.address) continue;
      if (!bySpace.has(agent.space)) bySpace.set(agent.space, []);
      bySpace.get(agent.space).push(agent.address);
    }
    this.seats = assignSeats(bySpace, this.seats || {}).saved;
    const now = Date.now();
    const since = { ...(this.since || {}) };
    for (const agent of list) {
      if (!agent?.address) continue;
      const status = officeStatus(agent.status);
      const prev = since[agent.address];
      if (!prev || prev.status !== status) since[agent.address] = { status, at: now, assumed: !prev };
    }
    this.since = since;
  }

  // Everyone on the floor, worked out once per turn: the tick asks several
  // times (publish, the clocks, the working list, the blocked reader).
  peopleNow() {
    this.ensure();
    const tok = turnToken();
    if (this.peopleMemo && this.peopleMemo.tok === tok) return this.peopleMemo.list;
    const list = this.buildPeopleNow();
    this.peopleMemo = { tok, list };
    return list;
  }

  buildPeopleNow() {
    return buildPeople({
      agents: this.everyone(),
      spaces: spaces(),
      panes: panes(),
      casts: this.casts,
      seats: this.seats,
      since: this.since,
      dirt: this.dirt,
      heads: this.heads,
      commands: this.commands,
      now: Date.now(),
      terminals: terminals(),
    });
  }

  floorModel() {
    const hidden = archivedIds(shared("office.archive"));
    const all = this.peopleNow().filter((person) => !hidden.has(person.space));
    const query = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
    // Every space ("All spaces", the default), or the selected space alone
    // once one is picked in the space menu (spaceview.js). Rooms keep the tint they have with all shown.
    const shown = shownSpace(spaces(), shared(SPACE_VIEW_DOC), hidden);
    // Labels being saved count already, so a label just added shows under its #filter.
    const visible = all.filter((person) => inView(shown, person.space) && matches({ ...person, labels: this.labelsOf(person) }, query, ""));
    const roomMap = assignRooms(spaces());
    let groups = groupsOf(visible, spaces(), roomMap);
    if (!groups.length) {
      const active = (shown && spaces().find((s) => s.id === shown)) || spaces().find((s) => s.active) || spaces()[0];
      const tint = active && roomMap.get(active.id) || null;
      groups = [{ id: active?.id || "", name: active?.name || "office", tint, people: [] }];
    }
    const selected = all.find((person) => person.address === this.selected) || null;
    const shift = selected && this.clocks ? this.clocks.desk(selected.address) : null;
    setAgentOrder(visible.map((person) => person.address));
    return {
      all,
      visible,
      groups,
      selected,
      shift,
      allowSend: shared("office.allowSend") === true,
      helpers: this.helperMap(),
      enforce: shared("office.enforce") === "end" ? "end" : "show",
    };
  }

  // The demo script: when the step changes, open or close the card and the
  // docked thread to match. Only the demo floor ever has a step.
  followDemoStep() {
    if (!demoOn()) return;
    const n = shared("office.demo.step");
    const step = typeof n === "number" ? demoStep(n) : null;
    const key = step ? n : null;
    if (key === this.demoStepSeen) return;
    this.demoStepSeen = key;
    // The Hire window a step opens (open "hire"), closed when the step moves on.
    if (this.demoHire && (!step || step.open !== "hire")) { closeOverlay(this.demoHire); this.demoHire = null; }
    if (step && step.open === "hire" && !this.demoHire) this.demoHire = this.openHire(null) || null;
    if (!step) return;
    if (step.reset) {
      // Start from nothing, for the made-up people only: seats are given
      // again (so a desk hired next goes after the others), nobody walks in
      // from an old spot, and no status keeps an old start (NEEDS YOU 17m on
      // a helper that just asked).
      const demo = (k) => DEMO_ADDRESSES.includes(k);
      this.seats = Object.fromEntries(Object.entries(this.seats || {}).filter(([k]) => !demo(k)));
      this.since = Object.fromEntries(Object.entries(this.since || {}).filter(([k]) => !demo(k)));
      this.graphSeen = Object.fromEntries(Object.entries(this.graphSeen || {}).filter(([k]) => !demo(k)));
      if (this.walks) for (const k of [...this.walks.keys()]) if (demo(k)) this.walks.delete(k);
      // And the step's look is set again, even when an earlier step had set
      // the same one and something changed it since (the recorder's teardown).
      this.demoTheme = null;
      // And the Agent Graph view fits the forest again on its next draw
      // (graph.js: no view yet fits), instead of a zoom or pan kept from before.
      this.graphView = null;
    }
    this.selected = step.card;
    setShared("office.threadDockedOn", step.dock);
    if (step.dock) setShared("office.threadChosen", step.dock);
    if (step.theme && step.theme !== this.demoTheme && hasTheme(step.theme)) {
      this.demoTheme = step.theme;
      setShared("office.theme", step.theme);
    }
  }

  tick(cx) {
    this.ensure();
    this.followDemoStep();
    // A double-click on a desk in the Agent Graph opens its card here.
    const card = shared("office.openCard");
    if (card && typeof card.address === "string") {
      setShared("office.openCard", null);
      if (Date.now() - (card.at || 0) < 30000 && this.personOf(card.address)) this.focusAgent(card.address, cx, true);
    }
    if (this.clocks) {
      const people = this.peopleNow();
      this.clocks.observe(people.map((person) => ({
        id: person.id,
        status: person.clockStatus,
        since: person.since,
      })));
    }
    this.ticks += 1;
    this.sweepArchive();
    this.tourTick();
    this.pruneStartFolders();
    this.nameHires();
    this.syncTabNames();
    // Re-hire closed agents (rehire.js): who went, what the Closed tab asked for.
    if (this.ticks % 2 === 0) this.watchClosed(cx);
    this.takeRehires(cx);
    this.takeLanded();
    this.stepRehires(cx);
    if (this.ticks % 2 === 1) this.captureKiro(cx);
    if (this.ticks % 30 === 7) this.checkClosedFolders(cx);
    this.sendBriefs();
    this.mirrorSettings();
    this.remoteOffice();
    if (this.ticks === 1) this.launcherExecutable();
    this.runSchedules(cx);
    if (this.ticks % 15 === 0) this.persist();
    // The heavy parts each run as a task of their own: Herdr's script budget
    // is per task, and on a busy machine with hundreds of terminals the whole
    // tick in one task ran past it (and an interrupted task leaves its view
    // showing "could not be re-rendered").
    cx.timer.after(1, (cx2) => {
      this.publish();
      this.readBlocked(cx2);
      cx2.notify();
    });
    cx.timer.after(2, (cx2) => {
      this.watchHelpers(cx2);
      cx2.notify();
    });
    if (this.ticks % 2 === 0) this.readCommands(cx);
    if (this.ticks % 15 === 0) {
      cx.spawn(async (cx2) => {
        await this.refreshSlow();
        this.publish();
        cx2.notify();
      });
    }
    cx.notify();
  }

  async refreshSlow() {
    if (this.refreshing || demoOn()) return;
    this.refreshing = true;
    try {
      const people = this.peopleNow();
      const seen = new Set();
      for (const person of people) {
        if (!person.cwd || seen.has(cwdKey(person.machine, person.cwd))) continue;
        seen.add(cwdKey(person.machine, person.cwd));
        const key = cwdKey(person.machine, person.cwd);
        try {
          const result = await exec("git", dirtArgs(person.cwd), {
            cwd: person.cwd,
            on: person.machine,
            timeout: 4000,
          });
          this.dirt.set(key, result && (result.stdout || result.code === 0) ? countDirt(result.stdout) : null);
        } catch {
          this.dirt.set(key, null);
        }
      }
      for (const person of people.slice(0, 20)) {
        try {
          const result = await hc(["read", person.address, "--lines", "40"]);
          this.storeRead(person, result && result.stdout);
        } catch {
          this.heads.set(person.address, { gauge: null, askFp: null, ask: null });
        }
      }
    } finally {
      this.refreshing = false;
    }
  }

  // One read of a screen: the context gauge for everyone, and for a blocked
  // agent the question, the last few lines and the keys that would answer it.
  storeRead(person, text) {
    const asked = person.status === "blocked" ? readAsk(text || "") : null;
    // An approval menu can push the status bar out of the lines read; keep the
    // last gauge rather than going back to "not read yet".
    const prev = this.heads.get(person.address);
    this.heads.set(person.address, {
      gauge: parseGauge(text) || (prev ? prev.gauge : null),
      askFp: asked ? asked.fp : null,
      ask: asked,
    });
  }

  // A raised hand is read every tick rather than every 30 seconds, so the
  // bubble and the card show the question as soon as it is asked.
  readBlocked(cx) {
    if (this.reading || checking() || demoOn()) return;
    const blocked = agents().filter((a) => officeStatus(a.status) === "blocked").slice(0, 8);
    for (const list of helpersByParent(terminals(), panes(), 12).values()) {
      for (const h of list) if (officeStatus(h.status) === "blocked" && !h.address.includes("/")) blocked.push({ address: h.address });
    }
    if (!blocked.length) return;
    this.reading = true;
    cx.spawn(async (cx2) => {
      try {
        for (const agent of blocked) {
          try {
            const result = await hc(["read", agent.address, "--lines", "40"]);
            this.storeRead({ address: agent.address, status: "blocked" }, result && result.stdout);
          } catch {
            /* the next tick tries again */
          }
        }
      } finally {
        this.reading = false;
      }
      cx2.notify();
    });
  }

  // What a working desk is running (`npm test`, `git rebase`), so the monitor
  // can say it. One ps for the floor, then each working agent's foreground pid
  // from `hc get`, then herdr-office's tree walk and allowlist. This computer
  // only: pids from another machine's agents mean nothing in this table.
  readCommands(cx) {
    if (this.sniffing || checking() || demoOn()) return;
    const working = this.peopleNow().filter((p) => p.status === "working" && !p.machine).slice(0, 12);
    // Sub-agents too, whatever their status: a helper running a plain command
    // reports none, and its laptop (draw.js) is how you see it is busy. All
    // of them, not just the three shown: what they run decides which three
    // are shown (helperorder.js).
    for (const list of helpersByParent(terminals(), panes(), 12).values()) {
      for (const helper of list) if (!helper.address.includes("/")) working.push({ address: helper.address });
    }
    if (!working.length) {
      if (this.commands.size) this.commands.clear();
      return;
    }
    this.sniffing = true;
    cx.spawn(async (cx2) => {
      try {
        const ps = await exec("/bin/ps", PS_ARGS, { timeout: 2000 });
        const table = parseProcessTable((ps && ps.stdout) || "");
        const keep = new Set();
        for (const person of working) {
          keep.add(person.address);
          try {
            const got = await hc(["get", person.address, "--json"]);
            const fg = JSON.parse((got && got.stdout) || "{}").foreground;
            const reported = fg && Number.isInteger(fg.pid)
              ? [{ pid: fg.pid, name: fg.name, argv0: fg.name, argv: Array.isArray(fg.argv) ? fg.argv : [] }]
              : [];
            const label = runningCommand(paneProcesses({ foreground_processes: reported }, table));
            if (label) this.commands.set(person.address, label);
            else this.commands.delete(person.address);
          } catch {
            /* keeps what it last said rather than blanking mid-build */
          }
        }
        for (const address of [...this.commands.keys()]) if (!keep.has(address)) this.commands.delete(address);
      } catch {
        /* no table this pass */
      } finally {
        this.sniffing = false;
      }
      cx2.notify();
    });
  }

  async freshChoice(address, stale) {
    if (!stale?.menu) return stale;
    const result = await hc(["read", address, "--lines", "40"]);
    return stillSameMenu(stale, readAsk((result && result.stdout) || "").choice);
  }

  publish() {
    const people = this.peopleNow();
    const meta = {};
    for (const person of people) {
      meta[person.address] = {
        files: person.dirt ? person.dirt.files : null,
        conflicts: person.dirt ? person.dirt.conflicts : null,
        used: person.head ? person.head.used : null,
        model: person.model || null,
        branch: person.branch || null,
        dir: person.dir || "",
        // For the Agent Graph's "for how long".
        status: person.status,
        since: person.since,
      };
    }
    const notes = notices({ people }).map((note) => ({ text: note.text, id: note.ids[0] || null }));
    setShared("office.meta", meta);
    setShared("office.notices", notes);
    setShared("office.cast", { ...this.casts });
    setShared("office.helpers", this.helperCards(people));
    const blocked = people.filter((person) => person.status === "blocked").length;
    const title = blocked ? `Herdr Office · ${blocked} need you` : `Herdr Office · ${people.length} desks`;
    if (title !== this.title) {
      this.title = title;
      setWindowTitle(title);
      setBadge(blocked ? String(blocked) : null);
    }
  }

  persist() {
    if (checking()) return;
    writeJson(CAST_STORE, this.casts || {});
    writeJson(SEAT_STORE, this.seats || {});
    writeJson(SINCE_STORE, { day: dayKey(), entries: this.since || {} });
    if (this.clocks) writeJson(PUNCH_STORE, { day: dayKey(), snapshot: this.clocks.snapshot() });
  }

  // Floor copy, every tick: close spaces archived past the limit, bring one
  // back when an agent in it needs you, and keep the list in storage.
  sweepArchive(now = Date.now()) {
    if (checking() || demoOn()) return;
    const plan = planSweep(shared("office.archive"), spaces(), agents(), now);
    for (const command of plan.commands) run(command.name, command.args);
    for (const notice of plan.notices) notify(notice);
    if (plan.changed) setShared("office.archive", plan.list);
    this.storeArchive();
  }

  storeArchive() {
    const stored = persistArchive(shared("office.archive"), this.savedArchive);
    if (!stored) return;
    writeJson(ARCHIVE_STORE, stored.value);
    this.savedArchive = stored.snapshot;
  }

  // Dragging a desk to another seat in its space. Office-only order: the
  // seat numbers in local storage, nothing in Herdr changes. Pointer
  // positions come from the floor's world element, in drawn pixels, and the
  // layout is in unscaled units, hence / K.
  pressDesk(address, space, e) {
    this.dragClick = null;
    this.deskPress = { address, space, x: e?.position?.x ?? 0, y: e?.position?.y ?? 0 };
  }

  moveDesk(e, cx) {
    const press = this.deskPress;
    if (!press) return;
    const x = e?.position?.x;
    const y = e?.position?.y;
    // Only the start of a drag is decided here; which desk it is over comes
    // from the desks themselves (overDesk), so there is no pointer math to
    // get wrong under the office's scale.
    if (this.deskDrag) return;
    if (Math.hypot((x ?? 0) - press.x, (y ?? 0) - press.y) < 10) return;
    // Kept so a drag that leaves the floor can put everything back.
    this.deskDrag = { address: press.address, space: press.space, before: this.seats };
    cx.notify();
  }

  // Live reorder: passing over another desk in the same space moves the
  // dragged desk into its seat right away, and the desks in between slide
  // over. The layout itself shows where it will land.
  overDesk(address, space, on, cx) {
    const drag = this.deskDrag;
    if (!drag || !on || space !== drag.space || address === drag.address) return;
    this.seats = moveSeat(this.seats, drag.space, drag.address, address);
    cx.notify();
  }

  dropDesk(cx) {
    const drag = this.deskDrag;
    this.deskPress = null;
    if (!drag) return;
    this.deskDrag = null;
    // Only a drag that really moved a desk swallows the click that follows.
    this.dragClick = { moved: this.seats !== drag.before, at: Date.now() };
    writeJson(SEAT_STORE, this.seats);
    if (cx) cx.notify();
  }

  cancelDeskDrag(cx) {
    if (!this.deskPress && !this.deskDrag) return;
    if (this.deskDrag && this.deskDrag.before) this.seats = this.deskDrag.before;
    this.deskPress = null;
    this.deskDrag = null;
    if (cx) cx.notify();
  }

  // The release at the end of a drag is not also a click.
  consumeDragClick() {
    // A click means the button came back up: no press is pending any more.
    this.deskPress = null;
    const swallow = swallowsClick(this.dragClick);
    this.dragClick = null;
    return swallow;
  }

  // Dragging the lounge edge, or the edge between two rooms (edgedrag.js).
  // The press lands on the edge; the floor follows the pointer through the
  // whole window and ends the drag on a release anywhere, or on the next move
  // with the button no longer held, so a release outside the floor (over a
  // terminal, Herdr's divider, outside the window) cannot leave it running.
  startLoungeDrag(e, width, cx) {
    this.edgePressed = true;
    this.drag = pressEdge({ kind: "lounge", w: width }, e).state;
    cx.notify();
  }

  // A press on the edge after room `edge.i` of `edge.row`. A double-click puts
  // the row back to its default split.
  startRoomDrag(e, edge, cx) {
    this.edgePressed = true;
    const { state, reset } = pressEdge({ kind: "room", row: edge.row, i: edge.i }, e);
    if (reset) {
      this.roomShares = forgetRow(this.roomShares, edge.row.ids);
      writeJson(ROOMS_STORE, this.roomShares);
    }
    this.drag = state;
    cx.notify();
  }

  // A press on the edge under row `edge.r`: the rows above and below trade
  // height. A double-click puts every row back to its default height.
  startRowDrag(e, edge, cx) {
    this.edgePressed = true;
    const { state, reset } = pressEdge({ kind: "row", rows: edge.rows, r: edge.r }, e);
    if (reset) {
      this.rowShares = forgetRow(this.rowShares, edge.rows.keys);
      writeJson(ROWS_STORE, this.rowShares);
    }
    this.drag = state;
    cx.notify();
  }

  // Every pointer move in the window (on_window_mouse_move on the floor).
  moveLoungeDrag(e, cx) {
    if (!this.drag) return;
    const step = moveEdge(this.drag, e);
    if (step.ended) {
      this.endLoungeDrag(cx);
      return;
    }
    this.drag = step.state;
    if (step.dx == null) return;
    // The pointer moves in real pixels; widths are in unscaled units.
    const dx = step.dx / (this.scaleNow || K);
    if (this.drag.kind === "row") {
      const { rows, r } = this.drag;
      const heights = dragRowEdge(rows.heights, r, dx, rows.mins);
      const next = { ...this.rowShares, ...sharesOf(rows.keys, heights) };
      if (JSON.stringify(next) !== JSON.stringify(this.rowShares)) {
        this.rowShares = next;
        cx.notify();
      }
      return;
    }
    if (this.drag.kind === "room") {
      const { row, i } = this.drag;
      const widths = dragRoomEdge(row.widths, i, dx, row.minW);
      const next = { ...this.roomShares, ...sharesOf(row.ids, widths) };
      if (JSON.stringify(next) !== JSON.stringify(this.roomShares)) {
        this.roomShares = next;
        cx.notify();
      }
      return;
    }
    const w = Math.round(this.drag.w + dx);
    if (w !== this.loungeW) {
      this.loungeW = w;
      cx.notify();
    }
  }

  // A left release anywhere in the window (on_window_mouse_up on the floor),
  // or a move that says the button is up. Saves what the drag changed.
  endLoungeDrag(cx) {
    if (this.edgePressed) {
      this.edgePressed = false;
      this.edgeReleasedAt = Date.now();
    }
    const done = releaseEdge(this.drag);
    this.drag = done.state;
    if (!done.ended) return false;
    if (done.kind === "room") writeJson(ROOMS_STORE, pruneShares(this.roomShares));
    else if (done.kind === "row") writeJson(ROWS_STORE, pruneShares(this.rowShares));
    else if (Number.isFinite(this.loungeW)) writeJson(LOUNGE_STORE, { w: this.loungeW });
    if (cx) cx.notify();
    return true;
  }

  // The click that follows a press on an edge (the release on the floor) is
  // not a click on empty floor: it must not put the card away.
  consumeEdgeClick() {
    const swallow = swallowsEdgeClick(this.edgePressed, this.edgeReleasedAt, Date.now());
    this.edgeReleasedAt = null;
    return swallow;
  }

  pin(address, cx) {
    if (this.selected === address) return;
    this.selected = address;
    this.disarmExit();
    this.labelFor = null;
    this.note = null;
    cx.notify();
  }

  // Helpers per parent, with what each runs, how long it has been in its
  // status, and for a blocked one what it asks (read like any blocked agent).
  // Most active first (helperorder.js): the floor shows the first three.
  helperMap() {
    const now = Date.now();
    const out = new Map();
    for (const [parent, list] of helpersByParent(terminals(), panes(), 12, (a) => this.commands.get(a) || null)) {
      // Looks unique at the desk: not the parent's, not a sibling's.
      const taken = new Set([this.casts && Number.isInteger(this.casts[parent]) ? castByIndex(this.casts[parent]).id : null]);
      out.set(parent, list.map((h) => {
        const look = helperCast(h.address, taken);
        taken.add(look.id);
        // No agent status at all is a plain terminal: a "shell", as on the floor.
        const status = h.status ? officeStatus(h.status) : "shell";
        const seen = this.since[h.address];
        if (!seen || seen.status !== status) this.since[h.address] = { status, at: now, assumed: !seen };
        const read = this.heads.get(h.address);
        const asking = status === "blocked" && read && read.ask ? read.ask : null;
        return {
          ...h,
          status,
          command: this.commands.get(h.address) || null,
          statusMs: now - this.since[h.address].at,
          // The name the starter gave it (`hc run --name`), if any.
          title: h.name || null,
          name: h.name || h.program?.name || h.address,
          programName: h.program?.name || "",
          cast: look.id,
          ask: asking ? asking.ask : null,
          askCommand: asking ? asking.command : [],
          said: asking ? asking.said : [],
          choice: asking ? asking.choice : null,
          helper: true,
          notAllowed: this.violations ? this.violations.get(h.address) || null : null,
        };
      }));
    }
    return out;
  }

  // What the helper window's card shows, by address (shared, since the
  // window is another copy of this mod). Status is read live there.
  helperCards(people) {
    const names = new Map((people || []).map((p) => [p.address, p.name]));
    const byParent = this.helperMap();
    for (const list of byParent.values()) for (const h of list) names.set(h.address, h.name);
    const eff = this.effective();
    const out = {};
    for (const [parent, list] of byParent) {
      for (const h of list) {
        out[h.address] = {
          name: h.name,
          title: h.title,
          cast: h.cast,
          parent,
          parentName: names.get(parent) || parent,
          command: h.command,
          since: this.since[h.address] ? this.since[h.address].at : null,
          sinceStatus: this.since[h.address] ? this.since[h.address].status : null,
          ask: h.ask,
          notAllowed: h.notAllowed,
          // What it may do and who that comes from, for its window's switches.
          perms: eff.get(h.address) ? { ...eff.get(h.address).perms } : null,
          ceiling: eff.get(h.address) ? { ...eff.get(h.address).ceiling } : null,
          from: eff.get(h.address) && eff.get(h.address).from ? names.get(eff.get(h.address).from) || eff.get(h.address).from : null,
          // Everything below it, depth first (subtree.js), for its window.
          below: descendants(byParent, h.address).map((d) => ({ address: d.node.address, depth: d.depth, parent: d.node.parent })),
        };
      }
    }
    return out;
  }

  // A click on a helper shows its live terminal at once, with its card on
  // top: a window over the layout (Herdr's own way to show a terminal outside
  // a tab, as its peek does), so closing it leaves the layout as it was. One
  // at a time: the same key replaces the open one in place. The card part is
  // this mod again (role "helper", drawHelperView); the layout around the
  // terminal takes the theme's frame colours (helperViewLayout).
  showHelper(address, cx) {
    if (!address || demoOn()) return;
    // A narrow app window gets a window of nearly its width, laid out in two lines.
    const narrow = this.role === "helper" ? !!this.helperNarrow : (this.width || 1200) * (this.zoom || 1) < 760;
    openHelperView(address, narrow);
    if (cx) cx.notify();
  }

  // End a helper: stop its program and remove it. Two presses, because it
  // kills the process and its unread output goes with it.
  endHelper(address, cx) {
    if (this.ending !== address) {
      this.ending = address;
      this.note = null;
      if (cx) cx.notify();
      return;
    }
    this.ending = null;
    if (demoOn() || !cx) return;
    this.markEnded(address);
    cx.spawn(async (cx2) => {
      try {
        await hc(["kill", String(address)]);
      } catch {
        /* already gone is fine */
      }
      let ok = false;
      try {
        const r = await hc(["rm", String(address)]);
        ok = !!r && r.code === 0;
      } catch {
        ok = false;
      }
      this.note = ok ? "Helper ended." : "Could not end it.";
      cx2.notify();
    });
  }

  // Drop the Exit confirm and the plan its text was built from. The two go
  // together: a later press must not act on a warning the card has put away.
  disarmExit() {
    this.exiting = null;
    this.exitShown = null;
  }

  // Exit an agent at a desk: close its pane, which ends its terminal. Two
  // presses, as with a helper's End; the card says first what will happen,
  // including when the space closes too (exit.js has the cases). The plan
  // shown on the first press is remembered. The second press looks the agent
  // up again, and if that fresh plan would close a space the confirm did not
  // name, the card asks again instead of closing it.
  exitAgent(person, cx) {
    if (!person) return;
    if (this.exiting !== person.address) {
      this.exiting = person.address;
      this.exitShown = exitPlan(person, spaces());
      this.note = null;
      if (cx) cx.notify();
      return;
    }
    const shown = this.exitShown;
    this.disarmExit();
    if (demoOn()) {
      this.note = "Demo: nobody exits.";
      if (cx) cx.notify();
      return;
    }
    // Looked up again by address: the card may have been drawn before its
    // pane moved or closed. The shown plan still bounds what this press may do.
    const now = this.personOf(person.address);
    if (!now) {
      this.clear(cx);
      return;
    }
    const decision = exitCommit(shown, exitPlan(now, spaces()));
    if (decision.action === "rearm") {
      this.exiting = person.address;
      this.exitShown = decision.plan;
      this.note = "That would close the whole space. Press again to confirm.";
      if (cx) cx.notify();
      return;
    }
    if (decision.action !== "run") {
      this.clear(cx);
      return;
    }
    const plan = decision.plan;
    // Exit is the office ending it: never listed for Re-hire.
    this.markEnded(now.address);
    if (plan.kind === "pane") run("pane.close", { pane: plan.pane });
    if (plan.kind === "space") run("space.close", { id: plan.id, confirmed: true });
    if (plan.kind !== "terminal") {
      this.clear(cx);
      return;
    }
    if (!cx) return;
    cx.spawn(async (cx2) => {
      try {
        await hc(["kill", String(now.address)]);
      } catch {
        /* already gone is fine */
      }
      let ok = false;
      try {
        const r = await hc(["rm", String(now.address)]);
        ok = !!r && r.code === 0;
      } catch {
        ok = false;
      }
      if (ok) this.clear(cx2);
      else {
        this.note = "Could not end it.";
        cx2.notify();
      }
    });
  }

  cancelExit(cx) {
    this.disarmExit();
    this.note = null;
    if (cx) cx.notify();
  }

  cancelEnd(cx) {
    this.ending = null;
    if (cx) cx.notify();
  }

  // Give a helper its own tab, and so its own desk (Herdr's terminal.keep,
  // the "Keep" in its peek). Pressed on the helper's window, which then
  // closes: the terminal is in its new tab.
  promoteHelper(address, cx) {
    // It becomes its own desk and keeps what it inherited as its own record
    // (and its labels already say so), so the desk it came from no longer
    // reaches it.
    if (!demoOn() && !checking()) {
      const e = this.effective().get(address);
      if (e && e.depth > 0) {
        this.recordGrant(address, e.perms);
        this.effMemo = null;
      }
    }
    if (!demoOn()) run("terminal.keep", { terminal: address, place: "tab" });
    this.closeHelperView();
    if (cx) cx.notify();
  }

  closeHelperView() {
    const id = props()?.overlay;
    if (this.role === "helper" && id) closeOverlay(id);
  }

  // The helper window's card, each second: what the floor last published
  // about it, its live status, and (every 10 s) its branch. A theme change
  // reopens the window in place, so the frame around the terminal follows.
  helperTick(cx) {
    const theme = this.themeId();
    if (this.helperTheme && theme !== this.helperTheme) {
      this.helperTheme = theme;
      let app = null;
      let set = null;
      try { app = appTheme(); } catch { /* no app theme to follow */ }
      try { set = settings(); } catch { /* no settings to read */ }
      applyTheme(theme, app, set);
      openHelperView(this.helperAddress, this.helperNarrow);
      return;
    }
    this.helperTheme = theme;
    // The window's height follows the number of tree rows: reopen in place
    // when agents below this helper come or go.
    const rows = helperShape(this.helperAddress, this.helperNarrow);
    if (this.helperRows !== undefined && rows !== this.helperRows) {
      this.helperRows = rows;
      openHelperView(this.helperAddress, this.helperNarrow);
      return;
    }
    this.helperRows = rows;
    this.helperTicks = (this.helperTicks || 0) + 1;
    if (this.helperTicks % 10 === 1) this.readHelperBranch(cx);
    cx.notify();
  }

  readHelperBranch(cx) {
    const address = this.helperAddress;
    if (!address || address.includes("/") || checking() || demoOn()) return;
    cx.spawn(async (cx2) => {
      try {
        const got = await hc(["get", address, "--json"]);
        const info = JSON.parse((got && got.stdout) || "{}");
        const cwd = (info.foreground && info.foreground.cwd) || info.cwd;
        if (!cwd) return;
        const r = await exec("git", ["--no-optional-locks", "-C", cwd, "branch", "--show-current"], { cwd, timeout: 3000 });
        this.helperBranch = r && r.code === 0 ? String(r.stdout || "").trim() || null : null;
      } catch {
        /* no branch shown is fine */
      }
      cx2.notify();
    });
  }

  // A switch pressed on a helper's window: the floor owns the records, so it
  // asks through shared state (watchHelpers applies it, narrowing only).
  askHelperPerm(address, change) {
    setShared("office.helperPerm", { address, change, at: Date.now(), n: Math.random() });
  }

  // Allow is the floor's to record (its storage keeps the card's grants), so
  // the helper window asks the floor through shared state.
  askAllowHelper(address, cx) {
    setShared("office.helperAllow", { address, at: Date.now() });
    this.note = "Allowed.";
    if (cx) cx.notify();
  }

  // The card takes the keyboard while it shows someone who needs you, so a
  // bare Y or N answers them instead of going to whatever pane had focus.
  takeKeys(address) {
    const person = this.personOf(address);
    if (this.cardFocus && person && person.status === "blocked") {
      this.cardFocus.focus();
      return true;
    }
    return false;
  }

  cardKey(e, cx) {
    const key = e?.keystroke || e?.key || "";
    const address = this.selected;
    if (!address) return;
    // Typing a label on this card: every key is the box's (y, n and s are
    // answers otherwise); Esc only closes the box.
    if (this.labelFor && this.labelFor === address) {
      if (key === "escape") { cx.stop_propagation(); this.cancelLabel(cx); }
      return;
    }
    if (key === "escape") { this.clear(cx); cx.stop_propagation(); return; }
    const kind = key === "y" ? "approve" : key === "n" ? "deny" : key === "s" ? "s" : null;
    if (kind) { cx.stop_propagation(); this.answer(address, kind, cx); return; }
    if (key === "shift-a" || key === "A") { cx.stop_propagation(); if (this.trust) this.confirmTrust(cx); else this.armTrust(address, cx); }
  }

  // Esc on the floor while a card is open closes it (cardKey has the card's own keys).
  floorKey(e, cx) {
    const key = e?.keystroke || e?.key || "";
    if (key !== "escape" || !this.selected) return;
    if (this.labelFor) { cx.stop_propagation(); this.cancelLabel(cx); return; }
    cx.stop_propagation();
    this.clear(cx);
  }

  // A click focuses the agent and shows no card, which was getting in the
  // way. The card opens for a double-click (`card`), for someone who needs
  // you (it is where Y / N live), and when one is already open it follows
  // the click to the new agent.
  focusAgent(address, cx, card = false) {
    const who0 = this.personOf(address);
    const open = card || !!this.selected || (who0 && who0.status === "blocked");
    this.selected = open ? address : null;
    this.disarmExit();
    this.labelFor = null;
    // Always show their terminal, like any other agent: the pane below
    // switches to them and the focus frame moves. Someone with a hand up then
    // gets the keyboard back on the card, so a bare Y or N answers them
    // (agent.focus is fire and forget, so give it a moment first).
    if (!demoOn()) run("agent.focus", { terminal: address });
    const who = this.personOf(address);
    if (this.cardFocus && who && who.status === "blocked") {
      // The shell has no setTimeout: the view's own timer.
      if (cx) cx.timer.after(250, () => {
        if (this.selected === address) this.takeKeys(address);
      });
    }
    if (cx) cx.notify();
  }

  clear(cx) {
    this.selected = null;
    this.disarmExit();
    this.labelFor = null;
    this.replyFor = null;
    this.note = null;
    if (cx) cx.notify();
  }

  // Hire, on its New tab (+ Hire) or its Closed tab (Re-hire), which needs the room for its rows.
  openHire(space, tab = "new") {
    const closed = tab === "closed";
    let room = null;
    try { room = window.viewport_size(); } catch { room = null; }
    const z = appZoom();
    return openOverlay({
      mod: "office",
      props: { role: "hire", space: space || null, tab: closed ? "closed" : "new" },
      kind: "dialog",
      width: fitSize(HIRE_W, room ? room.width / z : null),
      height: fitSize(closed ? HIRE_H : ((list) => hireNewHeight(1 + list.filter((a) => a && a.installed).length, list.some((a) => a && !a.installed && (a.name || a.key))))(demoOn() ? demoCatalog(null) : cachedCatalog() || []), room ? room.height / z : null),
      frame: "none",
    });
  }

  // The Closed tab (drawClosed): which list, which rows are open, which
  // helpers are left out, and what each button asks the floor to do.
  toggleHireInto() {
    this.hireIntoOpen = !this.hireIntoOpen;
  }

  pickHireInto(id) {
    this.spaceId = id;
    this.hireIntoOpen = false;
  }

  toggleRehireInto(id) {
    this.rehireIntoOpen = this.rehireIntoOpen === id ? null : id;
  }

  pickRehireInto(entryId, spaceId) {
    if (!this.rehireInto) this.rehireInto = new Map();
    this.rehireInto.set(entryId, spaceId);
    this.rehireIntoOpen = null;
  }

  // The two tabs have their own heights (Herdr can't resize an open
  // dialog): a switch opens Hire again at the other's size, on that tab.
  setHireTab(tab, cx) {
    const next = tab === "closed" ? "closed" : "new";
    if (next === this.hireTab) return;
    const overlay = props()?.overlay;
    if (overlay && this.role === "hire") {
      closeOverlay(overlay);
      this.openHire(this.spaceId || null, next);
      return;
    }
    this.hireTab = next;
    if (cx) cx.notify();
  }

  // Hire's "N more agents": the ones that are not installed, folded away.
  toggleHireMissing(cx) {
    this.hireMissing = !this.hireMissing;
    if (!this.hireMissing) this.hireHelp = null;
    if (cx) cx.notify();
  }

  setClosedAll(on, cx) {
    this.closedAll = !!on;
    if (cx) cx.notify();
  }

  toggleClosedOpen(id, cx) {
    this.closedOpen = this.closedOpen === id ? null : id;
    if (cx) cx.notify();
  }

  toggleClosedHelper(id, address, cx) {
    if (!this.closedSkip) this.closedSkip = new Map();
    const set = new Set(this.closedSkip.get(id) || []);
    if (set.has(address)) set.delete(address);
    else set.add(address);
    this.closedSkip.set(id, set);
    if (cx) cx.notify();
  }

  askFloor(req) {
    setShared(REHIRE_DOC, [...(Array.isArray(shared(REHIRE_DOC)) ? shared(REHIRE_DOC) : []), { ...req, at: Date.now() }]);
  }

  rehireClosed(id, alone, here = false) {
    this.askFloor({ op: "rehire", id, alone: !!alone, here: !!here, space: (this.rehireInto && this.rehireInto.get(id)) || null, skip: [...((this.closedSkip && this.closedSkip.get(id)) || [])] });
    this.closeHire();
  }

  freshClosed(id) {
    this.askFloor({ op: "fresh", id, space: (this.rehireInto && this.rehireInto.get(id)) || null });
    this.closeHire();
  }

  forgetClosed(id, cx) {
    this.askFloor({ op: "forget", id });
    if (cx) cx.notify();
  }

  gotoClosed(address) {
    run("agent.focus", { terminal: address });
    this.closeHire();
  }

  // Hire's not-installed agents: show all of them, and for one, where to get it.
  toggleHireMore(cx) {
    this.hireMore = !this.hireMore;
    if (cx) cx.notify();
  }

  showInstall(id, cx) {
    this.hireHelp = this.hireHelp === id ? null : id;
    this.installNote = null;
    if (cx) cx.notify();
  }

  // The system's browser, for an install page (installs.js), the same way
  // Threads opens links (links.js checks the url).
  openInstall(url, cx) {
    const cmd = openCommand(url, osWindow()?.platform);
    if (!cmd) return;
    this.installNote = null;
    exec(cmd[0], cmd[1], { timeout: 5000 }).catch(() => {
      this.installNote = `Could not open the browser. The page is ${url}`;
      if (cx) cx.notify();
    });
  }

  // The header's space picker. The header block's `spaceFolder` prop, when
  // set, is where + New space starts (else Herdr's default: the focused
  // terminal's folder, else home).
  // Herdr keeps a popup inside the window, but one taller than the window
  // runs off it: past SPACE_ROWS rows the popup gets a share of the window's
  // height and the list scrolls (drawSpaces, props.tall).
  openSpaces() {
    const folder = typeof props()?.spaceFolder === "string" ? props().spaceFolder : null;
    // One more row on top: All spaces.
    const tall = spaceMenuRows(spaces(), shared("office.archive")) + 1 > SPACE_ROWS;
    // As wide as the longest name needs, with the gear, archive key, shortcut
    // and any "N needs you" mark (draw.js spacesMenuWidth), up to a cap that fits the window.
    const width = spacesMenuWidth(this.width || osWindow()?.width);
    openOverlay({ mod: "office", props: { role: "spaces", folder, tall, width }, kind: "popup", width, frame: "none", ...(tall ? { height: 0.8 } : {}) });
  }

  closePicker() {
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  // The gear beside a space: its settings (name, start folder for new hires).
  renameSpace(id) {
    this.openSpaceSettings(id);
  }

  // Archive: put its tabs away and stop drawing it. Its terminals keep
  // running. Showing it would undo the settle, so another space is shown
  // first; the last space is never archived.
  archiveSpace(id, now = Date.now()) {
    if (demoOn()) return this.closePicker();
    const plan = planArchive(shared("office.archive"), spaces(), id, now);
    if (!plan.ok) {
      if (plan.notice) notify(plan.notice);
      return this.closePicker();
    }
    for (const command of plan.commands) run(command.name, command.args);
    setShared("office.archive", plan.list);
    this.closePicker();
  }

  restoreSpace(id) {
    this.closePicker();
    if (demoOn()) return;
    const plan = planRestore(shared("office.archive"), spaces(), id);
    for (const command of plan.commands) run(command.name, command.args);
    setShared("office.archive", plan.list);
  }

  // Delete now ends every terminal in it, so this never passes `confirmed`:
  // Herdr's own dialog asks first. The archive entry drops out on the floor's
  // next tick once the space is gone.
  deleteSpace(id) {
    this.closePicker();
    if (!id || demoOn()) return;
    run("space.close", { id });
  }

  // The machines a new space can go to, in Herdr's own names: this computer
  // first (name null), then each machine `machines()` lists (Herdr leaves out
  // temporary ones). Only a machine whose layout is ready can take a space.
  machineChoices() {
    let list = [];
    try {
      list = machines();
    } catch {
      list = [];
    }
    return [{ name: null, ready: true }, ...list.filter((m) => m && m.name).map((m) => ({ name: m.name, ready: m.layout === "ready", layout: m.layout }))];
  }

  newSpace() {
    const folder = props()?.folder;
    this.closePicker();
    if (demoOn()) return;
    const choices = this.machineChoices();
    // The office's own form: a name, a start folder for new hires, and with
    // more than one machine the machine to put it on.
    openOverlay({
      mod: "office",
      props: { role: "newspace", folder: folder || null },
      kind: "dialog",
      width: 440,
      height: Math.min(640, 330 + (choices.length > 1 ? 30 + 38 * choices.length : 0)),
      frame: "none",
    });
  }

  // The form's own state: the name, and the machine picked. It starts on the
  // machine of the shown space, as Herdr does for keys and clicks, else this
  // computer.
  startNewSpaceForm(cx) {
    const given = props() || {};
    this.spaceFolder = typeof given.folder === "string" ? given.folder : null;
    this.machinePick = defaultMachine(this.machineChoices(), spaces().find((x) => x.active)?.machine ?? null);
    this.spaceNameInput = InputState.new({ placeholder: "name (optional)" });
    this.spaceNameInput.on("submit", (_e, cx2) => this.createSpace(cx2));
    this.startFolderInput = InputState.new({ placeholder: "optional: where new hires start" });
    this.startFolderInput.on("submit", (_e, cx2) => this.createSpace(cx2));
    this.startFolderInput.on("change", (_e, cx2) => {
      if (this.settingsNote) {
        this.settingsNote = null;
        cx2.notify();
      }
    });
    this.settingsNote = null;
    this.newSpaceWait = null;
    this.spaceNameInput.focus();
    cx.timer.after(600, () => this.spaceNameInput.focus());
    // After Create with a start folder: the new space's id is known once it
    // shows in spaces(); then its start folder is kept and the form closes.
    cx.timer.every(200, (cx2) => {
      const w = this.newSpaceWait;
      if (!w) return;
      const id = newSpaceId(w.before, spaces(), w.machine);
      if (id) {
        setShared(START_DOC, storedStartPaths(withStartPath(shared(START_DOC), id, w.path)));
        this.newSpaceWait = null;
        this.closeHire();
      } else if (Date.now() > w.until) {
        this.newSpaceWait = null;
        this.settingsNote = "The space was made, but it did not show in time: set its start folder from its gear.";
        cx2.notify();
      }
    });
  }

  pickMachine(name, cx) {
    this.machinePick = name;
    if (cx) cx.notify();
  }

  // space.new with the machine. `""` is this computer. The folder is this
  // computer's, so it is only sent for a space here; a remote space starts in
  // that machine's home.
  // The start folder is checked first, on the machine picked, and nothing is
  // made while it is refused.
  createSpace(cx) {
    if (this.settingsBusy || this.newSpaceWait || !cx) return;
    const machine = this.machinePick ?? null;
    const typed = String(this.startFolderInput?.value() || "");
    const artTyped = String(this.artFolderInput?.value() || "");
    const artOnly = this.settingsKind === "artifacts";
    this.settingsBusy = true;
    cx.spawn(async (cx2) => {
      try {
        // Each folder is checked where it is: the Start folder, and the Artifacts folder, on the space's machine.
        const got = artOnly ? { empty: true } : await this.checkStartFolder(typed, machine);
        const artGot = await this.checkStartFolder(artTyped, machine);
        if (got.error || artGot.error) {
          this.settingsNote = got.error || null;
          this.artNote = artGot.error || null;
          return;
        }
        const before = spaces().map((sp) => sp.id);
        run("space.new", newSpaceArgs({ name: this.spaceNameInput?.value(), machine, folder: this.spaceFolder }));
        if (got.path) this.newSpaceWait = { before, machine, path: got.path, until: Date.now() + 8000 };
        else this.closeHire();
      } catch {
        this.settingsNote = "Could not check that folder. Try again.";
      } finally {
        this.settingsBusy = false;
        cx2.notify();
      }
    });
  }

  // A space's settings (the gear beside it in the space menu) and the
  // default start folder (the ◐ menu): the office's own form, role
  // "spacesettings", props.space = the space's id, or null for the default
  // (this computer only). Start folders are kept in START_DOC (startpath.js).
  // `kind` "artifacts": the default Artifacts folder (Settings, Folders), the
  // same small form with that one box. A space's form has both boxes.
  openSpaceSettings(id, kind = null) {
    this.closePicker();
    if (id && demoOn()) return;
    if (id && !spaces().some((sp) => sp.id === id)) return;
    openOverlay({
      mod: "office",
      props: { role: "spacesettings", space: id || null, ...(kind ? { kind } : {}) },
      kind: "dialog",
      width: 460,
      height: id ? 450 : 290,
      frame: "none",
    });
  }

  startSpaceSettings(cx) {
    const id = props()?.space || null;
    const space = id ? spaces().find((sp) => sp.id === id) : null;
    const saved = cleanStartPaths(shared(START_DOC));
    const artSaved = cleanStartPaths(shared(ART_FOLDER_DOC));
    this.settingsFor = id;
    this.settingsKind = props()?.kind === "artifacts" && !id ? "artifacts" : null;
    this.settingsNote = null;
    this.artNote = null;
    this.settingsBusy = false;
    this.spaceNameInput = null;
    this.spaceNameShown = "";
    if (id) {
      // The name as Herdr shows it now, as the box's value (also a name
      // Herdr took from the folder), with the cursor at its end.
      const now = space?.name || "";
      this.spaceNameShown = now;
      this.spaceNameInput = InputState.new({ value: now, placeholder: "empty: named after its folder" });
      this.spaceNameInput.on("submit", (_e, cx2) => this.saveSpaceSettings(cx2));
    }
    this.startFolderInput = InputState.new({ placeholder: "not set" });
    const current = id ? saved.spaces[id] : saved.default;
    if (current && !this.settingsKind) this.startFolderInput.set_value(current);
    this.startFolderInput.on("submit", (_e, cx2) => this.saveSpaceSettings(cx2));
    this.startFolderInput.on("change", (_e, cx2) => {
      if (this.settingsNote) {
        this.settingsNote = null;
        cx2.notify();
      }
    });
    // Where new artifacts are stored (artifactui.js ART_FOLDER_DOC): the default, or this space's.
    this.artFolderInput = InputState.new({ placeholder: "not set" });
    const artCurrent = id ? artSaved.spaces[id] : artSaved.default;
    if (artCurrent) this.artFolderInput.set_value(artCurrent);
    this.artFolderInput.on("submit", (_e, cx2) => this.saveSpaceSettings(cx2));
    this.artFolderInput.on("change", (_e, cx2) => {
      if (this.artNote) {
        this.artNote = null;
        cx2.notify();
      }
    });
    const first = this.settingsKind ? this.artFolderInput : (this.spaceNameInput || this.startFolderInput);
    const atEnd = () => {
      first.focus();
      const n = String(first.value() || "").length;
      first.set_selected_range({ start: n, end: n });
    };
    atEnd();
    cx.timer.after(600, atEnd);
  }

  // What was typed in a Start folder box, checked on the machine it is for:
  // { empty: true } (no folder), { path }, or { error } to show under the box.
  async checkStartFolder(typed, machine) {
    if (!String(typed ?? "").trim()) return { empty: true };
    const h = await this.homeOn(machine);
    const parsed = parseStartPath(typed, h);
    if (parsed.error || parsed.empty) return parsed;
    const kind = await this.folderCheck(parsed.path, machine);
    // Shown with ~ for the home folder, as it was typed.
    if (kind === "missing") return { error: missingNote(parsed.path, h, machine) };
    if (kind === "file") return { error: "Not a folder: " + tildePath(parsed.path, h) };
    if (kind === "unknown") return { error: "Could not check that folder" + (machine ? " on " + machine : "") + ". Not saved." };
    return { path: parsed.path };
  }

  // Save (the button, or Enter in either box): nothing is saved while the
  // folder is refused. The name goes to Herdr (space.rename, "" names it after
  // its folder again); the folder to START_DOC.
  saveSpaceSettings(cx) {
    if (this.settingsBusy || !cx) return;
    const id = this.settingsFor;
    const space = id ? spaces().find((sp) => sp.id === id) : null;
    if (id && !space) return this.closeHire();
    const machine = space ? space.machine ?? null : null;
    const typed = String(this.startFolderInput?.value() || "");
    const artTyped = String(this.artFolderInput?.value() || "");
    // Settings' Artifacts folder form has only that box: the start folders are left as they are.
    const artOnly = this.settingsKind === "artifacts";
    this.settingsBusy = true;
    cx.spawn(async (cx2) => {
      try {
        // Each folder is checked where it is, on the space's machine; nothing is saved while either is refused.
        const got = artOnly ? { empty: true } : await this.checkStartFolder(typed, machine);
        const artGot = await this.checkStartFolder(artTyped, machine);
        if (got.error || artGot.error) {
          this.settingsNote = got.error || null;
          this.artNote = artGot.error || null;
          return;
        }
        if (id && this.spaceNameInput) {
          const name = String(this.spaceNameInput.value() || "").trim();
          // Only a changed name is sent: saving a name Herdr took from the
          // folder unchanged leaves it following the folder.
          if (name !== this.spaceNameShown.trim()) run("space.rename", { id, name });
        }
        if (!artOnly) setShared(START_DOC, storedStartPaths(withStartPath(shared(START_DOC), id || "default", got.path || null)));
        // New artifacts only: nothing already stored is moved (the folder is recorded with each artifact).
        setShared(ART_FOLDER_DOC, storedStartPaths(withStartPath(shared(ART_FOLDER_DOC), id || "default", artGot.path || null)));
        this.closeHire();
      } catch {
        this.settingsNote = "Could not save. Try again.";
      } finally {
        this.settingsBusy = false;
        cx2.notify();
      }
    });
  }

  // Browse… beside a Start folder box: Herdr's pickFolder, the system's
  // folder picker. It browses this computer, so a box for another machine
  // has no Browse; a Herdr without pickFolder has none either, and when the
  // picker fails (no picker here, e.g. Linux without a desktop portal) the
  // button goes away for this form. Cancel changes nothing.
  canPickFolder(machine) {
    return !machine && !this.noPicker && typeof herdrApi.pickFolder === "function";
  }

  browseStartFolder(machine, cx, which = "start") {
    if (!cx || this.picking || !this.canPickFolder(machine)) return;
    const input = which === "art" ? this.artFolderInput : this.startFolderInput;
    this.picking = true;
    cx.spawn(async (cx2) => {
      try {
        const got = await herdrApi.pickFolder({ prompt: "Choose" });
        if (typeof got === "string" && got && input) {
          let here = null;
          try { here = home(); } catch { here = null; }
          const text = tildePath(got, here);
          input.set_value(text);
          input.focus();
          input.set_selected_range({ start: text.length, end: text.length });
          if (which === "art") this.artNote = null;
          else this.settingsNote = null;
        }
      } catch {
        this.noPicker = true;
        this.settingsNote = "No folder picker on this computer: type the folder.";
      } finally {
        this.picking = false;
        cx2.notify();
      }
    });
  }

  // Clear empties the box; Save then removes the start folder.
  clearStartFolder(cx, which = "start") {
    if (which === "art") {
      if (this.artFolderInput) this.artFolderInput.set_value("");
      this.artNote = null;
    } else {
      if (this.startFolderInput) this.startFolderInput.set_value("");
      this.settingsNote = null;
    }
    if (cx) cx.notify();
  }

  // Floor, every tick: start folders of spaces that are gone are dropped
  // (startpath.js pruneStartPaths). Spaces on a machine that is not ready are
  // kept: they are only missing from the list for now.
  pruneStartFolders() {
    const doc = shared(START_DOC);
    if ((!doc && !shared(ART_FOLDER_DOC)) || demoOn()) return;
    const list = spaces() || [];
    if (!list.length) return;
    let ready = new Set();
    try {
      ready = new Set((machines() || []).filter((m) => m && m.name && m.layout === "ready").map((m) => m.name));
    } catch {
      ready = new Set();
    }
    const ids = list.map((sp) => sp.id);
    if (doc) {
      const next = storedStartPaths(pruneStartPaths(doc, ids, ready));
      if (JSON.stringify(next) !== JSON.stringify(storedStartPaths(doc))) setShared(START_DOC, next);
    }
    // The artifact folders of spaces that are gone go the same way.
    const artDoc = shared(ART_FOLDER_DOC);
    if (artDoc) {
      const artNext = storedStartPaths(pruneStartPaths(artDoc, ids, ready));
      if (JSON.stringify(artNext) !== JSON.stringify(storedStartPaths(artDoc))) setShared(ART_FOLDER_DOC, artNext);
    }
  }

  // The home folder on a machine (null: this computer), for ~.
  async homeOn(machine) {
    if ((machine ?? null) === null) {
      try { return home(); } catch { return null; }
    }
    try {
      const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: machine, timeout: 8000 });
      return r && r.code === 0 ? String(r.stdout || "").trim() : null;
    } catch {
      return null;
    }
  }

  // Is `path` a folder on that machine? "dir", "file", "missing", or "unknown"
  // when the machine could not be asked.
  async folderCheck(path, machine) {
    const on = (machine ?? null) === null ? undefined : machine;
    try {
      const d = await exec("test", ["-d", path], { on, timeout: 8000 });
      if (d && d.code === 0) return "dir";
      const e = await exec("test", ["-e", path], { on, timeout: 8000 });
      return e && e.code === 0 ? "file" : "missing";
    } catch {
      return "unknown";
    }
  }

  themeId() {
    let app = null;
    let set = null;
    try { app = appTheme(); } catch { /* no app theme to follow */ }
    try { set = settings(); } catch { /* no settings to read */ }
    return defaultThemeId(shared("office.theme"), hostIsLight(app, set));
  }

  // The next look in the menu's order (the command `office.theme-next`).
  nextThemeId() {
    const ids = themeIds();
    setShared("office.theme", ids[(ids.indexOf(this.themeId()) + 1) % ids.length]);
  }

  openThemes(cx) {
    this.findThemes(cx);
    // As tall as its rows (drawn at K). Looks only: the switches are in Settings.
    const rows = themeIds().length * 35 + 40;
    openOverlay({ mod: "office", props: { role: "themes" }, kind: "popup", width: 260, height: Math.round(rows * K), frame: "none" });
  }

  // Settings (the header's gear, drawSettings), drawn at K: its groups and
  // rows come from draw.js settingsGroups, so the popup is as tall as the rows
  // drawn (settingsHeight). Opening it counts as seeing the update notice, so
  // the gear's dot goes away until the next version.
  openSettings() {
    // As tall as the rows Settings draws (draw.js settingsHeight), so a row
    // added later is counted.
    const notice = this.updateNotice();
    const rows = settingsHeight(this);
    if (notice.dot) setShared(UPDATE_DOC, seenDoc(shared(UPDATE_DOC)));
    // No taller than the window has room for below the header (in the
    // popup's own points, as Hire's size): past that it scrolls (draw.js
    // drawSettings), so the last rows (Help, Show the tour) are never cut off.
    let room = null;
    try { room = window.viewport_size().height; } catch { room = null; }
    const height = fitSize(Math.round(rows * K), room ? room / appZoom() - SETTINGS_TOP : null, 12, 200);
    openOverlay({ mod: "office", props: { role: "settings" }, kind: "popup", width: 270, height, frame: "none" });
  }

  // The update notice for this copy (update.js noticeOf).
  updateNotice() {
    return noticeOf(shared(UPDATE_DOC), runningVersion(), { on: checkOn(shared(UPDATE_SWITCH_DOC)), demo: demoOn() });
  }

  // The floor, once a minute: ask GitHub for the latest release when the
  // last answer is a day old. Never on the demo floor, never with the switch
  // off, never while herdr-app check loads the mod. A failure is silent
  // (logged once) and tried again in an hour.
  updateTick(cx) {
    if (!cx || this.role !== "floor" || checking() || demoOn() || this.updateAsking) return;
    const doc = shared(UPDATE_DOC);
    if (!checkDue(doc, Date.now(), { on: checkOn(shared(UPDATE_SWITCH_DOC)) })) return;
    this.updateAsking = true;
    cx.spawn(async (cx2) => {
      let res = null;
      try {
        const r = await exec(UPDATE_CURL, curlArgs(RELEASES_URL, doc && doc.etag), { timeout: (CURL_TIMEOUT_S + 2) * 1000 });
        res = r && r.code === 0 ? parseCurl(r.stdout) : null;
      } catch {
        res = null;
      }
      if ((!res || (res.status !== 200 && res.status !== 304)) && !this.updateLogged && typeof console !== "undefined") {
        this.updateLogged = true;
        console.log(`office: the update check did not get an answer${res ? ` (HTTP ${res.status})` : ""}; trying again later`);
      }
      setShared(UPDATE_DOC, nextDoc(shared(UPDATE_DOC), res, Date.now()));
      this.updateAsking = false;
      cx2.notify();
    });
  }

  // Settings → Updates → Update: the office's own dialog (role "update").
  openUpdate(result = false) {
    if (!result) this.closePicker();
    if (demoOn()) return;
    openOverlay({ mod: "office", props: { role: "update", result }, kind: "dialog", width: 600, height: 520, frame: "none" });
  }

  // The dialog: first what it would run, or why it will not (updatePlan).
  // With props.result it shows the last run (UPDATE_RUN_DOC) instead.
  startUpdate(cx) {
    this.upd = { state: "checking", plan: null, dir: null, pull: "", install: "", to: null, note: null };
    const run = shared(UPDATE_RUN_DOC);
    if (props()?.result === true && run && typeof run === "object") {
      this.upd = { ...this.upd, state: run.state === "failed" ? "failed" : "done", pull: run.pull || "", install: run.install || "", to: run.to || null, from: run.from || null, note: run.note || null };
      setShared(UPDATE_RUN_DOC, { ...run, shown: true });
      return;
    }
    cx.spawn(async (cx2) => {
      await this.planUpdate();
      cx2.notify();
    });
  }

  // Where the install links point: mods/office in the app home, resolved to
  // its real path (pwd -P there), then that folder's git facts.
  async planUpdate() {
    const real = async (dir) => {
      try {
        const r = await exec("/bin/pwd", ["-P"], { cwd: dir, timeout: 3000 });
        return r && r.code === 0 ? String(r.stdout || "").trim() : "";
      } catch {
        return "";
      }
    };
    const home = appHome();
    const homeReal = await real(home);
    const dir = await real(`${home}/mods/office`);
    const linked = !!dir && dir !== `${homeReal}/mods/office`;
    const facts = linked ? await gatherFacts(exec, dir) : { linked: false };
    this.upd.plan = updatePlan({ ...facts, linked });
    this.upd.dir = facts.top || null;
    this.upd.state = this.upd.plan.ok ? "ready" : "refused";
  }

  // Update, confirmed: the checks again, then the pull and the install, each
  // run with argv and a timeout. The steps are kept in UPDATE_RUN_DOC, because
  // install.sh --reload restarts the office (resumeUpdate shows the rest).
  confirmUpdate(cx) {
    if (!cx || !this.upd || this.upd.state !== "ready") return;
    this.upd.state = "checking";
    cx.notify();
    cx.spawn(async (cx2) => {
      await this.planUpdate();
      if (this.upd.state !== "ready") return cx2.notify();
      const top = this.upd.dir;
      const [pullCmd, installCmd] = updateCommands(top, appHome());
      const out = (r) => [String(r?.stdout || "").trim(), String(r?.stderr || "").trim()].filter(Boolean).join("\n");
      const from = runningVersion();
      this.upd.state = "running";
      this.upd.from = from;
      setShared(UPDATE_RUN_DOC, { state: "pulling", from, at: Date.now() });
      cx2.notify();
      let r = null;
      try { r = await exec(pullCmd[0], pullCmd.slice(1), { timeout: 120000 }); } catch (e) { r = { code: 1, stdout: "", stderr: String(e && e.message || e) }; }
      this.upd.pull = out(r) || "(no output)";
      if (!r || r.code !== 0) return this.finishUpdate("failed", "git pull did not finish.", cx2);
      let to = null;
      try { to = modVersion(await readTextFile(`${top}/mods/office/mod.json`)); } catch { to = null; }
      this.upd.to = to;
      setShared(UPDATE_RUN_DOC, { state: "installing", from, to, pull: this.upd.pull, at: Date.now() });
      cx2.notify();
      try { r = await exec(installCmd[0], installCmd.slice(1), { timeout: 120000 }); } catch (e) { r = { code: 1, stdout: "", stderr: String(e && e.message || e) }; }
      this.upd.install = out(r) || "(no output)";
      if (!r || r.code !== 0) return this.finishUpdate("failed", "install.sh did not finish.", cx2);
      this.finishUpdate("done", null, cx2);
    });
  }

  finishUpdate(state, note, cx) {
    this.upd.state = state;
    this.upd.note = note;
    setShared(UPDATE_RUN_DOC, { state, from: this.upd.from || null, to: this.upd.to || null, pull: this.upd.pull, install: this.upd.install, note, at: Date.now(), shown: true });
    if (state === "done") setRunningVersion(this.upd.to || runningVersion());
    if (cx) cx.notify();
  }

  // The floor at start: an Update that was cut short by its own reload
  // (state "installing" a few minutes ago) is finished here, with what the
  // new code says its version is.
  resumeUpdate() {
    const run = shared(UPDATE_RUN_DOC);
    if (!run || typeof run !== "object" || run.shown || !Number.isFinite(run.at) || Date.now() - run.at > 10 * 60000) return;
    if (run.state === "installing") setShared(UPDATE_RUN_DOC, { ...run, state: "done", install: run.install || "install.sh --reload restarted the office before its output could be shown.", at: Date.now() });
    else if (run.state === "pulling") setShared(UPDATE_RUN_DOC, { ...run, state: "failed", note: "The office restarted during git pull. Check the checkout by hand.", at: Date.now() });
    this.openUpdate(true);
  }

  // Settings' two on/off switches. Not on the demo floor, which never sends.
  setSwitch(which, cx) {
    if (which === "send") {
      const on = shared(SEND_DOC) !== true;
      setShared(SEND_DOC, on);
      setShared("office.allowSend", sendAllowed(on, shared("office.demo") === true));
    } else if (which === "mcp") {
      setShared(MCP_DOC, !mcpOn(shared(MCP_DOC))); // true or false; unset was on
    } else if (which === "updates") {
      setShared(UPDATE_SWITCH_DOC, !checkOn(shared(UPDATE_SWITCH_DOC)));
    } else {
      setShared(ENFORCE_DOC, shared(ENFORCE_DOC) === "end" ? "show" : "end");
    }
    if (cx) cx.notify();
  }

  pickTheme(id) {
    setShared("office.theme", id);
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  // Reads the theme folders: the ones that ship with the mod and the person's
  // own in <app home>/office-themes. Cheap, so it runs at start, whenever the
  // picker opens, and every few seconds from the rail so an edited theme.json
  // shows up on its own.
  // lounge/conversations.json, read and checked (lounge.js), then played by
  // the floor (chatter.js). A bad entry is left out and the rest still play;
  // what is wrong goes to the log once. The file is the mod's own, so it is
  // read from this computer's app home, as the themes are.
  loadLounge(cx) {
    cx.spawn(async () => {
      let text = null;
      try { text = await readTextFile(`${appHome()}/mods/office/${LOUNGE_FILE}`); } catch { text = null; }
      const got = text === null ? { scripts: [], errors: [`${LOUNGE_FILE} could not be read`] } : readLounge(text);
      setScripts(got.scripts);
      if (got.errors.length) console.log(`office: lounge: ${got.errors.slice(0, 5).join("; ")}${got.errors.length > 5 ? ` (+${got.errors.length - 5} more)` : ""}`);
    });
  }

  findThemes(cx) {
    if (this.finding || !cx) return;
    this.finding = true;
    cx.spawn(async (cx2) => {
      let changed = false;
      try {
        const home = appHome();
        const found = [];
        for (const base of ["mods/office/themes", "office-themes"]) {
          let names = [];
          try {
            const listing = await exec("/bin/ls", ["-1", `${home}/${base}`], { timeout: 3000 });
            names = listing.code === 0 ? listing.stdout.split("\n").map((n) => n.trim()).filter(Boolean) : [];
          } catch {
            names = [];
          }
          for (const id of names) {
            let text = null;
            try { text = await readTextFile(`${home}/${base}/${id}/theme.json`); } catch { continue; }
            if (!text) continue;
            let raw = null;
            try { raw = JSON.parse(text); } catch { continue; }
            const spec = cleanTheme(raw, id, `${base}/${id}`);
            if (spec) found.push(spec);
          }
        }
        // Later folders win, so a person's theme can replace a shipped one.
        changed = registerThemes(found);
      } finally {
        this.finding = false;
        if (changed) cx2.notify();
      }
    });
  }

  // The rail's Team menu (drawTeam): + Hire and Standup, each closing it
  // first. A dropdown: it opens below the Team button, its left edge at the
  // button's and a small gap under it, over the terminal pane if need be;
  // with no room below (a very short window) it opens above the button
  // instead (dropdown.js). teamAt keeps the button's box from the press;
  // without one (keyboard), it opens at the pointer.
  // The demo script's Team menu (demo-steps.js open "team"): opened from the
  // rail, under its Team button as a press would (DEMO_TEAM_AT, the demo
  // rail's button in points at zoom 1), and closed when the step moves on.
  demoTeamMenu() {
    const want = demoOpen() === "team";
    if (want === !!this.demoTeamOpen) return;
    if (want) {
      const z = appZoom();
      let room = null;
      try { room = window.viewport_size().height; } catch { room = null; }
      this.teamAnchor = room ? { x: DEMO_TEAM_AT.x * z, y: room - DEMO_TEAM_AT.up * z, h: DEMO_TEAM_AT.h * z } : null;
      this.demoTeamOpen = this.openTeam() || true;
    } else {
      if (this.demoTeamOpen !== true) closeOverlay(this.demoTeamOpen);
      this.demoTeamOpen = null;
    }
  }

  teamAt(e) {
    const b = e?.bounds;
    if (b && [b.x, b.y, b.height].every(Number.isFinite)) { this.teamAnchor = { x: b.x, y: b.y, h: b.height }; return; }
    const pos = e?.position;
    const local = e?.local_position;
    this.teamAnchor = pos && local ? { x: pos.x - local.x, y: pos.y - local.y, h: 24 * K } : null;
  }

  // No height: the popup is as big as its three rows, in any theme and at any
  // zoom. menuHeight is only the estimate that decides below or above.
  // The tour (tour.js): a dialog in the middle of the window. Opened by itself
  // on first install and when TOUR_VERSION goes up (tourTick), and from Settings → Help (Show the
  // tour, tourFromSettings) and the office.tour command.
  openTour() {
    this.closePicker();
    // Opened counts as seen for this version, whichever way it closes.
    setShared(TOUR_ACT_DOC, { at: Date.now(), never: false });
    // Sized for the 480x300 picture at its own pixels, the text, the box and the buttons.
    openOverlay({ mod: "office", props: { role: "tour" }, kind: "dialog", width: TOUR_DIALOG.w, height: TOUR_DIALOG.h, frame: "none" });
  }

  // Floor copy, every tick: once the running version is known, what the tour
  // does at start (open or nothing), and what a closed tour
  // dialog left in TOUR_ACT_DOC (seen; "Don't show this again"), kept in the
  // floor's store. Quiet on the demo floor, in checks and in throwaway homes.
  tourTick() {
    if (this.role !== "floor" || demoOn() || checking()) return;
    const act = shared(TOUR_ACT_DOC);
    if (act && typeof act === "object" && act.at && act.at !== this.tourActSeen) {
      this.tourActSeen = act.at;
      writeJson(TOUR_STORE, tourDone(readJson(TOUR_STORE), { never: act.never === true }));
    }
    if (this.tourPlanned) return;
    this.tourPlanned = true;
    const plan = tourPlan(readJson(TOUR_STORE), { quiet: quietHome(appHome()) });
    writeJson(TOUR_STORE, plan.state);
    if (plan.open) this.openTour();
  }

  // Settings → Help → Show the tour: the tour opens and Settings closes
  // (openTour closes the popup it is called from, closePicker).
  tourFromSettings() {
    this.openTour();
  }

  // A tour dialog closing (Got it, Skip tour, or its own close): what the floor keeps.
  closeTour(never) {
    setShared(TOUR_ACT_DOC, { at: Date.now(), never: never === true });
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  openTeam() {
    let room = null;
    try { room = window.viewport_size().height; } catch { room = null; }
    const at = dropdownAt(this.teamAnchor, menuHeight(TEAM_ROWS, K, appZoom()), room) || "pointer";
    return openOverlay({ mod: "office", props: { role: "team" }, kind: "popup", width: 290, frame: "none", at });
  }

  teamHire(space) {
    this.closePicker();
    this.openHire(space);
  }

  teamRehire(space) {
    this.closePicker();
    this.openHire(space, "closed");
  }

  teamStandup() {
    this.closePicker();
    this.openStandup();
  }

  // A space from the menu: the floor and the graph show it alone. "All
  // spaces" (pickAllSpaces) draws every room, as before this menu had it.
  pickSpace(id) {
    setShared(SPACE_VIEW_DOC, ONE_SPACE);
    run("space.select", { id });
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  pickAllSpaces() {
    setShared(SPACE_VIEW_DOC, ALL_SPACES);
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  openStandup() {
    openOverlay({
      mod: "office",
      props: { role: "standup" },
      kind: "dialog",
      width: 440,
      height: 280,
      frame: "none",
    });
  }

  closeHire() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  hireAgentName() {
    const raw = this.agentNameInput ? String(this.agentNameInput.value() || "") : "";
    return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
  }

  // The Hire dialog's labels; ones that break the rule are left out (the
  // field's hint turns red while there are any).
  hireLabels() {
    return addLabels([], parseLabels(this.hireLabelsInput ? String(this.hireLabelsInput.value() || "") : "").labels);
  }

  // A hire's (or a re-hire's) pane showed up: give it the agent name and
  // labels it was hired with. False while its terminal is not there yet (try
  // again next tick).
  finishHire(paneId, pending) {
    const pane = paneById(paneId);
    if (pending.labels && pending.labels.length && !pane?.terminal) return false;
    if (pending.name) run("pane.rename", { pane: paneId, name: pending.name });
    if (pending.labels && pending.labels.length) {
      hc(["label", String(pane.terminal), labelArg(pending.labels)])
        .then((r) => !!r && r.code === 0, () => false)
        .then((ok) => {
          if (ok) return;
          // Not saved: the floor copy tries again (labels only, the name is
          // done) until the hire's 30 seconds are up, then says so.
          if (Date.now() - (pending.at || 0) < 30000) {
            setShared("office.hireNames", [...(shared("office.hireNames") || []), { ...pending, name: null }]);
          } else {
            this.note = `Could not save the new agent's labels: ${pending.labels.join(", ")}.`;
          }
        });
    }
    return true;
  }

  // Start a hire with tab.new, then give its pane the agent name and labels,
  // if any were typed (the card changes them later: Rename, + label).
  // tab.new does not say which pane it made, so the space's tabs are noted
  // first and the new one is found after. If it is not there yet, the floor
  // copy (which keeps ticking after this dialog closes) finishes it.
  hire(args, space, brief) {
    const name = this.hireAgentName();
    const tabs = (space?.tabs || []).map((t) => t.id);
    // Into another space than the selected one: no focus, so Herdr stays where
    // it is (the office never switches spaces on its own); the floor shows where it went.
    if (space && !space.active) args.focus = false;
    run("tab.new", args);
    if (space?.id && !demoOn()) setShared(LANDED_DOC, [...(Array.isArray(shared(LANDED_DOC)) ? shared(LANDED_DOC) : []), { space: space.id, tabs, at: Date.now() }]);
    if (brief && space?.id && !demoOn() && shared("office.allowSend") === true) {
      setShared("office.hireBriefs", [...(shared("office.hireBriefs") || []), { space: space.id, tabs, at: Date.now(), mcp: mcpOn(shared(MCP_DOC)) }]);
    }
    const labels = this.hireLabels();
    if ((!name && !labels.length) || !space?.id || demoOn()) return;
    const pending = { space: space.id, tabs, name, labels, at: Date.now() };
    const pane = newHirePane(spaces(), panes(), pending);
    if (!pane || !this.finishHire(pane, pending)) setShared("office.hireNames", [...(shared("office.hireNames") || []), pending]);
  }

  // Floor copy, every tick: once a hired agent is up and idle, send it the
  // Threads and helpers brief (brief.js), one time. Typing into an agent needs
  // the floor's `send` prop, so without it nothing is queued.
  sendBriefs() {
    const list = shared("office.hireBriefs");
    if (!Array.isArray(list) || !list.length) return;
    const now = Date.now();
    const left = [];
    for (const pending of list) {
      const pane = newHirePane(spaces(), panes(), pending);
      const terminal = pane ? (paneById(pane) || {}).terminal : null;
      const agent = terminal ? agentOf(terminal) : null;
      const term = terminal ? termOf(terminal) : null;
      // Decided now, not at hire time: an agent that connected to the office MCP
      // server (office.mcp, any CLI, such as Kiro with its global entry) is not typed the brief.
      const act = briefAction(pending, now, terminal ? { terminal, status: agent ? agent.status : null, labels: term ? term.labels : null } : null);
      if (act.do === "wait") left.push(act.idleAt ? { ...pending, idleAt: act.idleAt } : pending);
      else if (act.do === "skip") hc(["label", String(act.terminal), `${BRIEFED_LABEL}=${Date.now()}`]).catch(() => {});
      else if (act.do === "send") this.sendBrief(act.terminal, pending.mcp === true);
    }
    setShared("office.hireBriefs", left);
  }

  // Floor copy, every tick: the settings programs outside the app need (the
  // MCP server, office-say), mirrored into the core document office.settings
  // (settingsdoc.js), once at start and again when any of them changes. Herdr
  // keeps shared values in the app home, where they cannot see them.
  mirrorSettings() {
    if (demoOn() || this.settingsBusy) return;
    // Each desk's floor name (pane name, else its cast name), for team thread topics.
    const names = Object.fromEntries(this.peopleNow().map((person) => [person.address, person.name]));
    const value = settingsValue((name) => shared(name), cardGrants(), names);
    const text = JSON.stringify(value);
    if (text === this.settingsSent) return;
    this.settingsBusy = true;
    const call = async (method, params) => {
      const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
      const r = await exec("sh", ["-c", 'printf "%s\\n" "$1" | hc connect', "office-settings", line], { timeout: 8000 });
      for (const row of String(r.stdout || "").split("\n")) {
        try {
          const msg = JSON.parse(row);
          if (msg && msg.id === 1) return msg;
        } catch {
          /* not a reply line */
        }
      }
      return null;
    };
    (async () => {
      for (let i = 0; i < 3; i += 1) {
        const got = await call("doc.get", { name: SETTINGS_DOC });
        const set = await call("doc.set", { name: SETTINGS_DOC, value, version: got?.result?.version ?? 0 });
        if (set && !set.error) {
          this.settingsSent = text;
          return;
        }
      }
    })().catch(() => {}).finally(() => {
      this.settingsBusy = false;
    });
  }

  // ---- Office tools on other machines (remote.js) ------------------------
  //
  // Floor copy, every tick: for each machine Herdr has ready, ask it for
  // Node.js (again every ten minutes, and when it comes back), then copy the
  // office-say files there when they are missing or changed. What each machine
  // said is kept in the shared value REMOTES_DOC, for the floor's notice, the
  // cards and the Hire screen. Never on the demo floor or under herdr-app check.
  setRemote(name, patch) {
    const all = shared(REMOTES_DOC);
    const next = { ...(all && typeof all === "object" ? all : {}) };
    next[name] = { ...(next[name] || {}), ...patch };
    setShared(REMOTES_DOC, next);
    return next[name];
  }

  // The files' stamp (version and a hash of their text), read once per start.
  remoteOffice() {
    if (demoOn() || checking()) return;
    let list = [];
    try {
      list = machines() || [];
    } catch {
      list = [];
    }
    const now = Date.now();
    const all = shared(REMOTES_DOC) || {};
    this.remoteBusy = this.remoteBusy || new Set();
    for (const m of list) {
      if (!m || !m.name) continue;
      const name = m.name;
      const st = all[name] || null;
      if (m.layout !== "ready") {
        if (!st || st.wasReady !== false) this.setRemote(name, { wasReady: false });
        continue;
      }
      if (this.remoteBusy.has(name)) continue;
      if (probeDue(st, now, true)) {
        this.remoteBusy.add(name);
        this.probeNode(name).finally(() => this.remoteBusy.delete(name));
      } else if (st && st.node && st.node.state === "ok" && this.installDue(st, now)) {
        this.remoteBusy.add(name);
        this.installRemote(name, st).finally(() => this.remoteBusy.delete(name));
      } else if (st && st.install && st.install.state === "ok") {
        // Installed: the agents that machine has (for helper_hire there), then its settings.
        if (!st.catalogAt || now - st.catalogAt > PROBE_MS) {
          this.remoteBusy.add(name);
          knownAgents({ on: name })
            .then((list) => { if (Array.isArray(list)) this.setRemote(name, { catalog: list, catalogAt: Date.now() }); })
            .catch(() => this.setRemote(name, { catalogAt: Date.now() }))
            .finally(() => this.remoteBusy.delete(name));
        } else if (this.mirrorDue(name, st)) {
          this.remoteBusy.add(name);
          this.mirrorRemote(name).finally(() => this.remoteBusy.delete(name));
        }
      }
    }
  }

  async probeNode(name) {
    try {
      const r = await exec("sh", ["-c", NODE_PROBE], { on: name, timeout: 30000 });
      const probe = parseProbe(r && r.stdout);
      const node = { ...pickNode(probe), at: Date.now() };
      this.setRemote(name, { node, home: probe.home, data: probe.data, wasReady: true });
    } catch (e) {
      this.setRemote(name, { node: { state: "error", note: String((e && e.message) || e).slice(0, 120), at: Date.now() }, wasReady: true });
    }
  }

  // One request to a core: this computer's, or a machine's with `on` in params.
  async coreCall(method, params) {
    const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    const r = await exec("sh", ["-c", 'printf "%s\\n" "$1" | hc connect', "office-core", line], { timeout: 8000 });
    for (const row of String(r.stdout || "").split("\n")) {
      try {
        const msg = JSON.parse(row);
        if (msg && msg.id === 1) return msg;
      } catch {
        /* not a reply line */
      }
    }
    return null;
  }

  // office.settings in a machine's own core, with only what that machine
  // needs (settingsdoc.js machineSettings): written when it changes, and again
  // after each probe (the core may have been reset).
  remoteSettings(name) {
    const st = (shared(REMOTES_DOC) || {})[name] || {};
    const names = Object.fromEntries(this.peopleNow().map((person) => [person.address, person.name]));
    return machineSettings(settingsValue((n) => shared(n), cardGrants(), names), name, st.catalog || [], st.install && st.install.home ? sayPath(st.install.home) : null);
  }

  mirrorDue(name, st) {
    this.remoteSent = this.remoteSent || {};
    const sent = this.remoteSent[name];
    if (!sent || (st.node && sent.at < st.node.at)) return true;
    return sent.text !== JSON.stringify(this.remoteSettings(name));
  }

  async mirrorRemote(name) {
    const value = this.remoteSettings(name);
    for (let i = 0; i < 3; i += 1) {
      const got = await this.coreCall("doc.get", { name: SETTINGS_DOC, on: name });
      if (!got || got.error) return;
      const set = await this.coreCall("doc.set", { name: SETTINGS_DOC, on: name, value, version: got.result?.version ?? 0 });
      if (set && !set.error) {
        this.remoteSent[name] = { text: JSON.stringify(value), at: Date.now() };
        return;
      }
    }
  }

  // The copy is looked at again every VERIFY_MS (office-say remote-copy then
  // copies only when the files on disk changed or one is missing there), when
  // the node changed, after each probe, and after a failure once RETRY_MS has gone by.
  installDue(st, now) {
    const i = st.install;
    if (!i || i.node !== st.node.path) return true;
    if (i.state === "error") return now - (i.at || 0) > RETRY_MS;
    return (i.at || 0) < (st.node.at || 0) || now - (i.at || 0) > VERIFY_MS;
  }

  // The copy itself is office-say's (mcp/remote-copy.mjs), read from disk each
  // time: the files to copy come from the files, never from this running code,
  // which may be older than them (a git pull before the office reloads). It
  // copies into a staging folder, checks it there and only then switches.
  async installRemote(name, st) {
    try {
      if (!st.data) throw new Error("no home folder");
      const root = remoteRoot(st.data);
      const r = await exec("sh", [sayPath(appHome()), "remote-copy", name, st.node.path, root], { timeout: 300000 });
      let got = null;
      try {
        got = JSON.parse(String((r && r.stdout) || "").trim().split("\n").pop() || "null");
      } catch {
        got = null;
      }
      if (!got) throw new Error(String((r && (r.stderr || r.stdout)) || "office-say remote-copy gave no answer").trim().split("\n").pop().slice(0, 120));
      if (got.state !== "ok") throw Object.assign(new Error(String(got.error || "the copy failed").slice(0, 160)), { stamp: got.stamp });
      // It was there and was gone (a new core under the same name, a cleaned
      // home): it is copied again, and the machine is asked for its node again,
      // since that may differ now (a different node is copied for next time).
      const was = st.install;
      if (got.had === "none" && was && was.state === "ok" && was.stamp === got.stamp) this.setRemote(name, { node: { ...st.node, at: 0 } });
      this.setRemote(name, { install: { state: "ok", version: got.version, stamp: got.stamp, node: st.node.path, root, home: remoteHome(root, got.version), say: stableSay(root), at: Date.now() } });
    } catch (e) {
      this.setRemote(name, { install: { state: "error", error: String((e && e.message) || e).slice(0, 160), stamp: (e && e.stamp) || null, node: st.node.path, at: Date.now() } });
    }
  }

  // Agents run the office-say launcher by its path, so it has to be
  // executable. A copy that lost the bit (a zip download, a copy that drops
  // modes, a commit made through an API) gets it back once per start.
  launcherExecutable() {
    if (demoOn()) return;
    exec("chmod", ["755", sayPath(appHome())], { timeout: 5000 }).catch(() => {});
  }

  // The brief, then the office.briefed label once it was typed, so the card
  // says the agent was told and office-say does not tell it again.
  // `mcp`: Office MCP for new hires was on at the hire, so the brief names the thread_ tools.
  async sendBrief(address, mcp = false) {
    try {
      // On another machine the brief names the office's copy there; without one in place, none is typed.
      const machine = spaceMachine(address);
      const install = machine ? this.remoteInstall(machine) : null;
      if (machine && !install) return;
      const t = terminals().find((x) => x.address === address);
      const thread = reportThreadOf(t && t.labels);
      const r = await deliver((a) => hc(a), address, briefText(sayPath(install ? install.home : appHome()), { mcp, thread }) + "\n", true);
      if (r.ok) await hc(["label", String(address), `${BRIEFED_LABEL}=${Date.now()}`]);
    } catch {
      // Not sent: the card keeps saying "not checked".
    }
  }

  // Is this terminal connected to the office MCP server (office.mcp, steering.js)?
  hasMcp(address) {
    const t = termOf(address);
    return !!(t && t.labels && t.labels[MCP_LABEL]);
  }

  // The card's threads line (steering.js threadsWarning): null when this desk
  // can use Threads (the office tools, or office-say check passed), else what
  // it says. The demo floor's made-up desks all can.
  threadsWarningOf(address) {
    if (demoOn()) return null;
    const t = termOf(address);
    return threadsWarning(t && t.labels, Date.now());
  }

  // The card's Fix key: type the check into the desk, by office-say's full
  // path on its machine (as sendBrief does). Asked again here, not only when
  // the key was drawn: never into a desk that needs you or is not idle, and
  // only with sending on.
  fixThreads(address, cx = null) {
    const person = this.personOf(address);
    const machine = spaceMachine(address);
    const install = machine ? this.remoteInstall(machine) : null;
    const key = fixKey({ status: person ? person.status : null, allowSend: shared("office.allowSend") === true, tools: !machine || !!install });
    if (demoOn() || !key || !key.on) {
      if (key && !key.on) this.note = key.tip;
      if (cx) cx.notify();
      return;
    }
    const text = fixText(sayPath(install ? install.home : appHome())) + "\n";
    (async () => {
      const r = await deliver((a) => hc(a), address, text, shared("office.allowSend") === true);
      this.note = r.ok ? "Asked it to check Threads." : "Could not type the check.";
      if (cx) cx.notify();
    })();
  }

  // ---- Schedules (schedule.js) -------------------------------------------
  //
  // Floor copy, every tick (2 s): step the list and type the prompts that are
  // due into their desks, once each desk is idle. Only while Herdr shows the
  // office: nothing runs while the app is closed, and nothing is caught up.
  // Never on the demo floor, which types into nobody.

  // Every desk the office draws (agents and plain terminals with a pane), as
  // schedule.js reads them: address, when its terminal was made, the name the
  // floor shows, its machine, status and whether a shell is idle at its prompt.
  // Always Herdr's own desks, never the demo floor's made-up ones: the panel
  // also opens from the demo floor, and a schedule must not be saved against
  // a desk that does not exist. On the demo floor the office's cast names are
  // the demo's, so a desk nobody renamed is listed by its address there.
  scheduleDesks() {
    const demo = demoOn();
    const [liveAgents, livePanes, liveSpaces] = [herdrApi.agents(), herdrApi.panes(), herdrApi.spaces()];
    const terms = new Map(herdrApi.terminals().filter((t) => t && t.address).map((t) => [t.address, t]));
    const paneOf = new Map(livePanes.filter((p) => p && p.terminal).map((p) => [p.terminal, p]));
    const spaceOf = new Map(liveSpaces.map((sp) => [sp.id, sp]));
    const casts = demo ? null : (this.role === "floor" ? this.casts : shared("office.cast")) || {};
    return withShells(liveAgents, livePanes, liveSpaces).map((a) => {
      const pane = paneOf.get(a.address);
      const t = terms.get(a.address);
      const created = Number(t?.created_ms);
      return {
        address: a.address,
        created: Number.isFinite(created) && created > 0 ? created : null,
        name: casts ? personName(a, pane, castByIndex(casts[a.address])) : personName(a, pane, { name: a.address }),
        machine: spaceOf.get(a.space)?.machine ?? null,
        space: spaceOf.get(a.space)?.name || a.space_name || "",
        status: a.status === "shell" ? "shell" : officeStatus(a.status),
        shell: a.status === "shell" && (pane?.program?.shell === true || a.program?.shell === true),
      };
    });
  }

  runSchedules(cx) {
    if (demoOn() || checking() || this.schedSending) return;
    const raw = shared(SCHEDULES_DOC);
    if (raw === undefined || raw === null || foreignVersion(raw)) return;
    const now = Date.now();
    // A machine whose layout is still loading (or offline) keeps its runs
    // waiting rather than calling its desks gone; so does this computer until
    // its own layout is read. Another machine no longer listed at all is gone.
    const states = new Map((machines() || []).map((m) => [m ? m.name ?? null : null, m ? m.layout : null]));
    const ready = (machine) => {
      const key = machine ?? null;
      if (key !== null && !states.has(key)) return true;
      return states.get(key) === "ready";
    };
    // The first ticks after a start: Herdr's lists are still filling in.
    if (this.ticks < 2) return;
    const first = !this.schedStarted;
    this.schedStarted = true;
    const step = stepSchedules(raw, now, this.scheduleDesks(), { ready, first: first && closedSince(raw, now) });
    if (step.changed) setShared(SCHEDULES_DOC, step.doc);
    if (!step.sends.length || !cx) return;
    this.schedSending = true;
    cx.spawn(async (cx2) => {
      try {
        for (const send of step.sends) {
          let ok = false;
          try {
            ok = (await deliver((a) => hc(a), send.address, send.text, true)).ok;
          } catch {
            ok = false;
          }
          if (!ok) setShared(SCHEDULES_DOC, markFailed(shared(SCHEDULES_DOC), send.id, Date.now()));
        }
      } finally {
        this.schedSending = false;
      }
      cx2.notify();
    });
  }

  // The header's ⏰: the Schedules panel (drawSchedules), a dialog with the
  // list, and the form for a new or changed schedule.
  openSchedules() {
    openOverlay({ mod: "office", props: { role: "schedules" }, kind: "dialog", width: 640, height: 560, frame: "none" });
  }

  startSchedules(cx) {
    this.schedForm = null;
    this.schedNote = null;
    this.schedDelete = null;
    this.schedPrompt = TextareaState.new({ placeholder: "what to tell the desk", rows: 4 });
    this.schedPrompt.set_auto_grow(4, 8);
    const changed = (_e, cx2) => { this.schedNote = null; cx2.notify(); };
    this.schedEvery = InputState.new({ placeholder: "30" });
    this.schedMinute = InputState.new({ placeholder: ":00" });
    this.schedTime = InputState.new({ placeholder: "9:00" });
    this.schedCron = InputState.new({ placeholder: "0 9 * * 1-5" });
    for (const input of [this.schedEvery, this.schedMinute, this.schedTime, this.schedCron, this.schedPrompt]) input.on("change", changed);
  }

  schedules() {
    return cleanSchedules(shared(SCHEDULES_DOC));
  }

  saveSchedules(doc, cx) {
    if (foreignVersion(shared(SCHEDULES_DOC))) {
      this.schedNote = "These schedules were saved by a newer office; update it to change them.";
    } else {
      setShared(SCHEDULES_DOC, doc);
    }
    if (cx) cx.notify();
  }

  // The form's state: { id (null for new), target, kind, day }. The boxes
  // hold the rest (every, minute, time, cron, prompt).
  newSchedule(cx) {
    const desks = this.scheduleDesks();
    const here = focused()?.terminal;
    const pick = desks.find((d) => d.address === here) || desks[0] || null;
    this.fillScheduleForm(null, pick ? { address: pick.address, created: pick.created, name: pick.name, machine: pick.machine } : null, { kind: "weekdays", hour: 9, minute: 0 }, "");
    if (cx) cx.notify();
  }

  editSchedule(id, cx) {
    const s = this.schedules().list.find((x) => x.id === id);
    if (!s) return;
    this.fillScheduleForm(s.id, s.target, s.spec, s.prompt);
    if (cx) cx.notify();
  }

  fillScheduleForm(id, target, spec, prompt) {
    const f = formFromSpec(spec);
    this.schedForm = { id, target, kind: f.kind, day: f.day };
    this.schedEvery.set_value(f.every);
    this.schedMinute.set_value(f.minute);
    this.schedTime.set_value(f.time);
    this.schedCron.set_value(f.cron);
    this.schedPrompt.set_value(prompt || "");
    this.schedNote = null;
    this.schedDelete = null;
  }

  // What the form's boxes say now: { spec } or { error } (schedule.js).
  scheduleFormSpec() {
    const f = this.schedForm;
    if (!f) return { error: "" };
    return specFromForm({
      kind: f.kind,
      day: f.day,
      every: this.schedEvery.value(),
      minute: this.schedMinute.value(),
      time: this.schedTime.value(),
      cron: this.schedCron.value(),
    });
  }

  setScheduleField(key, value, cx) {
    if (!this.schedForm) return;
    this.schedForm = { ...this.schedForm, [key]: value };
    this.schedNote = null;
    if (cx) cx.notify();
  }

  pickScheduleTarget(desk, cx) {
    this.setScheduleField("target", { address: desk.address, created: desk.created, name: desk.name, machine: desk.machine }, cx);
  }

  saveScheduleForm(cx) {
    const f = this.schedForm;
    if (!f) return;
    const got = this.scheduleFormSpec();
    const prompt = cleanPrompt(this.schedPrompt.value());
    if (!f.target) this.schedNote = "Pick the desk to send to.";
    else if (got.error) this.schedNote = got.error;
    else if (!prompt) this.schedNote = "Type the prompt to send.";
    if (this.schedNote) { if (cx) cx.notify(); return; }
    const now = Date.now();
    const id = f.id || newScheduleId(now, Math.random());
    const doc = withSchedule(shared(SCHEDULES_DOC), { id, target: f.target, prompt, spec: got.spec }, now);
    if (!doc.list.some((s) => s.id === id)) {
      this.schedNote = "Could not save: the list is full (50).";
      if (cx) cx.notify();
      return;
    }
    this.schedForm = null;
    this.saveSchedules(doc, cx);
  }

  cancelScheduleForm(cx) {
    this.schedForm = null;
    this.schedNote = null;
    if (cx) cx.notify();
  }

  toggleSchedule(id, cx) { this.saveSchedules(toggled(shared(SCHEDULES_DOC), id), cx); }
  runScheduleNow(id, cx) { this.saveSchedules(runNow(shared(SCHEDULES_DOC), id, Date.now()), cx); }
  togglePauseAll(cx) { this.saveSchedules(pausedAll(shared(SCHEDULES_DOC), !this.schedules().paused), cx); }

  // Delete takes two presses on the same row.
  deleteSchedule(id, cx) {
    if (this.schedDelete !== id) {
      this.schedDelete = id;
      if (cx) cx.notify();
      return;
    }
    this.schedDelete = null;
    this.saveSchedules(withoutSchedule(shared(SCHEDULES_DOC), id), cx);
  }

  // Floor copy, every tick: name the hires that have shown up since; give up
  // on one after 30 seconds (the tab failed to start or was closed).
  nameHires() {
    const list = shared("office.hireNames");
    if (!Array.isArray(list) || !list.length) return;
    const now = Date.now();
    const left = [];
    for (const pending of list) {
      const pane = newHirePane(spaces(), panes(), pending);
      const done = !!pane && this.finishHire(pane, pending);
      if (!done && now - (pending.at || 0) < 30000) left.push(pending);
    }
    setShared("office.hireNames", left);
  }

  // ---- Re-hire closed agents (src/rehire.js) ----
  // The closed list lives in the floor's local storage, one list per machine;
  // the newest 200 of all of them are shared (office.closed) for the Closed
  // tab, with the counts Team ▾ shows (office.closedCount).
  closedStore() {
    if (!this.closed) {
      const saved = readJson(CLOSED_STORE);
      this.closed = withSince(pruneStore(saved, Date.now()), Date.now());
      // The first run of this version: the list starts now (the Closed tab says so).
      if (!saved || !Number.isFinite(saved.since)) writeJson(CLOSED_STORE, this.closed);
    }
    return this.closed;
  }

  saveClosed(store) {
    this.closed = withSince(store, (this.closed && this.closed.since) || Date.now());
    writeJson(CLOSED_STORE, this.closed);
    this.publishClosed();
  }

  publishClosed() {
    const store = this.closedStore();
    const list = Object.values(store.machines).flat().sort((a, b) => b.finished - a.finished).slice(0, 200);
    const busy = (this.rehiring || []).map((j) => j.id);
    setShared("office.closed", { list, busy, note: this.rehireNote || null, since: store.since ?? null });
    setShared(CLOSED_DOC, { ...closedCounts(store), at: Date.now() });
  }

  // The office ends this terminal itself (End helper, enforcement, Exit, a
  // re-hire's retry): label it so it is never listed as closed.
  markEnded(address) {
    if (!this.officeEnded) this.officeEnded = new Set();
    this.officeEnded.add(String(address));
    hc(["label", String(address), `${ENDED_LABEL}=1`]).catch(() => {});
  }

  // Floor copy, every other tick: what every live agent looks like now (desks
  // and helpers, on every machine), and which ones are no longer live.
  watchClosed(cx) {
    if (checking() || demoOn()) return;
    const now = Date.now();
    if (!this.seenAgents) {
      this.seenAgents = new Map();
      this.goneAgents = new Map();
    }
    const catalog = cachedCatalog() || [];
    const live = new Set();
    const onPane = new Set();
    for (const pane of panes()) if (pane && pane.terminal) onPane.add(pane.terminal);
    for (const person of this.peopleNow()) {
      if (!person.programKey || person.programKey === "shell" || person.status === "shell") continue;
      const term = termOf(person.address);
      if (!term || (term.state && term.state !== "live")) continue;
      live.add(person.address);
      this.seenAgents.set(person.address, { rec: deskRecord(person, term, (this.casts || {})[person.address], this.claimArgv && this.claimArgv.get(person.address)), pane: true });
    }
    for (const t of terminals()) {
      if (!t || !t.parent || onPane.has(t.address) || (t.state && t.state !== "live")) continue;
      const agent = agentFor(catalog, [t.agent, ...((t.foreground && t.foreground.argv) || []), ...(Array.isArray(t.argv) ? t.argv : [])]);
      if (!agent) continue;
      live.add(t.address);
      const i = String(t.address).lastIndexOf("/");
      this.seenAgents.set(t.address, { rec: helperRecord(t, { machine: i > 0 ? t.address.slice(0, i) : null, agentKey: agent.key, agentName: agent.name, known: this.claimArgv && this.claimArgv.get(t.address) }) });
    }
    for (const [address, seen] of this.seenAgents) {
      if (live.has(address)) this.goneAgents.delete(address);
      else if (!this.goneAgents.has(address)) this.goneAgents.set(address, { at: now, seen, paneGone: !onPane.has(address) });
    }
    this.confirmGone(cx);
  }

  // A few seconds after an agent went: hc get says how it ended. Leads first,
  // so a helper that closed with its lead finds the lead's entry.
  confirmGone(cx) {
    if (this.confirming || !this.goneAgents.size) return;
    const now = Date.now();
    const due = [...this.goneAgents.entries()].filter(([, g]) => now - g.at >= GONE_WAIT_MS)
      .sort((a, b) => (a[1].seen.rec.parent ? 1 : 0) - (b[1].seen.rec.parent ? 1 : 0)).slice(0, 16);
    if (!due.length) return;
    this.confirming = true;
    cx.spawn(async (cx2) => {
      let store = this.closedStore();
      let changed = false;
      try {
        for (const [address, g] of due) {
          let fin = null;
          let missing = false;
          try {
            const r = await hc(["get", address, "--json"]);
            if (r && r.code === 0) fin = JSON.parse(r.stdout || "null");
            else missing = !!r && /not_found/.test(String(r.stderr || r.stdout || ""));
          } catch {
            fin = null;
          }
          // A machine that can't be asked: try again, for an hour.
          if (!fin && !missing) {
            if (now - g.at > 3600000) this.forgetSeen(address);
            continue;
          }
          if (fin && fin.state === "live") {
            this.goneAgents.delete(address);
            // Its agent quit and the terminal lives on as a shell (kiro-cli
            // typed at a prompt, then /quit): listed as quit, once. Its session
            // label goes, so a Kiro started there next is told apart.
            if (g.seen.pane && this.isShellDesk(address)) {
              this.forgetSeen(address);
              const rec = { ...g.seen.rec, session: sessionOf({ labels: fin.labels, argv: g.seen.rec.argv }) || g.seen.rec.session };
              store = addEntry(store, quitEntry(rec, Date.now()), Date.now());
              changed = true;
              if (fin.labels && fin.labels[SESSION_LABEL]) hc(["label", address, `${SESSION_LABEL}=`]).catch(() => {});
              if (this.claimArgv) this.claimArgv.delete(address);
              if (this.claimTries) this.claimTries.delete(address);
            }
            continue;
          }
          this.forgetSeen(address);
          if (!fin || (this.officeEnded && this.officeEnded.has(address)) || !keepClosed(fin)) continue;
          const rec = { ...g.seen.rec };
          if (Array.isArray(fin.argv) && fin.argv.length) rec.argv = programArgv(fin.argv);
          if (fin.cwd) rec.cwd = String(fin.cwd);
          rec.labels = { ...rec.labels, ...officeLabels(fin.labels) };
          rec.session = sessionOf({ labels: fin.labels, argv: rec.argv }) || rec.session;
          if (rec.parent) {
            const with_ = attachHelper(store, rec, fin);
            if (with_) {
              store = with_;
              changed = true;
              continue;
            }
          }
          store = addEntry(store, closedEntry(rec, fin, closeWhy(fin, { paneGone: g.paneGone })), Date.now());
          changed = true;
        }
      } finally {
        this.confirming = false;
      }
      if (changed) this.saveClosed(store);
      cx2.notify();
    });
  }

  // Floor copy, every tick: a hire the dialog started has a pane now: mark it.
  takeLanded() {
    const list = shared(LANDED_DOC);
    if (!Array.isArray(list) || !list.length) return;
    const left = [];
    for (const p of list) {
      const pane = newHirePane(spaces(), panes(), p);
      const terminal = pane ? (paneById(pane) || {}).terminal : null;
      if (terminal) this.markLanded(terminal, p.space);
      else if (Date.now() - (p.at || 0) < 30000) left.push(p);
    }
    setShared(LANDED_DOC, left);
  }

  // A new desk landed in `space`: highlight it, or, with one space shown and
  // this one not it, a note that shows that space when clicked (hireinto.js).
  markLanded(address, space) {
    const shown = shownSpace(spaces(), shared(SPACE_VIEW_DOC), archivedIds(shared("office.archive")));
    const what = afterLanding(space, { view: shared(SPACE_VIEW_DOC), shown, spaces: spaces() });
    if (what.highlight) this.landed = { address, until: Date.now() + LANDED_MS };
    if (what.note) notify({ title: what.note.title, body: what.note.body, level: "info", timeout: 8000, action: { name: "space.select", args: { id: what.note.space } } });
  }

  // A desk whose pane shows a plain shell now (its agent quit).
  isShellDesk(address) {
    const p = this.peopleNow().find((x) => x.address === address);
    return !!p && (p.programKey === "shell" || p.status === "shell" || !p.programKey);
  }

  forgetSeen(address) {
    this.goneAgents.delete(address);
    this.seenAgents.delete(address);
  }

  // Floor copy, every 20 seconds: a live Kiro the office did not start has no
  // session recorded yet; ask office-say there to claim one (kiro-session.mjs),
  // which only does so when nothing else could be it. A few tries each, as
  // its title can settle it once it has had a turn.
  captureKiro(cx) {
    if (this.claiming || checking() || demoOn() || !this.seenAgents) return;
    const now = Date.now();
    if (!this.claimTries) this.claimTries = new Map();
    const want = [];
    for (const [address, seen] of this.seenAgents) {
      const rec = seen.rec;
      if (rec.agent !== "kiro" || rec.session || (this.goneAgents && this.goneAgents.has(address))) continue;
      const tries = this.claimTries.get(address) || { n: 0, next: 0 };
      if (tries.n >= 40 || now < tries.next) continue;
      want.push(address);
    }
    if (!want.length) return;
    this.claiming = true;
    cx.spawn(async () => {
      try {
        for (const address of want.slice(0, 3)) {
          const i = address.lastIndexOf("/");
          const machine = i > 0 ? address.slice(0, i) : null;
          const install = machine ? this.remoteInstall(machine) : null;
          const tries = this.claimTries.get(address) || { n: 0 };
          // Soon at first (Kiro writes its session a few seconds after it starts,
          // and a quick /quit must still find it), then every 30 seconds.
          this.claimTries.set(address, { n: tries.n + 1, next: Date.now() + (tries.n < 15 ? 4000 : 30000) });
          if (machine && !install) continue;
          try {
            const r = await exec("sh", [sayPath(machine ? install.home : appHome()), "kiro-claim", machine ? address.slice(i + 1) : address], { on: machine || undefined, timeout: 60000 });
            const got = JSON.parse(String((r && r.stdout) || "").trim().split("\n").pop() || "null");
            if (got && Array.isArray(got.argv)) {
              if (!this.claimArgv) this.claimArgv = new Map();
              this.claimArgv.set(address, got.argv.map(String));
            }
            if (got && got.id) this.claimTries.set(address, { n: 99, next: Infinity });
          } catch {
            /* tried again later */
          }
        }
      } finally {
        this.claiming = false;
      }
    });
  }

  // Floor copy, every minute: is each entry's folder still there? A row whose
  // folder is gone says so (rowState); Kiro can come back in another folder.
  checkClosedFolders(cx) {
    if (this.folderChecking || checking() || demoOn()) return;
    const list = Object.values(this.closedStore().machines).flat().slice(0, 24);
    if (!list.length) return;
    this.folderChecking = true;
    cx.spawn(async (cx2) => {
      let store = this.closedStore();
      let changed = false;
      try {
        const up = new Set((machines() || []).filter((m) => m && m.name && m.layout === "ready").map((m) => m.name));
        for (const e of list) {
          if (!e.cwd || (e.machine && !up.has(e.machine))) continue;
          const st = await this.folderCheck(e.cwd, e.machine);
          if (st === "unknown") continue;
          const gone = st !== "dir";
          if (!!e.folderGone !== gone) {
            store = updateEntry(store, e.id, { folderGone: gone });
            changed = true;
          }
        }
      } finally {
        this.folderChecking = false;
      }
      if (changed) this.saveClosed(store);
      cx2.notify();
    });
  }

  offlineMachines() {
    const up = new Set((machines() || []).filter((m) => m && m.name && m.layout === "ready").map((m) => m.name));
    const all = new Set(Object.values(this.closedStore().machines).flat().map((e) => e.machine).filter(Boolean));
    return new Set([...all].filter((m) => !up.has(m)));
  }

  // The Closed tab's buttons come here as office.rehire requests (the dialog
  // closes at once; the floor keeps going).
  takeRehires(cx) {
    const asked = shared(REHIRE_DOC);
    if (!Array.isArray(asked) || !asked.length || demoOn()) return;
    setShared(REHIRE_DOC, []);
    for (const req of asked) {
      if (!req || typeof req.id !== "string") continue;
      if (req.op === "forget") {
        this.saveClosed(forgetEntry(this.closedStore(), req.id));
        continue;
      }
      if (req.op === "forget-all") {
        this.saveClosed({ machines: {} });
        continue;
      }
      const entry = findEntry(this.closedStore(), req.id);
      if (!entry) continue;
      if (req.op === "fresh") this.hireFresh(entry, req.space || null);
      else this.startRehire(entry, req, cx);
    }
  }

  rehireState(entry) {
    const folders = new Map();
    if (entry.folderGone) folders.set(`${entry.machine || ""}\n${entry.cwd}`, "missing");
    return rowState(entry, { now: Date.now(), live: liveSessions(terminals()), offline: this.offlineMachines(), folders, busy: new Set((this.rehiring || []).map((j) => j.id)), shells: this.shellDesks() });
  }

  // Desks that show a plain shell now.
  shellDesks() {
    return new Set(this.peopleNow().filter((p) => p.programKey === "shell" || p.status === "shell" || !p.programKey).map((p) => p.address));
  }

  startRehire(entry, req, cx) {
    const state = this.rehireState(entry);
    if (state.action === "goto") {
      this.focusAgent(state.address, cx);
      return;
    }
    if (state.action !== "rehire") {
      this.rehireNote = state.why;
      this.publishClosed();
      return;
    }
    // Back in the shell it quit to: the resume command is typed there.
    if (req.here && state.here) {
      const line = resumeLine(resumeArgv(entry.argv, entry.session));
      hc(["send", entry.address, line]).catch(() => {});
      this.focusAgent(entry.address, cx);
      this.rehireNote = `${entry.name} is resuming in its tab.`;
      this.saveClosed(forgetEntry(this.closedStore(), entry.id));
      return;
    }
    const skip = new Set(Array.isArray(req.skip) ? req.skip : []);
    const helpers = req.alone ? [] : resumableHelpers(entry).filter((h) => !skip.has(h.address));
    if (!this.rehiring) this.rehiring = [];
    this.rehiring.push({ id: entry.id, entry, helpers, into: req.space || null, step: "folder", at: Date.now(), next: 0, pairs: [] });
    this.rehireNote = null;
    this.publishClosed();
  }

  // The space a re-hire goes back to: its own, else the one shown (on the same machine).
  rehireSpace(entry, picked = null) {
    const t = rehireTarget(entry, { picked, spaces: spaces(), hidden: archivedIds(shared("office.archive")) });
    return spaces().find((sp) => sp.id === t.space) || null;
  }

  finishRehire(job, note, failed = null) {
    this.rehiring = (this.rehiring || []).filter((j) => j !== job);
    let store = this.closedStore();
    store = failed ? updateEntry(store, job.id, { failed }) : forgetEntry(store, job.id);
    // Helpers left out of a re-hire that worked stay in the list, each as a
    // helper of the new lead, so they can still come back under it.
    if (!failed && job.address && job.step === "threads") {
      const started = new Set(job.pairs.map((p) => p.old));
      for (const h of job.entry.helpers || []) {
        if (started.has(h.address)) continue;
        store = addEntry(store, { ...h, parent: job.address, parentName: job.entry.name, tab: null, space: job.entry.space, spaceName: job.entry.spaceName, tabName: job.entry.tabName, id: `${h.machine || ""}|${h.address}|${h.finished || job.entry.finished}`, finished: h.finished || job.entry.finished, why: job.entry.why, reason: job.entry.reason, helpers: [] }, Date.now());
      }
    }
    this.rehireNote = note;
    if (note) this.note = note;
    this.saveClosed(store);
  }

  // Floor copy, every tick: one step of each re-hire under way. A desk comes
  // back first (its folder, Kiro's lock, a new tab in its space, its name,
  // look and labels); once it runs, its helpers start under it; then each
  // thread they were in gets the new addresses and one note.
  stepRehires(cx) {
    if (!this.rehiring || !this.rehiring.length || this.rehireBusy) return;
    const now = Date.now();
    const job = this.rehiring.find((j) => now >= j.next);
    if (!job) return;
    this.rehireBusy = true;
    cx.spawn(async (cx2) => {
      try {
        await this.rehireStep(job, Date.now());
      } catch (e) {
        this.finishRehire(job, `Could not re-hire ${job.entry.name}: ${String((e && e.message) || e).slice(0, 120)}`, null);
      } finally {
        this.rehireBusy = false;
      }
      this.publishClosed();
      cx2.notify();
    });
  }

  async rehireStep(job, now) {
    const e = job.entry;
    const on = e.machine || undefined;
    if (job.step === "folder") {
      const st = e.cwd ? await this.folderCheck(e.cwd, e.machine) : "missing";
      if (st === "dir" || st === "unknown") job.folder = e.cwd || null;
      else if (e.agent === "kiro") {
        const space = this.rehireSpace(e, job.into);
        job.folder = withStartFolder({}, space, shared(START_DOC)).folder || null;
      } else return this.finishRehire(job, `${e.name}'s folder ${e.cwd} is gone, so it can't be re-hired. Hire it fresh.`, null);
      job.step = "wait";
      job.next = Math.max(now, e.finished + (e.agent === "kiro" ? LOCK_WAIT_MS : 0));
      return;
    }
    if (job.step === "wait" || job.step === "start") {
      const argv = resumeArgv(e.argv, e.session);
      if (!argv) return this.finishRehire(job, `${e.name} has no session to resume.`, null);
      if (e.parent && !e.tab) {
        // A helper closed on its own: back under its lead, if the lead is live.
        const lead = termOf(e.parent);
        if (!lead || (lead.state && lead.state !== "live")) return this.finishRehire(job, `${e.name}'s lead is gone; hire it fresh.`, null);
        const i = e.parent.lastIndexOf("/");
        const r = await hc(["run", "--bg", "--keep", "--name", e.name, "--parent", i > 0 ? e.parent.slice(i + 1) : e.parent, ...(on ? ["--on", on] : []), ...(job.folder ? ["--cwd", job.folder] : []), "--", ...argv]);
        const made = JSON.parse((r && r.stdout) || "null");
        if (!made || !made.address) return this.finishRehire(job, `Could not start ${e.name} again.`, null);
        job.address = on && !String(made.address).includes("/") ? `${on}/${made.address}` : made.address;
        job.step = "labels";
        return;
      }
      const space = this.rehireSpace(e, job.into);
      if (!space) return this.finishRehire(job, `No space to bring ${e.name} back to${e.machine ? ` on ${e.machine}` : ""}.`, null);
      // Focus only when it goes into the selected space: the office never switches spaces on its own.
      const args = { argv, focus: !!space.active, space: space.id };
      if (e.tabName && !/^\d+$/.test(e.tabName) && space.id === e.space) args.name = e.tabName;
      if (job.folder) args.folder = job.folder;
      job.space = space.id;
      job.tabs = (space.tabs || []).map((t) => t.id);
      job.started = now;
      run("tab.new", args);
      job.step = "pane";
      job.next = now + 500;
      return;
    }
    if (job.step === "pane") {
      const pane = newHirePane(spaces(), panes(), { space: job.space, tabs: job.tabs });
      const terminal = pane ? (paneById(pane) || {}).terminal : null;
      if (!terminal) {
        if (now - job.started > 30000) return this.finishRehire(job, `${e.name}'s new tab did not open.`, null);
        job.next = now + 1000;
        return;
      }
      job.pane = pane;
      job.address = terminal;
      this.markLanded(terminal, job.space);
      if (e.name && e.name !== e.castName) run("pane.rename", { pane, name: e.name });
      if (Number.isInteger(e.cast)) this.pickLook(terminal, e.cast);
      job.step = "labels";
      return;
    }
    if (job.step === "labels") {
      const pairs = Object.entries(e.labels || {}).map(([k, v]) => `${k}=${v}`);
      if (!e.parent) pairs.push(`${LABEL.root}=${job.address.split("/").pop()}`);
      if (pairs.length) await hc(["label", job.address, ...pairs]);
      job.pairs.push({ old: e.address, address: job.address, name: e.name, helper: !!e.parent });
      job.step = "check";
      job.checkFrom = now;
      job.next = now + 6000;
      return;
    }
    if (job.step === "check") {
      // Kiro on a session still held, or one that is gone, says so on screen.
      const r = await hc(["read", job.address, "--lines", "60"]);
      const trouble = e.agent === "kiro" ? kiroStartTrouble(r && r.stdout) : null;
      const t = termOf(job.address);
      if (trouble === "locked") {
        this.markEnded(job.address);
        if (job.pane) run("pane.close", { pane: job.pane });
        else await hc(["kill", job.address]);
        if (now - e.finished > LOCK_GIVE_UP_MS) return this.finishRehire(job, `${e.name}'s session is still open somewhere; try again in a minute.`, null);
        job.pairs = [];
        job.step = "start";
        job.next = now + 10000;
        return;
      }
      if (trouble === "not_found") {
        this.markEnded(job.address);
        if (job.pane) run("pane.close", { pane: job.pane });
        return this.finishRehire(job, `Kiro could not find ${e.name}'s session.`, "not_found");
      }
      if (!t || (t.state && t.state !== "live")) return this.finishRehire(job, `${e.name} stopped as it started.`, null);
      // Wait until it reports how it is doing (or 20 seconds), then the helpers.
      if (!agentOf(job.address) && now - job.checkFrom < 20000) {
        job.next = now + 2000;
        return;
      }
      job.step = "helpers";
      return;
    }
    if (job.step === "helpers") {
      const h = job.helpers.shift();
      if (h) {
        const argv = resumeArgv(h.argv, h.session);
        const i = job.address.lastIndexOf("/");
        const parent = i > 0 ? job.address.slice(i + 1) : job.address;
        const labels = Object.entries(h.labels || {}).flatMap(([k, v]) => ["--label", `${k}=${v}`]);
        const r = await hc(["run", "--bg", "--keep", "--name", h.name, "--parent", parent, ...(on ? ["--on", on] : []), ...(h.cwd ? ["--cwd", h.cwd] : []), ...labels, "--", ...argv]);
        let made = null;
        try {
          made = JSON.parse((r && r.stdout) || "null");
        } catch {
          made = null;
        }
        if (made && made.address) {
          const addr = on && !String(made.address).includes("/") ? `${on}/${made.address}` : made.address;
          await hc(["label", addr, `${LABEL.root}=${parent}`]);
          job.pairs.push({ old: h.address, address: addr, name: h.name, helper: true });
        }
        job.next = now + (h.agent === "kiro" ? 1500 : 300);
        return;
      }
      job.step = "threads";
      return;
    }
    if (job.step === "threads") {
      // Threads on this computer name another machine's agents in full
      // ("studio/t5"); that machine's own threads name them bare.
      const word = (p, bare) => {
        const a = (x) => (bare ? String(x).split("/").pop() : String(x));
        return `${a(p.old)}=${a(p.address)}:${String(p.name || "").replace(/[:\s]+/g, "-")}${p.helper ? ":helper" : ""}`;
      };
      const why = e.why || "it was closed";
      try {
        await exec("sh", [sayPath(appHome()), "rejoin", ...job.pairs.map((p) => word(p, false)), "--why", why], { timeout: 30000 });
      } catch {
        /* the agents are back; only the threads' notes are missing */
      }
      const there = on ? this.remoteInstall(on) : null;
      if (there) {
        try {
          await exec("sh", [sayPath(there.home), "rejoin", ...job.pairs.map((p) => word(p, true)), "--why", why], { on, timeout: 30000 });
        } catch {
          /* as above */
        }
      }
      const n = job.pairs.length - 1;
      return this.finishRehire(job, `${e.name} is back${n ? ` with ${n} helper${n === 1 ? "" : "s"}` : ""}.`, null);
    }
  }

  // Hire fresh in the same folder: the agent's own command (as + Hire starts
  // it), in a new tab of its space named like the old one.
  hireFresh(entry, picked = null) {
    const catalog = cachedCatalog() || [];
    const agent = launchable(catalog).find((a) => a.key === entry.agent) || agentFor(catalog, entry.argv || []);
    const space = this.rehireSpace(entry, picked);
    if (!agent || !space) {
      this.rehireNote = !agent ? `The office can't start ${entry.agentName || entry.agent} here.` : "No space to hire it in.";
      this.publishClosed();
      return;
    }
    const machine = spaceMachine(space.id) || space.machine || null;
    const install = machine ? this.remoteInstall(machine) : null;
    const plan = hirePlan(agent, { mcp: mcpOn(shared(MCP_DOC)), appHome: appHome(), space, startPaths: shared(START_DOC), remoteHome: install ? install.home : null });
    const args = { argv: plan.argv, focus: !!space.active, space: space.id };
    if (entry.tabName && !/^\d+$/.test(entry.tabName) && space.id === entry.space) args.name = entry.tabName;
    const folder = entry.folderGone ? plan.folder : entry.cwd || plan.folder;
    if (folder) args.folder = folder;
    const tabs = (space.tabs || []).map((t) => t.id);
    run("tab.new", args);
    setShared(LANDED_DOC, [...(Array.isArray(shared(LANDED_DOC)) ? shared(LANDED_DOC) : []), { space: space.id, tabs, at: Date.now() }]);
    if (entry.name && entry.name !== entry.castName) {
      setShared("office.hireNames", [...(shared("office.hireNames") || []), { space: space.id, tabs, name: entry.name, labels: [], at: Date.now() }]);
    }
    this.saveClosed(forgetEntry(this.closedStore(), entry.id));
  }

  // Herdr's own rename prompt for that person's pane: the name the floor,
  // the card and the pane header show. An empty name gives the cast name back.
  // Alone in a tab nobody named (still "1", "2"…), or one the office named
  // after this agent, renaming the agent names the tab too: the prompt renames the pane, and the floor's next tick gives
  // the tab the same name (Herdr's prompt runs one command). A tab with a name
  // of its own, say one shared by a group, keeps it.
  // The card's pencil: Rename and the looks, for this card only.
  toggleCardEdit(address, cx = null) {
    this.cardEdit = this.cardEdit === address ? null : address;
    if (cx) cx.notify();
  }

  renameAgent(address, cx) {
    const person = this.personOf(address);
    if (person?.pane && !demoOn()) {
      const tab = spaces().flatMap((sp) => sp.tabs || []).find((t) => t.id === person.tab);
      // A tab the office named after this agent before still follows it.
      const alone = (person.tabPanes ?? 1) <= 1 && !!tab && (!tab.named || tab.name === person.name);
      if (this.tabSync) this.tabSync.delete(person.pane);
      if (alone && this.tabSync) {
        const pane = paneById(person.pane);
        // Herdr's prompt does not say when it closes, so a cancelled rename is
        // only forgotten when this short window ends.
        this.tabSync.set(person.pane, { tab: person.tab, before: pane ? pane.name ?? null : null, until: Date.now() + 30000 });
      }
      this.askName("Rename agent", person.name, { name: "pane.rename", args: { pane: person.pane } },
        alone ? `Names its tab too. Empty: ${person.castName} again.` : `Empty: ${person.castName} again.`);
    }
    if (cx) cx.notify();
  }

  // Floor copy, every tick: a rename that came through also names the tab.
  syncTabNames() {
    if (!this.tabSync || !this.tabSync.size) return;
    const now = Date.now();
    for (const [paneId, want] of this.tabSync) {
      const pane = paneById(paneId);
      if (!pane || now > want.until) { this.tabSync.delete(paneId); continue; }
      const name = pane.name ?? null;
      if (name === want.before) continue;
      run("tab.rename", { id: want.tab, name: name || "" });
      this.tabSync.delete(paneId);
    }
  }

  // Labels: what the card shows (a change still being saved wins), and
  // saving them as the terminal's office.labels.
  labelsOf(person) {
    const pending = this.labelPending && this.labelPending.get(person.address);
    return pending ? pending.list : person.labels || [];
  }

  setLabels(address, list, cx) {
    if (!this.labelPending) this.labelPending = new Map();
    this.labelPending.set(address, { list, at: Date.now() });
    if (cx) cx.notify();
    if (demoOn() || !cx) return;
    // One write at a time per agent, in the order they were made: each sends
    // the whole list, so an older one finishing last would bring back a label.
    if (!this.labelChain) this.labelChain = new Map();
    const before = this.labelChain.get(address) || null;
    let finished = () => {};
    const mine = new Promise((resolve) => { finished = resolve; });
    this.labelChain.set(address, mine);
    cx.spawn(async (cx2) => {
      if (before) await before;
      let ok = false;
      try {
        const r = await hc(["label", String(address), labelArg(list)]);
        ok = !!r && r.code === 0;
      } catch {
        ok = false;
      }
      finished();
      if (this.labelChain.get(address) === mine) this.labelChain.delete(address);
      if (!ok) {
        if (this.labelPending.get(address)?.list === list) this.labelPending.delete(address);
        this.note = "Could not save that label.";
      }
      // terminals() carries the labels soon; drop the optimistic copy then.
      else cx2.timer.after(4000, (cx3) => {
        if (this.labelPending?.get(address)?.list === list) this.labelPending.delete(address);
        cx3.notify();
      });
      cx2.notify();
    });
  }

  openLabel(address, cx) {
    this.labelFor = address;
    this.labelError = null;
    if (this.labelInput) {
      this.labelInput.set_value("");
      this.labelInput.focus();
    }
    if (cx) cx.notify();
  }

  // Enter in the card's label box. A label with a space or another character
  // outside the rule is not added: the box stays open, with what was typed.
  submitLabel(cx) {
    const address = this.labelFor;
    const person = address ? this.personOf(address) : null;
    const text = this.labelInput ? this.labelInput.value() : "";
    const { labels, bad } = parseLabels(text);
    // Said beside the box (labelError), where the eye is, not at the card's foot.
    if (bad.length) {
      this.labelError = `Not added: ${bad.map((b) => `"${b}"`).join(", ")}. Labels use ${LABEL_RULE}.`;
      if (cx) cx.notify();
      return;
    }
    const have = person ? this.labelsOf(person) : [];
    const next = addLabels(have, labels);
    const fresh = labels.filter((l) => !have.some((h) => h.toLowerCase() === l.toLowerCase()));
    const dropped = fresh.filter((l) => !next.some((n) => n.toLowerCase() === l.toLowerCase()));
    if (dropped.length) {
      this.labelError = `At most ${LABEL_MAX} labels: ${dropped.map((b) => `"${b}"`).join(", ")} not added. Remove one first.`;
      if (cx) cx.notify();
      return;
    }
    this.labelFor = null;
    this.labelError = null;
    if (person && labels.length) this.setLabels(address, next, cx);
    else if (cx) cx.notify();
  }

  cancelLabel(cx) {
    this.labelFor = null;
    this.labelError = null;
    if (cx) cx.notify();
  }

  // The card's helper count as a box: the number is typed instead of
  // stepped (going to 40 is not 37 clicks). Enter, or leaving the box, sets
  // it, clamped to 1 through the helper limit; anything not a number leaves
  // the count as it was.
  openMax(address, cx) {
    if (!this.maxInput) return;
    const now = String(this.permsOf(address).max);
    this.maxFor = address;
    this.maxInput.set_value(now);
    this.maxInput.focus();
    this.maxInput.set_selected_range({ start: 0, end: now.length });
    if (cx) cx.notify();
  }

  submitMax(cx) {
    const address = this.maxFor;
    if (!address) return;
    this.maxFor = null;
    const n = clampMax(this.maxInput ? this.maxInput.value() : "");
    if (n !== null && n !== this.permsOf(address).max) this.setPerm(address, { max: n }, cx);
    else if (cx) cx.notify();
  }

  // Settings' Helper limit, New cards allow, Default Hire and Default Talk:
  // the office's own small form (role "hirelimit"). Numbers go in LIMIT_DOC /
  // START_MAX_DOC; the switches go in HIRE_DEFAULT_DOC / TALK_DEFAULT_DOC.
  // which: "limit", "start", "hire" or "talk".
  openHireLimit(which = "limit") {
    this.closePicker();
    if (demoOn()) return;
    const w = which === "start" || which === "hire" || which === "talk" ? which : "limit";
    openOverlay({ mod: "office", props: { role: "hirelimit", which: w }, kind: "dialog", width: 420, height: 250, frame: "none" });
  }

  // Kiro and the office tools (kiromcp.js): is the herdr-office entry in
  // kiro-cli's global MCP config? kiro-cli is asked through the person's login
  // shell, where + Hire finds it too; the answer is kept a minute in KIRO_DOC
  // and asked again after Set up or Remove.
  // `machine`: on another machine, kiro-cli is asked there, through herdr-core,
  // and the answer kept per machine (kiroDoc).
  kiroShell(line, machine = null) {
    return exec("sh", kiroShellArgs(line, machine), { timeout: 30000, ...(machine ? { on: machine } : {}) });
  }

  // The office's copy on another machine (remote.js), when it is in place: { home, say, ... }, else null.
  remoteInstall(machine) {
    const st = (shared(REMOTES_DOC) || {})[machine];
    // A copy older than the thread storage (made before paging) is not used until it is replaced.
    return st && copyUsable(st.install) && st.node && st.node.state === "ok" ? st.install : null;
  }

  kiroCheck(cx, force = false, machine = null) {
    if (demoOn() || !cx) return;
    const now = Date.now();
    const doc = kiroDoc(machine);
    if (!kiroStale(shared(doc), now, force)) return;
    setShared(doc, { state: "checking", at: now });
    cx.spawn(async (cx2) => {
      try {
        const r = await this.kiroShell(KIRO_LIST_LINE, machine);
        setShared(doc, { state: parseKiroList(`${r.stdout || ""}\n${r.stderr || ""}`, r.code), at: Date.now() });
      } catch (e) {
        setShared(doc, { state: "error", at: Date.now(), note: String((e && e.message) || e) });
      }
      cx2.notify();
    });
  }

  // Set up or Remove, in a small dialog that shows the exact command first.
  openKiroTools(which, machine = null) {
    if (demoOn()) return;
    openOverlay({ mod: "office", props: { role: "kirotools", which: which === "remove" ? "remove" : "add", machine: machine || null }, kind: "dialog", width: 560, height: 400, frame: "none" });
  }

  startKiroTools() {
    this.kiroWhich = props()?.which === "remove" ? "remove" : "add";
    this.kiroMachine = props()?.machine || null;
    this.kiroResult = null;
    this.kiroBusy = false;
  }

  runKiroTools(cx) {
    if (this.kiroBusy || this.kiroResult) return;
    const machine = this.kiroMachine || null;
    const install = machine ? this.remoteInstall(machine) : null;
    if (machine && !install) {
      this.kiroResult = { ok: false, text: `The office tools are not on ${machine} yet.` };
      if (cx) cx.notify();
      return;
    }
    this.kiroBusy = true;
    const line = this.kiroWhich === "remove" ? KIRO_REMOVE_LINE : machine ? kiroAddLineSay(install.say) : kiroAddLine(appHome());
    if (cx) cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const r = await this.kiroShell(line, machine);
        const said = String(`${r.stdout || ""}\n${r.stderr || ""}`).replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").trim().split("\n").filter(Boolean).slice(-3).join("\n");
        this.kiroResult = { ok: r.code === 0, text: said || (r.code === 0 ? "Done." : `kiro-cli exited with ${r.code}`) };
      } catch (e) {
        this.kiroResult = { ok: false, text: String((e && e.message) || e) };
      }
      this.kiroBusy = false;
      this.kiroCheck(cx2, true, machine);
      cx2.notify();
    });
  }

  startHireLimit(cx) {
    this.limitNote = null;
    const w = props()?.which;
    this.limitWhich = w === "start" || w === "hire" || w === "talk" ? w : "limit";
    if (this.limitWhich === "hire" || this.limitWhich === "talk") return;
    const now = this.limitWhich === "start" ? startMax() : maxLimit();
    this.limitInput = InputState.new({ value: String(now), placeholder: "" });
    this.limitInput.on("submit", (_e, cx2) => this.saveHireLimit(cx2));
    this.limitInput.on("change", (_e, cx2) => {
      if (this.limitNote) {
        this.limitNote = null;
        cx2.notify();
      }
    });
    const atEnd = () => {
      this.limitInput.focus();
      const n = String(this.limitInput.value() || "").length;
      this.limitInput.set_selected_range({ start: 0, end: n });
    };
    atEnd();
    cx.timer.after(600, atEnd);
  }

  saveHireLimit(cx) {
    const typed = String(this.limitInput ? this.limitInput.value() : "").trim();
    const n = Number(typed);
    const top = this.limitWhich === "start" ? maxLimit() : null;
    if (!/^[0-9]+$/.test(typed) || !Number.isInteger(n) || n < 1 || (top !== null && n > top)) {
      this.limitNote = top !== null ? `A whole number from 1 to ${top} (the Helper limit).` : "A whole number from 1.";
      if (cx) cx.notify();
      return;
    }
    if (this.limitWhich === "start") setShared(START_MAX_DOC, cleanStart(n));
    else setShared(LIMIT_DOC, cleanLimit(n));
    this.closeHire();
  }

  // Default Hire / Default Talk: a choice, saved at once. Narrowing (Hire
  // off, or Talk to a smaller circle) is like a lower Helper limit: extras
  // it makes are flagged and not ended until the person's next card change.
  savePermDefault(value, cx) {
    if (this.limitWhich === "hire") {
      const next = cleanHireDefault(value);
      if (!HIRE.includes(value)) return;
      if (HIRE.indexOf(next) < HIRE.indexOf(hireDefault())) disarmTree();
      setShared(HIRE_DEFAULT_DOC, next);
    } else if (this.limitWhich === "talk") {
      const next = cleanTalkDefault(value);
      if (!TALK.includes(value)) return;
      if (TALK.indexOf(next) < TALK.indexOf(talkDefault())) disarmTree();
      setShared(TALK_DEFAULT_DOC, next);
    }
    this.closeHire();
    if (cx) cx.notify();
  }

  dropLabel(address, label, cx) {
    const person = this.personOf(address);
    if (person) this.setLabels(address, removeLabel(this.labelsOf(person), label), cx);
  }

  // Rail copy, on a timer (set_value is not for render): a chip changed the
  // shared filter, so the box shows it too. Only a change of the shared value
  // moves the box, so it never undoes what is being typed.
  syncFilterInput(cx) {
    if (!this.filterInput) return;
    const query = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
    if (query === this.filterSeen) return;
    this.filterSeen = query;
    if ((this.filterInput.value() || "") !== query) {
      this.filterInput.set_value(query);
      if (cx) cx.notify();
    }
  }

  // A label chip (card or rail): show only agents with it, or stop.
  toggleLabelFilter(label) {
    const now = typeof shared("office.filter") === "string" ? shared("office.filter") : "";
    setShared("office.filter", toggleLabelTerm(now, label));
  }

  // The card's Look row: give this agent that look (and its cast name, unless
  // they have been renamed). Office-only, kept with the other looks.
  pickLook(address, index, cx) {
    this.casts = pickCast(this.casts, address, index);
    this.ensuredFor = null;
    this.peopleMemo = null;
    this.ensure();
    writeJson(CAST_STORE, this.casts);
    if (cx) cx.notify();
  }

  // An agent's permissions: its labels, never more than the card set, with
  // a change the person just made shown at once while hc label is on its way.
  permsOf(address) {
    return { ...this.settled(address).perms, ...(this.permPending && this.permPending.get(address) || {}) };
  }

  // What the labels give beyond the card (a grant made with hc label, maybe
  // by the agent itself), in words; empty when they agree.
  permsOutside(address) {
    if (this.permPending && this.permPending.has(address)) return [];
    return this.settled(address).extra;
  }

  // Terminals that have a pane: each is a desk, the top of its own tree (a
  // promoted helper too), whatever its parent link says.
  deskSet() {
    return new Set((panes() || []).map((p) => p && p.terminal).filter(Boolean));
  }

  // The switches in force for every live terminal (permissions.js
  // effectiveAll), kept for a moment because the floor asks once per desk
  // per draw. The demo floor, and a floor that has not seeded its record
  // yet, take the labels at their word.
  effective() {
    return this.treeNow().eff;
  }

  // The tree's switches, flags and budgets (permissions.js treeState), worked
  // out once: by the floor's tick (watchHelpers), else on first use and kept
  // for a moment. Cards, the graph and the label writes all read this one
  // result; a change on a card drops it (effMemo = null), so it is worked out
  // again at once.
  treeNow() {
    const now = Date.now();
    const keep = this.role === "floor" ? 2500 : 1000;
    if (this.effMemo && now - this.effMemo.at < keep) return this.effMemo.tree;
    const grants = demoOn() ? null : cardGrants();
    const tree = treeState(terminals(), grants || undefined, { desks: this.deskSet() });
    this.effMemo = { at: now, tree };
    return tree;
  }

  // One terminal's switches settled against the card's record and, for a
  // helper, against the tree above it. `nested` is true for a helper, whose
  // card may only narrow (`ceiling`).
  settled(address) {
    const s = this.settledRaw(address);
    // The demo script's switches (demo-steps.js perms), on the demo floor only.
    const over = demoPermsOf(address);
    return over ? { ...s, perms: { ...s.perms, ...over }, said: { ...s.said, ...over } } : s;
  }

  settledRaw(address) {
    const e = this.effective().get(address);
    if (!e) {
      const t = termOf(address);
      const perms = readPerms(t && t.labels);
      return { perms, said: perms, extra: [], ceiling: null, from: null, nested: false };
    }
    return { perms: e.perms, said: e.said, extra: e.extra, ceiling: e.depth > 0 ? e.ceiling : null, from: e.from, root: e.root, nested: e.depth > 0 };
  }

  // The desk's budget for its card: how many agents are in use below it, at
  // any depth, of how many it may have, and how many are over.
  budgetOf(address) {
    const b = this.treeNow().budgetOf(address);
    // On the demo floor the script's switches (demo-steps.js perms) count
    // too, else the card's own: the made-up desks have no record or labels,
    // so the tree alone would read their Hire as off under a card set to Helpers.
    const over = demoPermsOf(address) || (demoOn() ? this.permsOf(address) : null);
    if (!over || !b) return b;
    const hire = over.hire || b.hire;
    const max = Number.isInteger(over.max) ? over.max : b.max;
    return { ...b, hire, max, over: hire !== "off" && b.used <= max ? [] : b.over };
  }

  // Note the person's choice on the card: an agent's permissions, or (with
  // perms null) that a helper is kept.
  recordGrant(address, perms, extra) {
    if (demoOn() || checking()) return;
    armTree();
    const t = termOf(address);
    // Before the floor's first seed, start from the labels as they are, so
    // the other agents keep what they had.
    const grants = { ...(cardGrants() || seedGrants(terminals())) };
    const old = cardRecord(grants, t) || {};
    grants[address] = perms
      ? recordFor(t, perms, old.allowed ? { allowed: true, ...(extra || {}) } : extra)
      : { ...old, created: t && t.created_ms != null ? t.created_ms : null, ...(extra || {}) };
    saveGrants(grants);
    this.effMemo = null;
  }

  // A helper's card narrowed some of its switches: keep only those fields in
  // its own record, so the rest keeps following the tree above it.
  recordNarrow(address, limits) {
    if (demoOn() || checking()) return;
    armTree();
    const t = termOf(address);
    const grants = { ...(cardGrants() || seedGrants(terminals())) };
    grants[address] = recordLimits(t, cardRecord(grants, t), limits);
    saveGrants(grants);
    this.effMemo = null;
  }

  // The card's Hire / Talk switches. Records the choice, writes the labels
  // where they differ from it, then (with sending on, and never into an
  // agent that is waiting on the person) tells the agent in one line what
  // changed from what its labels said.
  setPerm(address, change, cx) {
    const { perms, said, ceiling, nested } = this.settled(address);
    const before = { ...perms, ...(this.permPending && this.permPending.get(address) || {}) };
    let after = { ...before, ...change };
    if (!this.permPending) this.permPending = new Map();
    // A helper's card only narrows: never past what the tree above it allows.
    if (nested && ceiling) after = clampPerms(after, ceiling);
    this.permPending.set(address, after);
    if (nested) {
      const limits = {};
      // A choice equal to what the tree gives is no narrowing at all: the field
      // goes back to following the desk.
      for (const k of Object.keys(change)) if (after[k] !== undefined) limits[k] = ceiling && after[k] === ceiling[k] ? null : after[k];
      this.recordNarrow(address, limits);
    } else {
      // With the helper limit lowered, the count in force is cut to it; a
      // change to another switch keeps the card's own number in its record,
      // so raising the limit again gives it back.
      const old = demoOn() ? null : cardRecord(cardGrants() || {}, termOf(address));
      const keep = change.max === undefined && old && Number.isInteger(old.max) && old.max > after.max ? { ...after, max: old.max } : after;
      this.recordGrant(address, keep);
    }
    if (cx) cx.notify();
    if (demoOn() || !cx) return;
    cx.spawn(async (cx2) => {
      const args = [];
      // A helper's labels are always the full effective set (labels follow the tree).
      if (nested || after.hire !== said.hire) args.push(`${LABEL.hire}=${after.hire}`);
      if (nested || after.max !== said.max) args.push(`${LABEL.max}=${after.max}`);
      if (nested || after.talk !== said.talk) args.push(`${LABEL.talk}=${after.talk}`);
      let ok = true;
      if (args.length) {
        try {
          const r = await hc(["label", String(address), ...args]);
          ok = !!r && r.code === 0;
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        this.permPending.delete(address);
        this.note = "Could not save that permission.";
        cx2.notify();
        return;
      }
      const text = noticeText(said, after, { mcp: this.hasMcp(address) });
      const who = this.personOf(address);
      if (text && shared("office.allowSend") === true && who && who.status !== "blocked") {
        await deliver((a) => hc(a), address, text, true);
        this.note = "Saved, and told the agent.";
      } else {
        this.note = text ? "Saved. Sending is off, so the agent was not told." : "Saved.";
      }
      // terminals() now carries the labels; drop the optimistic copy.
      cx2.timer.after(4000, (cx3) => {
        if (this.permPending) this.permPending.delete(address);
        cx3.notify();
      });
      cx2.notify();
    });
  }

  // A grant made outside the card: keep it (the card takes the labels'
  // values), or undo it (the labels go back to what the card set).
  keepOutside(address, cx) {
    this.setPerm(address, this.settled(address).said, cx);
  }

  undoOutside(address, cx) {
    this.setPerm(address, {}, cx);
  }

  // Keep a helper that was started against the rules.
  allowHelper(address, cx) {
    if (!this.violations) this.violations = new Map();
    this.violations.delete(address);
    this.recordGrant(address, null, { allowed: true });
    if (cx) cx.notify();
    if (demoOn() || !cx) return;
    cx.spawn(async (cx2) => {
      try { await hc(["label", String(address), `${LABEL.allowed}=1`]); } catch { /* next tick shows it again */ }
      cx2.notify();
    });
  }

  // Every tick: which helpers were started against their parent's
  // permissions, as the card set them (a label an agent wrote itself does
  // not count). With enforce "end", those are stopped and removed once, but
  // only when the labels agree: a helper flagged only because of a grant
  // made outside the card is shown, never ended, since that grant may be the
  // person's own from another Herdr client.
  watchHelpers(cx) {
    if (checking() || demoOn()) return;
    const list = terminals();
    let grants = cardGrants();
    if (!grants && list.length) {
      grants = seedGrants(list);
      saveGrants(grants);
    }
    const pruned = pruneGrants(grants, list);
    if (pruned !== grants) {
      grants = pruned;
      saveGrants(grants);
    } else if (grants && !shared("office.grants")) {
      // Loaded from local storage: share it so the views stop re-reading it.
      setShared("office.grants", grants);
    }
    // Allow pressed on a helper's window (askAllowHelper).
    const ask = shared("office.helperAllow");
    if (ask && typeof ask.address === "string") {
      setShared("office.helperAllow", null);
      if (Date.now() - (ask.at || 0) < 30000) {
        this.allowHelper(ask.address, cx);
        grants = cardGrants();
      }
    }
    // A switch pressed on a helper's window (askHelperPerm).
    const want = shared("office.helperPerm");
    if (want && typeof want.address === "string" && want.n !== this.lastPermAsk) {
      this.lastPermAsk = want.n;
      if (Date.now() - (want.at || 0) < 30000 && want.change && typeof want.change === "object") {
        this.setPerm(want.address, want.change, cx);
        this.effMemo = null;
      }
    }
    const desks = this.deskSet();
    // The switches in force, worked out once for this tick: violations,
    // labelPlan and effective() (the cards, treeNotices) all read the same.
    const tree = treeState(list, grants || undefined, { desks });
    const eff = tree.eff;
    this.effMemo = { at: Date.now(), tree };
    this.violations = tree.violations;
    // Labels follow the tree: each helper's labels say what it may do now, so
    // an agent reading hc get $HC_TERMINAL_ID sees the truth. A few per tick,
    // and a failed write waits half a minute before it is tried again.
    if (grants) {
      this.syncHelperLabels(list, grants, desks, cx, eff);
      this.noticeTreeChanges(cx);
    }
    const limit = maxLimit();
    if (this.lastLimit !== undefined && limit < this.lastLimit) disarmTree();
    this.lastLimit = limit;
    this.endPaused = shared("office.enforce") === "end" && this.violations.size > 0 && !treeArmed();
    if (shared("office.enforce") !== "end" || !this.violations.size || this.endPaused) return;
    // Ended only when the labels, taken at their word, agree it is a violation:
    // an agent that labelled itself into a bigger budget is flagged, never ended.
    const byLabels = violations(list, undefined, { desks });
    if (!this.ended) this.ended = new Set();
    for (const [address, reason] of this.violations) {
      if (this.ended.has(address) || !byLabels.has(address)) continue;
      this.ended.add(address);
      this.markEnded(address);
      cx.spawn(async (cx2) => {
        try { await hc(["kill", String(address)]); } catch { /* already gone */ }
        try { await hc(["rm", String(address)]); } catch { /* already gone */ }
        this.note = `Ended a helper: ${reason}.`;
        cx2.notify();
      });
    }
  }

  // A helper whose effective switches changed because the tree above it did
  // gets one short line, under the same rule as a card change: only with
  // sending on (Answer for me), and never into an agent waiting on the
  // person. What was already in force at the first look is not announced, and
  // a helper whose own card just changed was told by setPerm.
  // Called from watchHelpers, right after it worked the switches out for this
  // tick (effMemo), so effective() reads that.
  noticeTreeChanges(cx) {
    const eff = this.effective();
    const { list, next } = treeNotices(this.lastEff, eff, new Set(this.permPending ? this.permPending.keys() : []), (a) => this.hasMcp(a));
    this.lastEff = next;
    // The wide-team nudge for hires made with hc run (helper_hire says it in its result).
    // It names the direct helper idle longest, if any (src/subtree.js freeHelpers), so reuse is one step.
    const list0 = terminals();
    const wide = wideNotices(this.lastWide, eff, WIDE_TEAM, (n, address) => `<hc from="office">${wideNote(n, { mcp: false, idle: freeHelpers(list0, address, Date.now())[0] || null })}</hc>`, (a) => this.hasMcp(a));
    this.lastWide = wide.next;
    if (shared("office.allowSend") !== true) return;
    for (const { address, text } of [...list, ...wide.list]) {
      const who = this.personOf(address);
      if (!who || who.status === "blocked") continue;
      cx.spawn(async () => { await deliver((a) => hc(a), address, text, true); });
    }
  }

  syncHelperLabels(list, grants, desks, cx, eff) {
    if (!this.labelTry) this.labelTry = new Map();
    const now = Date.now();
    let started = 0;
    for (const { address, args } of labelPlan(list, grants, { desks, eff })) {
      if (started >= 6) break;
      const key = args.join(" ");
      const last = this.labelTry.get(address);
      if (last && last.key === key && now - last.at < 30000) continue;
      if (this.permPending && this.permPending.has(address)) continue;
      this.labelTry.set(address, { key, at: now });
      started++;
      cx.spawn(async (cx2) => {
        try { await hc(["label", String(address), ...args]); } catch { /* tried again later */ }
        cx2.notify();
      });
    }
  }

  // Herdr's own rename prompt, opened with the current name filled in (and
  // selected), so editing starts from it. Save runs the rename command.
  askName(title, value, command, hint) {
    openOverlay({
      mod: "prompt",
      props: { title, value: value || "", hint, command },
      kind: "dialog",
      width: 420,
    });
  }


  // A shell in the space's folder, no agent: the hire picks their own directory.
  pickTerminal() {
    const space = spaces().find((s) => s.id === this.spaceId) || spaces().find((s) => s.active);
    const args = { focus: true };
    if (space?.id) args.space = space.id;
    this.hire(withStartFolder(args, space, shared(START_DOC)), space);
    this.closeHire();
  }

  pickAgent(agent) {
    if (!agent || !Array.isArray(agent.run)) return;
    const space = spaces().find((s) => s.id === this.spaceId) || spaces().find((s) => s.active);
    // The argv and folder come from hire.js, shared with the MCP server's helper_hire: a Claude
    // hire goes through claude-resume (resume.js), so it comes back into the same session after a
    // Herdr restart; with Settings, Office MCP for new hires, it also gets the Threads tools
    // (mcp.js), and the server's instructions instead of the typed brief.
    // On another machine, the office's copy there (when it is in place) gives Claude the server and the resume wrapper.
    const machine = spaceMachine(space?.id) || space?.machine || null;
    const install = machine && !demoOn() ? this.remoteInstall(machine) : null;
    const plan = hirePlan(agent, { mcp: mcpOn(shared(MCP_DOC)), appHome: demoOn() ? "" : appHome(), space, startPaths: shared(START_DOC), remoteHome: install ? install.home : null });
    const args = { argv: plan.argv, focus: true };
    if (space?.id) args.space = space.id;
    if (plan.folder) args.folder = plan.folder;
    this.hire(args, space, !plan.gets);
    this.closeHire();
  }

  personOf(address) {
    const person = (this.model?.all || this.peopleNow()).find((item) => item.address === address);
    if (person) return person;
    for (const list of this.helperMap().values()) {
      const h = list.find((item) => item.address === address);
      if (h) return h;
    }
    return null;
  }

  answer(address, kind, cx) {
    this.selected = address;
    this.disarmExit();
    if (kind === "s") {
      this.replyFor = address;
      this.note = null;
      if (cx) cx.notify();
      return;
    }
    const person = this.personOf(address);
    if (!person || person.status !== "blocked") {
      this.note = "They are not waiting on you.";
      if (cx) cx.notify();
      return;
    }
    if (!demoOn()) run("agent.focus", { terminal: address });
    if (shared("office.allowSend") !== true) {
      this.note = "Sending is off. Focused them.";
      if (cx) cx.notify();
      return;
    }
    if (!cx) return;
    if (kind === "words") {
      const text = answerText(this.replyText);
      if (!text) {
        this.note = "Nothing to send.";
        cx.notify();
        return;
      }
      cx.spawn(async (cx2) => {
        const result = await deliver((args) => hc(args), address, text, true);
        this.note = result.ok ? `answered ${person.name}` : `could not answer ${person.name}`;
        if (result.ok && this.clocks) this.clocks.answer();
        cx2.notify();
      });
      return;
    }
    const choice = person.choice;
    if (!choice) {
      this.note = `still reading ${person.name}'s screen, try again in a second`;
      cx.notify();
      return;
    }
    cx.spawn(async (cx2) => {
      let live = choice;
      try {
        live = await this.freshChoice(address, choice);
      } catch {
        live = null;
      }
      if (!live) {
        this.note = `could not confirm ${person.name}'s prompt, so nothing was sent`;
        cx2.notify();
        return;
      }
      const keys = kind === "approve" ? live.approve : live.deny;
      const result = await deliverKeys((args) => hc(args), address, keys, shared("office.allowSend") === true);
      this.note = result.ok ? `sent ${keys.join(" ")} to ${person.name}` : `could not answer ${person.name}`;
      if (result.ok && this.clocks) this.clocks.answer();
      cx2.notify();
    });
  }

  // "Yes, and don't ask again" changes what the agent does from now on, so it
  // takes two presses, and both the digit/walk and the label are checked again
  // right before sending. Ported from herdr-office armTrust / confirmTrust.
  armTrust(address, cx) {
    const person = this.personOf(address);
    this.selected = address;
    this.disarmExit();
    if (!person || person.status !== "blocked" || !person.choice?.always) {
      this.note = "Their prompt does not offer a \"don't ask again\".";
    } else {
      this.trust = { address, name: person.name, keys: person.choice.always.keys, label: person.choice.always.label, menu: person.choice.menu || null };
      this.note = null;
    }
    if (cx) cx.notify();
  }

  cancelTrust(cx) {
    this.trust = null;
    if (cx) cx.notify();
  }

  confirmTrust(cx) {
    const armed = this.trust;
    if (!armed || !cx) return;
    this.trust = null;
    const person = this.personOf(armed.address);
    if (!person || person.status !== "blocked") {
      this.note = `${armed.name} is not waiting on you any more`;
      cx.notify();
      return;
    }
    if (!demoOn()) run("agent.focus", { terminal: armed.address });
    if (shared("office.allowSend") !== true) {
      this.note = "Sending is off. Focused them.";
      cx.notify();
      return;
    }
    cx.spawn(async (cx2) => {
      let live = person.choice;
      if (armed.menu) {
        try {
          live = await this.freshChoice(armed.address, armed);
        } catch {
          live = null;
        }
      }
      const now = live?.always;
      if (!now || now.label !== armed.label || (!armed.menu && now.keys.join() !== armed.keys.join())) {
        this.note = `${armed.name}'s prompt changed, so nothing was sent`;
        cx2.notify();
        return;
      }
      const keys = armed.menu ? now.keys : armed.keys;
      const result = await deliverKeys((args) => hc(args), armed.address, keys, shared("office.allowSend") === true);
      this.note = result.ok ? `granted: ${armed.label}` : `could not answer ${armed.name}`;
      if (result.ok && this.clocks) this.clocks.answer();
      cx2.notify();
    });
  }

  sendStandup(cx) {
    if (shared("office.allowSend") !== true) {
      this.note = "Sending is off.";
      cx.notify();
      return;
    }
    const text = answerText(this.replyText);
    if (!text) {
      this.note = "Write the job first.";
      cx.notify();
      return;
    }
    const idle = agents().filter((agent) => agent.status === "idle").slice(0, 12);
    cx.spawn(async (cx2) => {
      let sent = 0;
      for (const agent of idle) {
        const result = await deliver((args) => hc(args), agent.address, text, shared("office.allowSend") === true);
        if (result.ok) sent += 1;
      }
      this.note = `Sent to ${sent}.`;
      cx2.notify();
    });
  }

  // Looks at the Files panel's folder when it changes, and again every
  // RECHECK_MS, so a permission granted (or taken away) shows up within a
  // while. macOS only (its privacy rules are what block it), this computer
  // only, and never on the demo floor, which reads nothing real.
  probeFolder(cx) {
    if (this.probing || demoOn()) return;
    let where = null;
    try {
      if (osWindow()?.platform !== "macos") return;
      where = panelFolder(spaces(), panes(), focused());
    } catch {
      where = null;
    }
    if (!where || where.on) {
      if (this.access) {
        this.access = null;
        cx.notify();
      }
      return;
    }
    const now = Date.now();
    if (this.access && this.access.dir === where.dir && now - this.access.at < RECHECK_MS) return;
    this.probing = true;
    cx.spawn(async (cx2) => {
      let verdict = "unreadable";
      try {
        verdict = readVerdict(await exec("sh", ["-c", 'ls -A "$1" > /dev/null', "probe", where.dir], { timeout: 3000 }));
      } catch (e) {
        verdict = readVerdict({ code: 1, stderr: String(e) });
      } finally {
        this.probing = false;
      }
      const changed = !this.access || this.access.dir !== where.dir || this.access.verdict !== verdict;
      const wasBlocked = this.access?.verdict === "blocked";
      this.access = { dir: where.dir, verdict, at: Date.now() };
      // The panels can only show this folder as empty, and their buttons go
      // away while it is blocked, so an open panel is put away with them.
      if (verdict === "blocked" && !wasBlocked) this.hidePanel();
      if (changed) cx2.notify();
    });
  }

  hidePanel() {
    try {
      const panel = findNode(layout(), "panel");
      if (panel && !panel.hidden) run("layout.hide", { id: "panel" });
    } catch {
      /* no panel in this layout */
    }
  }

  // The display name the floor would show for a live desk or helper, or null
  // when that terminal is gone. Used to keep thread names after `hc rm`.
  liveThreadName(address) {
    if (!address || address === "you") return null;
    const known = agentOf(address);
    if (known) {
      const casts = shared("office.cast") || this.casts || {};
      return { name: personName(known, paneOfTerminal(address), castByIndex(casts[address])), helper: false };
    }
    const term = termOf(address);
    if (!term) return null;
    return { name: String(term.name || ""), helper: !!term.parent };
  }

  // Reads the conversations from Herdr Core's shared documents (threads.js) and
  // shares a summary of each as office.threads (threadsum.js) for the list, the
  // rail's count and the badges. The core has no list of documents, so this
  // reads the index, then only the threads that are new or changed: the index
  // keeps each thread's version (office-core addToIndex). The shown thread's
  // messages are read by the view that shows it (loadShown). Only the rail
  // polls; any other view asks it to (office.threadsPoke). On the demo floor
  // only the made-up demo threads show, so a screenshot cannot carry a real
  // conversation.
  pollThreads(cx) {
    if (this.role !== "rail") {
      setShared("office.threadsPoke", `${Date.now()}-${Math.random()}`);
      if (this.role === "threads") this.loadShown(cx, true);
      return;
    }
    if (this.threadsBusy) return;
    this.threadsBusy = true;
    this.threadTurn = (this.threadTurn || 0) + 1;
    const turn = this.threadTurn;
    cx.spawn(async (cx2) => {
      try {
        // This computer's threads, then each ready machine's (remoteThreads).
        const sums = [];
        const writes = [];
        const relays = [];
        for (const on of [null, ...this.threadMachines()]) {
          try {
            sums.push(...(await this.pollMachine(on, turn, writes, relays)));
          } catch (e) {
            // This computer's failing is the poll failing; a machine that cannot
            // be asked now keeps what was read from it last.
            if (!on) throw e;
            this.threadsLog(`office: Threads on ${on} couldn't refresh: ${failReason(e)}`);
            sums.push(...this.threadsOn(on).sums.values());
          }
        }
        this.dropGoneMachines();
        const { list, dropped } = fitShared(sortThreads(sums));
        if (dropped) this.threadsLog(`office: Threads lists the newest ${list.length}; ${dropped} older ones do not fit`);
        const next = JSON.stringify(list);
        // The first poll after an update also replaces an older, much bigger
        // office.threads that held every message.
        if (next !== this.threadsSeen) {
          this.threadsSeen = next;
          setShared("office.threads", list);
          cx2.notify();
        }
        // Relays first: a names write after them conflicts and waits for the next change, never the other way round.
        if (relays.length && shared("office.allowSend") === true) await this.relayRemote(relays);
        for (const w of writes) {
          try {
            const { machine, ...plain } = w.thread;
            const v = await threadsPut(threadDoc(w.id), w.on ? storeThread(w.on, plain) : plain, w.version, w.on);
            // Our own write: the version is known, so it is not read back.
            if (Number.isInteger(v)) this.threadsOn(w.on).versions.set(w.id, v);
          } catch (e) {
            // A conflict or a busy core: the next change tries again.
            this.threadsLog(`office: could not keep the names on thread ${w.id}: ${failReason(e)}`);
          }
        }
        if (shared("office.threadsError")) setShared("office.threadsError", null);
        this.threadsLogged = null;
      } catch (e) {
        // Not silent: the views show "Threads couldn't refresh" and keep what
        // they had; the log says why, once until a poll works again.
        const reason = failReason(e);
        this.threadsLog(`office: Threads couldn't refresh: ${reason}`);
        if (!shared("office.threadsError")) setShared("office.threadsError", { at: Date.now(), reason });
      } finally {
        this.threadsBusy = false;
      }
    });
  }

  // What the poll knows of one core's threads: the index version, each
  // thread's document version, and its summary. `on` null is this computer's.
  threadsOn(on) {
    this.threadsByMachine = this.threadsByMachine || new Map();
    const key = on || "";
    if (!this.threadsByMachine.has(key)) this.threadsByMachine.set(key, { versions: new Map(), sums: new Map(), indexVersion: undefined });
    return this.threadsByMachine.get(key);
  }

  // One core's index, then only its new or changed threads (planFetch); their
  // summaries, newest last. Names to keep go in `writes`; for another machine,
  // messages there for a terminal here go in `relays`.
  async pollMachine(on, turn, writes, relays) {
    const st = this.threadsOn(on);
    const idx = (await threadsAsk([INDEX_DOC], on)).get(INDEX_DOC);
    if (!idx) throw new Error("no answer for the index");
    let ids = readIndex(idx.value);
    if (demoOn()) ids = ids.filter((id) => id.startsWith("demo-"));
    const indexChanged = idx.version !== st.indexVersion;
    st.indexVersion = idx.version;
    const want = planFetch({ ids, stamps: readStamps(idx.value), known: st.versions, indexChanged, turn });
    for (const batch of batches(want)) {
      const docs = await threadsAsk(batch.map(threadDoc), on);
      for (const id of batch) {
        const raw = docs.get(threadDoc(id));
        if (!raw) throw new Error(`no answer for ${id}`);
        const version = Number.isInteger(raw.version) ? raw.version : 0;
        st.versions.set(id, version);
        const thread = readThread(on && raw.value ? viewThread(on, raw.value) : raw.value);
        if (!thread) {
          st.sums.delete(id);
          continue;
        }
        // Copy names the messages or a live terminal still know onto the
        // thread, then write them back so they survive `hc rm`.
        learnNames(thread, (a) => this.liveThreadName(a));
        const before = on ? viewThread(on, raw.value).names : raw.value?.names;
        if (!demoOn() && version > 0 && JSON.stringify(cleanNames(before)) !== JSON.stringify(cleanNames(thread.names))) {
          writes.push({ id, thread, version, on });
        }
        if (on) {
          const since = Date.now() - 10 * 60 * 1000;
          thread.messages.forEach((m, i) => {
            const to = relayTargets(thread, m, (x) => this.liveThreadName(x)?.name || null, since);
            if (to.length) relays.push({ id, on, index: i, at: m.at, from: m.from, to });
          });
        }
        const sum = summarize(thread, version);
        // The same id here and on a machine (very unlikely): this computer's wins.
        if (on && this.threadsOn(null).sums.has(id)) continue;
        if (on) sum.machine = on;
        st.sums.set(id, sum);
      }
    }
    const keep = new Set(ids);
    for (const id of [...st.versions.keys()]) {
      if (!keep.has(id)) {
        st.versions.delete(id);
        st.sums.delete(id);
      }
    }
    return ids.map((id) => st.sums.get(id)).filter(Boolean);
  }

  // ---- Threads on other machines (threads.js "Threads on another machine") --
  //
  // The machines whose threads the rail reads: every one Herdr has ready, never
  // on the demo floor (its threads are made up and live here).
  threadMachines() {
    if (demoOn()) return [];
    try {
      return (machines() || []).filter((m) => m && m.name && m.layout === "ready").map((m) => m.name);
    } catch {
      return [];
    }
  }

  // A machine Herdr no longer lists is forgotten (one that is offline is kept).
  dropGoneMachines() {
    if (!this.threadsByMachine) return;
    let names = null;
    try {
      names = new Set((machines() || []).filter((m) => m && m.name).map((m) => m.name));
    } catch {
      return;
    }
    for (const key of [...this.threadsByMachine.keys()]) if (key && !names.has(key)) this.threadsByMachine.delete(key);
  }

  // Pass on messages from another machine's thread to terminals here: that
  // core cannot reach them. The message is found again in a fresh read (by its
  // time and author, so a changed array cannot shift it), marked relayed in
  // that machine's document under the version check, and sent only when that
  // write won, so two views polling at once send it once.
  async relayRemote(relays) {
    const say = sayPath(appHome());
    for (const r of relays) {
      try {
        const raw = (await threadsAsk([threadDoc(r.id)], r.on)).get(threadDoc(r.id));
        const value = raw && raw.value;
        if (!value || !Array.isArray(value.messages)) continue;
        const view = viewThread(r.on, value);
        let i = r.index;
        const same = (m) => !!m && m.at === r.at && m.from === r.from;
        if (!same(view.messages[i])) i = view.messages.findIndex(same);
        if (i < 0 || value.messages[i].relayed) continue;
        const marked = { ...value, messages: value.messages.map((x, k) => (k === i ? { ...x, relayed: true } : x)) };
        const v = await threadsPut(threadDoc(r.id), marked, raw.version, r.on);
        if (Number.isInteger(v)) this.threadsOn(r.on).versions.set(r.id, v);
        const thread = readThread(view);
        const text = deliveryText(thread, thread.messages[i], say);
        for (const to of r.to) await deliver((a) => hc(a), to, text, true);
      } catch {
        /* a conflict or a busy machine: the next poll tries again */
      }
    }
  }

  // One line in the log, not again until something else is logged or a poll works.
  threadsLog(line) {
    if (this.threadsLogged === line) return;
    this.threadsLogged = line;
    console.log(line);
  }

  // The shown thread's messages, read on its own: when this view has no copy,
  // the summary says the document changed (needsLoad), or `force` (after this
  // view sent or changed something). One read at a time; a forced read while
  // one runs runs again after it.
  loadShown(cx, force = false) {
    const summary = shownThread(shared("office.threads"), { docked: this.docked, dockedOn: this.dockedId(), chosen: this.chosenId() });
    if (!summary || !summary.id) return;
    if (!force && !needsLoad(summary, this.full)) return;
    if (this.fullBusy) {
      if (force) this.fullAgain = true;
      return;
    }
    this.fullBusy = true;
    const id = summary.id;
    cx.spawn(async (cx2) => {
      try {
        // A thread kept on another machine is read there, in this computer's addresses.
        const on = summary.machine || null;
        const raw = (await threadsAsk([threadDoc(id)], on)).get(threadDoc(id));
        if (!raw) throw new Error(`no answer for ${id}`);
        const thread = readThread(on && raw.value ? viewThread(on, raw.value) : raw.value);
        if (thread) {
          if (on) thread.machine = on;
          learnNames(thread, (a) => this.liveThreadName(a));
          // Older pages already read stay in front while the main document
          // still starts at the same message; a rollover since starts over.
          const prev = this.full && this.full.id === id && this.full.main.base === thread.base ? this.full.older : [];
          const full = { id, version: Number.isInteger(raw.version) ? raw.version : 0, main: thread, older: prev };
          full.thread = this.joined(full);
          this.full = full;
          // Just after a rollover the main document holds only the newest few:
          // read the page before them too, so the window is not nearly empty.
          if (!full.older.length && thread.base > 0 && thread.messages.length < MESSAGE_WINDOW) this.loadOlder(cx2);
        }
        this.fullError = null;
      } catch (e) {
        this.fullError = failReason(e);
        console.log(`office: could not read thread ${id}: ${this.fullError}`);
      } finally {
        this.fullBusy = false;
        cx2.notify();
        if (this.fullAgain) {
          this.fullAgain = false;
          this.loadShown(cx2, true);
        }
      }
    });
  }

  // A window, not a dialog: only windows can be dragged and remember where they
  // were put. Opening the same key again replaces the open one in its place,
  // which is how a resize takes effect (Herdr has no resize option).
  openThreads(size, at) {
    const saved = shared("office.threadsSize");
    const { w, h } = size || clampThreads(saved?.w, saved?.h);
    // A keyed window that already has a place ignores `at` when reopened,
    // even after closing it once it has been dragged. So a move (left or top
    // resize) closes it and opens under a fresh key, which has no place yet.
    // That key is shared and reused by every later open, so a plain resize or
    // the rail's button replaces this window instead of opening a second one
    // where the old key was left.
    if (at) {
      closeOverlay(props()?.overlay);
      setShared("office.threadsKey", `office-threads-at-${Date.now()}`);
    }
    const key = shared("office.threadsKey") || "office-threads";
    openOverlay({ mod: "office", props: { role: "threads" }, kind: "window", key, width: w, height: h, frame: "none", ...(at ? { at } : {}) });
  }

  // Called while drawing the chosen thread. The scroll handle can only reveal a
  // direct child, so the last message is scrolled to when the thread changes,
  // and again when a message arrives while the view was at the end (its values
  // are from the last layout, before the new message). A reader who scrolled up
  // is left where they are.
  // The thread as drawn: the messages the person just sent are added locally
  // until the poll shows them, so the view never waits on the poll.
  withPending(thread) {
    thread = this.withRename(thread);
    if (!thread || !this.pending.length) return thread;
    const now = Date.now();
    this.pending = this.pending.filter((p) => {
      if (!p.failed && now - p.at > 60000) return false;
      if (p.id !== thread.id) return true;
      return !thread.messages.slice(Math.max(0, p.base - firstOf(thread))).some((m) => m.from === "you" && m.text === p.msg.text);
    });
    const mine = this.pending.filter((p) => p.id === thread.id);
    if (!mine.length) return thread;
    return { ...thread, messages: [...thread.messages, ...mine.map((p) => p.msg)] };
  }

  // A rename shows at once; the poll catches up within a few seconds.
  withRename(thread) {
    const r = this.renamedLocal;
    if (!thread || !r || r.id !== thread.id) return thread;
    if (thread.topic === r.topic || Date.now() - r.at > 60000) {
      this.renamedLocal = null;
      return thread;
    }
    return { ...thread, topic: r.topic };
  }

  startRename(thread, cx) {
    if (!thread) return;
    this.renaming = thread.id;
    this.renameFrom = thread.topic;
    this.titleInput.set_value(String(thread.topic || ""));
    this.titleInput.focus();
    cx.notify();
  }

  titleKey(e, cx) {
    if (e.key !== "escape") return;
    cx.stop_propagation();
    this.finishRename(false, cx);
  }

  // Local first (the new title and the rename note show now), then office-say
  // rename writes it and delivers the note. A failure puts the old title back.
  finishRename(save, cx) {
    const id = this.renaming;
    if (!id) return;
    this.renaming = null;
    const text = String(this.titleInput.value() || "");
    const cur = this.currentThread();
    const thread = cur && cur.id === id ? cur : null;
    const next = save && thread ? renameThread(thread, text, "you") : null;
    if (!next || next.topic === this.renameFrom) {
      if (save && thread && !next) this.threadNote = "A thread needs a title.";
      cx.notify();
      return;
    }
    const note = next.messages[next.messages.length - 1];
    this.renamedLocal = { id, topic: next.topic, at: Date.now() };
    const entry = { id, base: baseOf(thread), at: Date.now(), msg: note };
    this.pending.push(entry);
    this.threadNote = "";
    cx.notify();
    const quiet = shared("office.allowSend") === true ? [] : ["--quiet"];
    cx.spawn(async (cx2) => {
      try {
        await this.officeSay(["rename", id, next.topic, "--from", "you", ...quiet]);
      } catch (e) {
        this.renamedLocal = null;
        this.pending = this.pending.filter((p) => p !== entry);
        this.threadNote = `Rename failed: ${e.message}`;
        cx2.notify();
        return;
      }
      this.pollThreads(cx2);
      cx2.notify();
    });
  }

  addPending(thread, kind, text) {
    const entry = { id: thread.id, base: baseOf(thread), at: Date.now(), msg: { from: "you", kind, text, at: Date.now() } };
    this.pending.push(entry);
    this.chase = { id: thread.id, until: Date.now() + 5000, calm: 0 };
    return entry;
  }

  chaseNewest(cx) {
    const c = this.chase;
    if (!c) return;
    if (Date.now() > c.until) {
      this.chase = null;
      return;
    }
    const real = this.currentThread();
    if (!real || real.id !== c.id || (this.docked ? this.dockedId() !== c.id : this.chosenId() !== c.id)) return;
    const thread = this.withPending(real);
    const h = this.messagesScroll;
    // The end spacer after the messages (draw.js messagesArea) is the target.
    const last = this.messageWindow(thread).endIndex;
    const atEnd = h.offset().y + h.viewport_size().height >= h.content_size().height - 0.5;
    if (atEnd && this.scrolledCount === messageCount(thread)) {
      c.calm += 1;
      if (c.calm >= 3) this.chase = null;
      return;
    }
    c.calm = 0;
    if (last >= 0) h.scroll_to_item(last);
    cx.notify();
  }


  // Which messages of a thread are drawn. Unset: the newest that fit one step
  // of the draw budget (working.js sizedChunk). "Show older" and "Show newer"
  // move it, kept by message number (olderShown[id] = { from, to }, to null
  // for "up to the newest") so pages read in front do not shift it, and never
  // wider than DRAW_MAX. Back to the newest when another thread is chosen.
  // `hidden`: older messages not drawn, read or still in pages; `newer`:
  // newer ones not drawn; endIndex: the end spacer's place in the list.
  messageWindow(thread) {
    const msgs = thread.messages;
    const n = msgs.length;
    const first = thread.loading ? 0 : firstOf(thread);
    const w = this.olderShown && this.olderShown[thread.id];
    let start = Math.max(0, n - sizedChunk(msgs, n, CHARS_SHOWN));
    let end = n;
    if (w && typeof w === "object") {
      end = w.to === null ? n : Math.max(1, Math.min(n, w.to - first));
      start = Math.max(0, Math.min(end - 1, w.from - first));
    }
    const hidden = start + first;
    const newer = n - end;
    // The working row, when shown, sits before the end spacer, under the newest message.
    const working = !newer && this.workingNow(thread).length ? 1 : 0;
    return { start, end, hidden, newer, endIndex: (hidden > 0 ? 1 : 0) + (end - start) + (newer > 0 ? 1 : 0) + working };
  }

  // One step older: from what is read, else the archive page before it (read
  // first; the step is taken when it is in).
  showOlder(id, cx) {
    const t = this.currentThread();
    if (!t || t.id !== id || t.loading) return;
    const win = this.messageWindow(t);
    if (win.start === 0) {
      if (firstOf(t) > 0) this.loadOlder(cx, true);
      return;
    }
    const step = sizedChunk(t.messages, win.start, CHARS_SHOWN);
    const cut = capWindow(t.messages, win.start - step, win.end, CHARS_SHOWN, "start", DRAW_MAX);
    this.setWindow(t, cut.start, cut.end);
    cx.notify();
  }

  // One step newer; back to following the newest when it gets there.
  showNewer(id, cx) {
    const t = this.currentThread();
    if (!t || t.id !== id || t.loading) return;
    const win = this.messageWindow(t);
    const step = sizedChunk(t.messages, win.end, CHARS_SHOWN, DRAW_BUDGET, true);
    const cut = capWindow(t.messages, win.start, win.end + step, CHARS_SHOWN, "end", DRAW_MAX);
    this.setWindow(t, cut.start, cut.end);
    cx.notify();
  }

  setWindow(t, start, end) {
    this.olderShown = this.olderShown || {};
    const first = firstOf(t);
    this.olderShown[t.id] = { from: first + start, to: end >= t.messages.length ? null : first + end };
  }

  // Back to the newest messages (a send, the jump button).
  newestWindow(id) {
    if (this.olderShown) delete this.olderShown[id];
  }

  // The archive page just before what this view has read, put in front.
  loadOlder(cx, step = false) {
    const full = this.full;
    if (!full || this.olderBusy || !cx) return;
    const want = pageBefore(full.main, (full.main.base || 0) - full.older.length);
    if (!want) return;
    this.olderBusy = true;
    const { id } = full;
    const on = full.main.machine || null;
    cx.spawn(async (cx2) => {
      try {
        const name = pageDoc(id, want.n);
        const raw = (await threadsAsk([name], on)).get(name);
        if (!raw) throw new Error(`no answer for ${name}`);
        const page = readPage(on && raw.value ? viewPage(on, raw.value) : raw.value, id, want.n);
        if (!page) throw new Error(`${name} could not be read`);
        // The main document may have been read again meanwhile: only a page
        // that still ends where this copy starts is put in front.
        if (this.full === full || (this.full && this.full.id === id && this.full.main.base === full.main.base && this.full.older.length === full.older.length)) {
          const cur = this.full;
          cur.older = [...page.messages, ...cur.older];
          cur.thread = this.joined(cur);
        }
        this.fullError = null;
      } catch (e) {
        this.fullError = failReason(e);
        console.log(`office: could not read older messages of ${id}: ${this.fullError}`);
      } finally {
        this.olderBusy = false;
        if (step && !this.fullError) this.showOlder(id, cx2);
        cx2.notify();
      }
    });
  }

  // A view's copy as drawn: the pages read in front of the main document's messages.
  joined(full) {
    const t = joinOlder(full.main, full.older);
    if (full.main.machine) t.machine = full.main.machine;
    return t;
  }

  toggleLines(key, cx) {
    this.expanded = this.expanded || new Set();
    if (this.expanded.has(key)) this.expanded.delete(key);
    else this.expanded.add(key);
    cx.notify();
  }

  followNewest(thread) {
    // Not before the messages are read: the count would jump from nothing.
    if (thread.loading) return;
    const h = this.messagesScroll;
    const count = messageCount(thread);
    let go = false;
    if (this.scrolledFor !== thread.id) {
      go = true;
    } else if (count > this.scrolledCount) {
      const y = h.offset().y;
      // A message the person just sent is scrolled to wherever the view was
      // (the window goes back to the newest); others only when the newest are drawn and in view.
      const sent = this.sentIn === thread.id;
      if (sent) this.newestWindow(thread.id);
      go = sent || (!this.messageWindow(thread).newer && y + h.viewport_size().height >= h.content_size().height - 24);
      if (sent) this.sentIn = null;
      if (!go) this.unseen[thread.id] = (this.unseen[thread.id] || 0) + (count - this.scrolledCount);
    }
    if (this.scrolledFor !== thread.id && this.olderShown) this.olderShown = {};
    this.scrolledFor = thread.id;
    this.scrolledCount = count;
    if (go && count > 0) {
      h.scroll_to_item(this.messageWindow(thread).endIndex);
      // A single request is lost when the row is not laid out yet: keep pressing
      // until the end is in view (chaseNewest), for incoming messages too.
      if (!this.chase || this.chase.id !== thread.id) this.chase = { id: thread.id, until: Date.now() + 4000, calm: 0 };
    }
  }

  // The rail's Threads button: the left Threads column when the layout has one
  // (shown, or hidden if it is already showing), else the window.
  toggleThreads() {
    const dock = threadsDock();
    if (!dock.has) return this.openThreads();
    run(dock.on ? "layout.hide" : "layout.show", { id: "threads-dock" });
  }

  // ---- Artifacts (src/artifacts.js, src/artifactview.js) ----------------------

  // Is the Artifacts view on screen: the panel shows it, or its window is open.
  artifactsShown() {
    if (shared("office.artifactsWindow")) return true;
    try {
      const root = layout();
      const panel = findNode(root, "panel");
      const body = findNode(root, "panel-body");
      return !!panel && !!body && !panel.hidden && body.active === "artifacts";
    } catch {
      return false;
    }
  }

  hasArtifactsTab() {
    try {
      const body = findNode(layout(), "panel-body");
      return !!body && (body.children || []).some((c) => c && c.id === "artifacts");
    } catch {
      return false;
    }
  }

  // The rail's key: show the tab (or, in a layout without it, the window), or put it away.
  toggleArtifacts() {
    if (this.artifactsShown()) {
      if (shared("office.artifactsWindow")) return;
      run("layout.hide", { id: "panel" });
      return;
    }
    this.showArtifacts();
  }

  // Brings the Artifacts view up. `want` { id, v, machine } opens that artifact in it.
  showArtifacts(want = null) {
    if (want) setShared("office.artifactsOpen", { ...want, stamp: `${Date.now()}-${Math.random()}` });
    if (shared("office.artifactsWindow")) return;
    if (this.hasArtifactsTab()) {
      run("layout.select", { stack: "panel-body", child: "artifacts" });
      run("layout.show", { id: "panel" });
    } else this.popOutArtifacts();
  }

  // A window, like Threads: it keeps the size the person gave it (office.artifactsSize,
  // saved by the rail). A resize reopens it under the same key; a move (left or
  // top edge) opens it under a fresh key, as the Threads window does.
  popOutArtifacts(size = null, at = null) {
    if (this.role === "artifacts" && !this.popped) run("layout.hide", { id: "panel" });
    setShared("office.artifactsWindow", true);
    const saved = shared("office.artifactsSize");
    const { w, h } = size || clampArtifacts(saved?.w, saved?.h);
    if (at && this.overlayId) {
      closeOverlay(this.overlayId);
      setShared("office.artifactsKey", `office-artifacts-at-${Date.now()}`);
    }
    const key = shared("office.artifactsKey") || "office-artifacts";
    openOverlay({ mod: "office", props: { role: "artifacts", popped: true }, kind: "window", key, width: w, height: h, frame: "none", ...(at ? { at } : {}) });
  }

  // The close key: the pop-out window closes; in the tab the panel is hidden
  // (the rail key toggles it off the same way), so Files and Changes keep working.
  closeArtifacts() {
    if (closeAction(this.popped) === "window") {
      setShared("office.artifactsWindow", false);
      if (this.overlayId) closeOverlay(this.overlayId);
      return;
    }
    run("layout.hide", { id: "panel" });
  }

  dockArtifacts() {
    setShared("office.artifactsWindow", false);
    if (this.overlayId) closeOverlay(this.overlayId);
    if (this.hasArtifactsTab()) {
      run("layout.select", { stack: "panel-body", child: "artifacts" });
      run("layout.show", { id: "panel" });
    }
  }

  // The rail reads the index of this computer and of each ready machine into
  // office.artifacts, and keeps what the person has seen (office.artifacts.seen).
  startArtifactsRail(cx) {
    const saved = readJson(ART_SEEN);
    setShared(ART_SEEN, saved && Number.isFinite(saved.at) ? saved : null);
    this.artWasOpen = false;
    cx.timer.every(1000, (cx2) => this.artifactsTick(cx2));
    cx.timer.every(5000, (cx2) => this.pollArtifacts(cx2));
    this.pollArtifacts(cx);
  }

  artifactsTick(cx) {
    // A view that changed the store (a delete) asks for the index to be read again now.
    const poke = shared("office.artifactsPoke");
    if (poke && poke !== this.artPoked) {
      this.artPoked = poke;
      this.pollArtifacts(cx);
    }
    const open = this.artifactsShown();
    const seen = shared(ART_SEEN);
    const now = Date.now();
    if (open) {
      // Opening clears the badge; what arrives while it is open does not count.
      const next = { at: now, was: this.artWasOpen && seen ? seen.was : seen && Number.isFinite(seen.at) ? seen.at : now };
      setShared(ART_SEEN, next);
      if (!this.artWasOpen) writeJson(ART_SEEN, next);
    }
    if (this.artWasOpen && !open) writeJson(ART_SEEN, shared(ART_SEEN));
    this.artWasOpen = open;
    cx.notify();
  }

  pollArtifacts(cx) {
    if (this.artBusy || demoOn()) return;
    this.artBusy = true;
    cx.spawn(async (cx2) => {
      try {
        const all = [];
        const farNames = {};
        for (const on of [null, ...this.threadMachines()]) {
          try {
            // From another machine also its office.settings: the floor names it was given for its
            // own addresses, for an author saved without a name (draw.js artifactWho).
            const asked = await threadsAsk(on ? [ART_INDEX, SETTINGS_DOC] : [ART_INDEX], on);
            for (const e of readArtIndex(asked.get(ART_INDEX)?.value)) all.push(on ? { ...e, machine: on } : e);
            const names = on ? asked.get(SETTINGS_DOC)?.value?.names : null;
            if (names && typeof names === "object") farNames[on] = names;
          } catch {
            if (!on) throw new Error("this computer's index could not be read");
          }
        }
        if (JSON.stringify(farNames) !== JSON.stringify(shared("office.artifactNames") || {})) setShared("office.artifactNames", farNames);
        const json = JSON.stringify(all);
        if (json !== this.artSeen) {
          this.artSeen = json;
          setShared("office.artifacts", all);
          // The first time ever: what is already here counts as seen.
          if (!shared(ART_SEEN)) {
            const first = { at: Date.now(), was: Date.now() };
            setShared(ART_SEEN, first);
            writeJson(ART_SEEN, first);
          }
          cx2.notify();
        } else if (!shared(ART_SEEN)) {
          const first = { at: Date.now(), was: Date.now() };
          setShared(ART_SEEN, first);
          writeJson(ART_SEEN, first);
        }
      } catch {
        /* the next read tries again */
      } finally {
        this.artBusy = false;
      }
    });
  }

  // A filter or page change from a click: redrawn at once with that click's
  // cx (the 250 ms timer would also catch it, a beat later).
  artSet(patch, cx = null) {
    this.art = { ...this.art, ...patch };
    // Type, Desk and Space are kept per window, so a reopened one comes back as it was.
    const kept = this.role === "artifacts" ? keptFilters(patch, this.art) : null;
    if (kept) setShared(filtersKey(this.popped), kept);
    if (cx && typeof cx.notify === "function") cx.notify();
  }

  // Opens an artifact in the viewer (`v` null: its latest). One on another
  // machine is read from that machine's core; its file stays there.
  openArtifact(id, v, machine, cx, asked = false) {
    const entry = (shared("office.artifacts") || []).find((e) => e.id === id && (e.machine || null) === (machine || null)) || (shared("office.artifacts") || []).find((e) => e.id === id);
    const on = machine || entry?.machine || null;
    const turn = (this.artTurn = (this.artTurn || 0) + 1);
    // Kept so a window that is reopened (a resize) comes back on the same artifact.
    if (this.role === "artifacts" && !asked) {
      this.artAsked = `own-${Date.now()}`;
      setShared("office.artifactsOpen", { id, v, machine: machine || null, stamp: this.artAsked });
    }
    this.art = { ...this.art, open: { id, v, machine: on, entry, doc: null, state: "loading", text: null, prev: null, path: null, pages: 1, changes: false, note: null } };
    this.refresh(cx);
    cx.spawn(async (cx2) => {
      try {
        const got = (await threadsAsk([artifactDoc(id)], on)).get(artifactDoc(id));
        if (turn !== this.artTurn) return;
        const doc = readArtifact(got?.value);
        // On another machine: no answer is the machine, no document is the artifact.
        if (!doc && on) {
          const error = fetchFailure(got ? "removed" : "unreachable", on);
          this.art = { ...this.art, open: { ...this.art.open, state: "failed", why: error.message, error } };
          cx2.notify();
          return;
        }
        if (!doc) throw new Error("it is gone or unreadable");
        const ver = (v && artVersion(doc, v)) || artLatest(doc);
        const patch = { doc, v: ver ? ver.n : 0, state: "ok" };
        if (doc.kind !== "link" && ver && !ver.pruned) {
          let path = storedPath(ver, appHome());
          // On another machine: its bytes are brought here first (artifactfetch.js),
          // then it opens like a local one, from the copy.
          if (on) {
            path = await this.fetchRemote(doc, ver, on, turn, cx2);
            if (turn !== this.artTurn) return;
            if (!path) return;
          }
          patch.path = path;
          if (doc.kind === "image") {
            patch.size = await this.imageSize(path);
            patch.shown = await this.pictureFor(path, doc.id, ver.n);
          } else if (["markdown", "text", "code", "diff"].includes(doc.kind) || isPage(doc, ver)) {
            // A page is read further than other text (PAGE_READ); what is drawn is capped apart (pagehtml.js).
            patch.text = await this.readStored(path, isPage(doc, ver) ? PAGE_READ : undefined);
            if (patch.text !== null && isPage(doc, ver)) patch.cut = patch.text.length >= PAGE_READ;
            if (patch.text === null) {
              patch.state = "failed";
              patch.why = "The stored file could not be read.";
            }
          }
        }
        this.art = { ...this.art, open: { ...this.art.open, ...patch } };
        if (isPage(doc, ver) && typeof patch.text === "string") this.preparePage(cx2);
      } catch (e) {
        if (turn !== this.artTurn) return;
        this.art = { ...this.art, open: { ...this.art.open, state: "failed", why: failReason(e) } };
      }
      cx2.notify();
    });
  }

  // Brings one version from another machine into this computer's copies
  // (data/office-remote/), showing how far it got. Its local path, or null
  // after showing why it could not (with Retry).
  async fetchRemote(doc, ver, on, turn, cx) {
    const root = String(appHome()).replace(/\/$/, "");
    const run = (cmd, args, o = {}) => exec(cmd, args, { ...o, cwd: root });
    const shown = (patch) => {
      if (turn !== this.artTurn || !this.art.open) return;
      this.art = { ...this.art, open: { ...this.art.open, ...patch } };
      this.refresh(cx);
    };
    shown({ doc, v: ver.n, state: "loading", progress: { done: 0, total: Number(ver.size) || 0 } });
    const r = await fetchVersion({ run, machine: on, art: doc, ver, onProgress: (progress) => shown({ progress }) });
    if (r.ok) return `${root}/${r.rel}`;
    shown({ state: "failed", why: r.error.message, error: r.error });
    return null;
  }

  // The image element only loads from the app's own folder, so a picture kept
  // elsewhere (a private core's store) is copied under data/office-view/ first.
  // Returns the path relative to the app home.
  async pictureFor(path, id, n) {
    const root = String(appHome()).replace(/\/$/, "");
    if (path && path.startsWith(`${root}/`)) return path.slice(root.length + 1);
    const ext = (/\.([A-Za-z0-9]{1,5})$/.exec(path || "") || [])[1] || "img";
    const rel = `data/office-view/${id}-v${n}.${ext}`;
    try {
      await exec("sh", ["-c", 'mkdir -p "$1/data/office-view" && cp -f "$2" "$1/$3"', "pic", root, path, rel], { timeout: 6000 });
      return rel;
    } catch {
      return null;
    }
  }

  // Pixel size of a stored picture: the system's sips, else a PNG's header.
  async imageSize(path) {
    try {
      const r = await exec("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path], { timeout: 4000 });
      const w = Number(/pixelWidth:\s*(\d+)/.exec(String(r.stdout))?.[1]);
      const h = Number(/pixelHeight:\s*(\d+)/.exec(String(r.stdout))?.[1]);
      if (w > 0 && h > 0) return { w, h };
    } catch {
      /* no sips here */
    }
    try {
      const r = await exec("sh", ["-c", 'head -c 24 "$1" | od -An -tu1', "size", path], { timeout: 4000 });
      const b = String(r.stdout).trim().split(/\s+/).map(Number);
      if (b.length >= 24 && b[1] === 80) return { w: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, h: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
    } catch {
      /* unknown size */
    }
    return null;
  }

  async readStored(path, max = 262144) {
    if (!path) return null;
    try {
      const r = await exec("head", ["-c", String(max), path], { timeout: 5000 });
      return r.code === 0 || r.code === undefined ? String(r.stdout ?? "") : null;
    } catch {
      return null;
    }
  }

  refresh(cx) {
    if (cx && typeof cx.notify === "function") cx.notify();
  }

  closeArtifact() {
    this.art = { ...this.art, open: null };
    setShared("office.artifactsOpen", null);
  }

  // A page: its source as code, or the page again; a bigger piece of it drawn.
  artToggleSource() {
    const open = this.art.open;
    if (open) this.art = { ...this.art, open: { ...open, source: !open.source, pages: 1 } };
  }

  // The next or the previous part of a big page (pagehtml.js pagePart).
  artPagePart(step, cx) {
    const open = this.art.open;
    if (!open) return;
    this.art = { ...this.art, open: { ...open, part: Math.max(1, (open.part || 1) + step) } };
    this.preparePage(cx);
  }

  // The shown part of a page, cleaned (pagehtml.js pagePart) and split
  // (htmlSegments) in two tasks of their own: each task has its own script
  // budget, and a render only draws what is ready (artifactview.js pageBody).
  preparePage(cx) {
    const open = this.art.open;
    if (!open || !cx || !open.doc || typeof open.text !== "string") return;
    const { id, text } = open;
    const part = open.part || 1;
    const same = () => this.art.open && this.art.open.id === id && this.art.open.text === text && (this.art.open.part || 1) === part;
    cx.timer.after(1, (cx2) => {
      if (!same()) return;
      const got = pagePart(text, part);
      cx2.timer.after(1, (cx3) => {
        if (!same()) return;
        this.art = { ...this.art, open: { ...this.art.open, part: got.part, partView: { ...got, text, segs: htmlSegments(got.html) } } };
        cx3.notify();
      });
    });
  }

  // A page opens in the default browser from its copy here (the stored file,
  // or the copy brought from its machine). The system picks the browser by the
  // .html ending; a copy without one is copied under data/office-view/ first.
  async openPageInBrowser() {
    const open = this.art.open;
    const target = open?.path ? pageFile(open.path, open.id, open.v, appHome()) : null;
    if (!target) return;
    if (target.copy) {
      try {
        await exec("sh", ["-c", 'mkdir -p "$1/data/office-view" && cp -f "$2" "$1/$3"', "page", String(appHome()).replace(/\/$/, ""), open.path, target.copy], { timeout: 6000 });
      } catch {
        this.art = { ...this.art, open: { ...this.art.open, note: "Could not make a copy to open" } };
        return;
      }
    }
    this.runTool(openFileCommand(target.path, osWindow()?.platform), "Opened in the browser");
  }

  artMoreLines() {
    const open = this.art.open;
    if (open) this.art = { ...this.art, open: { ...open, pages: (open.pages || 1) + 1 } };
  }

  // "Changes from vN-1": reads the version before once.
  artChanges() {
    const open = this.art.open;
    if (!open) return;
    if (open.changes) {
      this.art = { ...this.art, open: { ...open, changes: false } };
      return;
    }
    const before = artVersion(open.doc, open.v - 1);
    const path = before && !before.pruned ? storedPath(before, appHome()) : null;
    this.readStored(path).then((text) => {
      this.art = { ...this.art, open: { ...this.art.open, changes: true, prev: text ?? "" } };
    });
  }

  runTool(cmd, done) {
    exec(cmd[0], cmd[1], { timeout: 8000 }).then((r) => {
      const ok = r.code === 0 || r.code === undefined;
      if (this.art.open) this.art = { ...this.art, open: { ...this.art.open, note: ok ? done : "That did not work here." } };
    }).catch(() => {
      if (this.art.open) this.art = { ...this.art, open: { ...this.art.open, note: "That did not work here." } };
    });
  }

  copyText(text) {
    this.runTool(copyTextCommand(text, osWindow()?.platform), "Copied");
  }

  copyArtifact() {
    const open = this.art.open;
    if (!open?.path) return;
    if (["markdown", "text", "code", "diff"].includes(open.doc.kind) || isPage(open.doc, artVersion(open.doc, open.v))) this.runTool(copyTextCommand(open.text || "", osWindow()?.platform), "Copied");
    else this.runTool(copyFileCommand(open.path, osWindow()?.platform), "Copied");
  }

  openStored() {
    const open = this.art.open;
    if (open?.path) this.runTool(openFileCommand(open.path, osWindow()?.platform), "Opened");
  }

  revealStored() {
    const open = this.art.open;
    if (open?.path) this.runTool(revealCommand(open.path, osWindow()?.platform), "Shown in Finder");
  }

  async saveStored() {
    const open = this.art.open;
    if (!open?.path) return;
    try {
      const dir = `${home()}/Downloads`;
      const listing = await exec("ls", ["-1", dir], { timeout: 4000 });
      const ver = artVersion(open.doc, open.v);
      const name = downloadName(ver?.name || open.doc.title, String(listing.stdout || "").split("\n"));
      const r = await exec("cp", [open.path, `${dir}/${name}`], { timeout: 8000 });
      const ok = r.code === 0 || r.code === undefined;
      this.art = { ...this.art, open: { ...this.art.open, note: ok ? `Saved as ${name}` : "Could not save to Downloads." } };
    } catch {
      this.art = { ...this.art, open: { ...this.art.open, note: "Could not save to Downloads." } };
    }
  }

  openLink(url) {
    const cmd = openCommand(url, osWindow()?.platform);
    if (cmd) exec(cmd[0], cmd[1], { timeout: 5000 }).catch(() => {});
  }

  // ---- Deleting an artifact (artifactdelete.js) -------------------------------

  // Opens the confirm for artifact `id` (on `machine`): what it offers depends on its versions.
  askDeleteArtifact(id, machine, cx) {
    const open = this.art.open && this.art.open.id === id ? this.art.open : null;
    const entry = (shared("office.artifacts") || []).find((e) => e.id === id && (e.machine || null) === (machine || null));
    const confirm = { id, machine: machine || null, title: open?.doc?.title || entry?.title || id, doc: open?.doc || null, shown: open?.v || null, busy: false, error: null };
    this.art = { ...this.art, confirm };
    if (confirm.doc) return;
    // From the list: the document says how many versions there are.
    threadsAsk([artifactDoc(id)], machine || null).then((got) => {
      const doc = readArtifact(got.get(artifactDoc(id))?.value);
      if (this.art.confirm && this.art.confirm.id === id) this.art = { ...this.art, confirm: { ...this.art.confirm, doc, title: doc?.title || confirm.title } };
      if (cx) cx.notify();
    }).catch(() => {});
  }

  artHover(key, on, cx) {
    const now = on ? key : (this.art.hover === key ? null : this.art.hover);
    if (now === (this.art.hover || null)) return;
    this.art = { ...this.art, hover: now };
    if (cx) cx.notify();
  }

  cancelDelete() {
    this.art = { ...this.art, confirm: null };
  }

  deleteSay(machine) {
    if (!machine) return `${String(appHome()).replace(/\/$/, "")}/mods/office/office-say`;
    const inst = this.remoteInstall(machine);
    return inst ? sayPath(inst.home) : null;
  }

  // `scope`: "version" (the shown one), "all" or "delete" (a single version, or a link).
  confirmDelete(scope, cx) {
    const c = this.art.confirm;
    if (!c || c.busy || !c.doc) return;
    this.art = { ...this.art, confirm: { ...c, busy: true, error: null } };
    const root = String(appHome()).replace(/\/$/, "");
    const run = (cmd, args, o = {}) => exec(cmd, args, { ...o, ...(o.on ? {} : { cwd: root }) });
    const runHere = (cmd, args, o = {}) => exec(cmd, args, { ...o, cwd: root });
    const version = c.shown;
    cx.spawn(async (cx2) => {
      const r = await deleteArtifact({ run, runHere, machine: c.machine, say: this.deleteSay(c.machine), art: c.doc, scope: scope === "version" ? "version" : "all", version });
      if (!r.ok) {
        this.art = { ...this.art, confirm: { ...this.art.confirm, busy: false, error: r.error.message } };
        cx2.notify();
        return;
      }
      // What it was showing goes; the rail reads the index again at once.
      const open = this.art.open;
      const wholly = scope !== "version";
      this.art = { ...this.art, confirm: null, open: open && open.id === c.id && wholly ? null : open };
      if (open && open.id === c.id && !wholly) this.openArtifact(c.id, null, c.machine, cx2, true);
      setShared("office.artifactsOpen", open && open.id === c.id && wholly ? null : shared("office.artifactsOpen"));
      setShared("office.artifactsPoke", `${Date.now()}-${Math.random()}`);
      cx2.notify();
    });
  }

  popOutThreads() {
    const chosen = this.currentThread();
    if (chosen) setShared("office.threadChosen", chosen.id);
    run("layout.hide", { id: "threads-dock" });
    this.openThreads();
  }

  dockThreads() {
    if (!threadsDock().has) return;
    const chosen = this.currentThread();
    if (chosen) {
      setShared("office.threadChosen", chosen.id);
      setShared("office.threadDockedOn", chosen.id);
    }
    this.closeHire();
    run("layout.show", { id: "threads-dock" });
  }

  backToThreads(cx) {
    setShared("office.threadDockedOn", null);
    this.scrolledFor = null;
    this.deleteArmed = null;
    if (cx) cx.notify();
  }

  // Resizing the Threads window (or the Agent Graph's) from an edge or corner: `dir` holds the
  // sides that move (t, b, l, r). Left and top move the window's top-left as
  // well, so the opposite side stays put. The window's place comes from the
  // root's box (moveSizing sees it on every pointer move).
  startSizing(e, cx, dir = "br") {
    const box = this.winBox || { x: e.position.x - (e.local_position?.x ?? 0), y: e.position.y - (e.local_position?.y ?? 0) };
    this.sizing = { dir, x: e.position.x, y: e.position.y, w: this.winSize.w, h: this.winSize.h, ox: box.x, oy: box.y,
      to: { w: this.winSize.w, h: this.winSize.h, x: box.x, y: box.y } };
    cx.notify();
  }

  moveSizing(e, cx) {
    if (e?.bounds) this.winBox = { x: e.bounds.x, y: e.bounds.y };
    const s = this.sizing;
    if (!s) return;
    s.to = sizedFrom(s, e.position.x - s.x, e.position.y - s.y, this.role === "graph" ? clampGraph : this.role === "artifacts" ? clampArtifacts : clampThreads);
    cx.notify();
  }

  endSizing() {
    const s = this.sizing;
    if (!s) return;
    this.sizing = null;
    const { w, h, x, y } = s.to;
    if (w === this.winSize.w && h === this.winSize.h) return;
    const moved = x !== s.ox || y !== s.oy;
    if (this.role === "graph") {
      setShared("office.graphSize", { w, h });
      openGraphWindow({ w, h }, moved ? { x: Math.round(x), y: Math.round(y) } : null);
      return;
    }
    if (this.role === "artifacts") {
      setShared("office.artifactsSize", { w, h });
      this.winSize = { w, h };
      this.popOutArtifacts({ w, h }, moved ? { x: Math.round(x), y: Math.round(y) } : null);
      return;
    }
    setShared("office.threadsSize", { w, h });
    this.openThreads({ w, h }, moved ? { x: Math.round(x), y: Math.round(y) } : null);
  }

  closeThreadsDock() {
    run("layout.hide", { id: "threads-dock" });
  }

  // The chosen thread is shared, so the docked tab and the floating window
  // (separate views) open on the same one.
  // The thread the docked view shows; a view opened with a thread prop keeps
  // to it (as a test or screenshot layout does).
  dockedId() {
    return this.pinnedThread ? this.threadId : shared("office.threadDockedOn");
  }

  chosenId() {
    // A view opened on a thread (the thread prop, as a test or screenshot
    // layout does) keeps to its own pick instead of the shared one.
    if (this.pinnedThread) return this.threadId;
    return shared("office.threadChosen") || this.threadId;
  }

  pickThread(id, cx) {
    this.threadId = id;
    setShared("office.threadChosen", id);
    if (this.docked) setShared("office.threadDockedOn", id);
    this.scrolledFor = null;
    this.threadNote = "";
    this.deleteArmed = null;
    if (cx) cx.notify();
  }

  // Runs office-say (the same launcher agents use) from the dialog. The GUI
  // app's PATH may lack node (nvm and the like); the launcher looks for it.
  // Arguments are passed as separate argv entries, never spliced into a script.
  async officeSay(args) {
    // A thread kept on another machine's core: office-say works on it there.
    if (["say", "rename", "owner", "rm"].includes(args[0])) {
      const list = Array.isArray(shared("office.threads")) ? shared("office.threads") : [];
      const t = list.find((x) => x && x.id === args[1]);
      if (t && t.machine) args = [...args, "--on", t.machine];
    }
    const r = await exec("sh", [sayPath(appHome()), ...args], { timeout: 30000 });
    if (r.code !== 0) throw new Error(String(r.stderr || r.stdout || "office-say failed").trim().split("\n").pop().slice(0, 120));
    return r;
  }

  setHoverLink(key, cx) {
    if (this.hoverLink === key) return;
    this.hoverLink = key;
    cx.notify();
  }

  // Opens an http(s) link with the OS (open, xdg-open, or rundll32 on Windows).
  openLink(url, cx) {
    const cmd = openCommand(url, osWindow()?.platform);
    if (!cmd) return;
    exec(cmd[0], cmd[1], { timeout: 5000 }).catch(() => {
      this.threadNote = "Could not open the link.";
      cx.notify();
    });
  }

  // The thread the dialog is showing (the same pick drawThreads makes).
  // Every tick: is the shown thread's list at its end (the same test as the
  // follow code, 24 px of slack)? The button appears at opacity 0 and is lit on
  // the next tick, so its transition fades it in.
  watchEnd(cx) {
    const t = this.currentThread();
    let show = false;
    if (t && this.scrolledFor === t.id) {
      const h = this.messagesScroll;
      const atEnd = h.offset().y + h.viewport_size().height >= h.content_size().height - 24;
      // While a chase runs the view is on its way to the end: no button, and
      // "at the end" keeps its last value until the chase is done.
      let chasing = !!this.chase && this.chase.id === t.id;
      // The list grew or shrank without a new message (the working row, a
      // theme with other sizes, a fold): if the view was at the end, keep it
      // there. A person scrolling moves the offset, not the content height.
      const ch = Math.round(h.content_size().height);
      if (!chasing && this.wasAtEnd && this.lastContentH && ch !== this.lastContentH && !atEnd) {
        this.chase = { id: t.id, until: Date.now() + 4000, calm: 0 };
        chasing = true;
      }
      this.lastContentH = ch;
      if (!chasing) this.wasAtEnd = atEnd;
      if (atEnd && this.unseen[t.id]) {
        this.unseen[t.id] = 0;
        cx.notify();
      }
      show = !atEnd && !chasing;
    }
    if (show !== this.jumpShow) {
      this.jumpShow = show;
      this.jumpLit = false;
      cx.notify();
    } else if (show && !this.jumpLit) {
      this.jumpLit = true;
      cx.notify();
    }
  }

  // Status for the working row, from the data the floor already reads: an
  // agent's status and since, else a terminal's status and the time this view
  // saw it turn to working.
  statusFor(address) {
    const a = agentOf(address);
    if (a) return { status: a.status, since: Number.isFinite(a.since) ? a.since : this.workSeen[address] };
    const t = termOf(address);
    if (!t) return null;
    const status = typeof t.status === "string" ? t.status : t.status && t.status.state;
    const since = Number.isFinite(t.status_ms) ? t.status_ms : this.workSeen[address];
    return { status, since };
  }

  workingFor(thread) {
    return thread ? workingMembers(thread, (a) => this.statusFor(a)) : [];
  }

  // Who is working on the shown thread, as watchWorking last worked it out
  // (every 150 ms). What draw reads: a draw never looks statuses up itself.
  workingNow(thread) {
    return workingShown(this.workingWho, thread);
  }

  // Each tick: note who turned to working, and redraw when the row changes.
  watchWorking(cx) {
    const t = this.currentThread();
    if (!t) return;
    const now = Date.now();
    for (const a of t.members || []) {
      const st = this.statusFor(a);
      const working = !!st && st.status === "working";
      if (working && !this.workSeen[a]) this.workSeen[a] = now;
      if (!working && this.workSeen[a]) delete this.workSeen[a];
    }
    const who = this.workingFor(this.withPending(t));
    const key = `${t.id}:${who.join(",")}`;
    this.workingWho = { id: t.id, who };
    if (key !== this.workKey) {
      // The row appearing, changing or going changes the list's height without
      // a new message. If the view was at the end, keep it there with the same
      // chase as a new message (it is not counted as one).
      const sameThread = typeof this.workKey === "string" && this.workKey.startsWith(`${t.id}:`);
      this.workKey = key;
      if (sameThread && this.wasAtEnd && this.scrolledFor === t.id) {
        this.chase = { id: t.id, until: Date.now() + 4000, calm: 0 };
      }
      cx.notify();
    }
  }

  jumpToNewest(cx) {
    const t = this.currentThread();
    if (!t) return;
    this.newestWindow(t.id);
    this.unseen[t.id] = 0;
    this.messagesScroll.scroll_to_item(this.messageWindow(t).endIndex);
    this.chase = { id: t.id, until: Date.now() + 4000, calm: 0 };
    cx.notify();
  }

  // The shown thread with its messages when this view has read them
  // (loadShown), else its summary with none yet and `loading`.
  currentThread() {
    return shownFull(shownThread(shared("office.threads"), { docked: this.docked, dockedOn: this.dockedId(), chosen: this.chosenId() }), this.full);
  }

  async threadAction(cx, args, ok) {
    if (this.threadBusy) return false;
    this.threadBusy = true;
    this.threadNote = "";
    cx.notify();
    let good = false;
    try {
      await this.officeSay(args);
      good = true;
      this.threadNote = ok || "";
    } catch (e) {
      this.threadNote = `Failed: ${e.message}`;
    }
    this.threadBusy = false;
    this.pollThreads(cx);
    cx.notify();
    return good;
  }

  // Enter in the reply box: pick from the @ list when it is open, else send.
  replyEnter(cx) {
    if (this.mention && this.mention.items.length) this.acceptMention(this.mention.sel, cx);
    else this.sayInThread(cx);
  }

  // A textarea types a newline on Enter. When exactly one newline just appeared
  // at the cursor and Shift is not held, it was a plain Enter: take the newline
  // back and send instead. Shift is known from key events on the box's wrapper;
  // until one has arrived the newline stays, so a half-written message is never
  // sent by mistake.
  replyChanged(cx) {
    if (this.restoring) return;
    const text = String(this.threadInput.value() || "");
    const prev = this.replyPrev;
    const cursor = this.threadInput.selected_range().end;
    const added = text.length === prev.length + 1 && cursor >= 1 && text[cursor - 1] === "\n" && text.slice(0, cursor - 1) + text.slice(cursor) === prev;
    // A textarea may type the Tab itself before the key handler sees it: with the
    // @ list open, take the tab character back and insert the entry instead.
    const grew = text.length - prev.length;
    const typed = grew > 0 && cursor >= grew ? text.slice(cursor - grew, cursor) : "";
    const tabbed = grew > 0 && cursor >= grew && text.slice(0, cursor - grew) + text.slice(cursor) === prev && (typed === "\t" || /^ {2,8}$/.test(typed));
    if (tabbed && this.mention && this.mention.items.length && this.mention.input === this.threadInput) {
      this.restoring = true;
      this.threadInput.set_value(prev);
      this.threadInput.set_selected_range({ start: cursor - grew, end: cursor - grew });
      this.restoring = false;
      this.replyPrev = prev;
      this.acceptMention(this.mention.sel, cx);
      return;
    }
    if (added && this.modsLive && !this.shiftDown) {
      this.restoring = true;
      this.threadInput.set_value(prev);
      this.threadInput.set_selected_range({ start: cursor - 1, end: cursor - 1 });
      this.restoring = false;
      this.replyPrev = prev;
      this.updateMention(cx);
      this.replyEnter(cx);
      return;
    }
    this.replyPrev = text;
    this.updateMention(cx);
  }

  // An @ just before the cursor, with the letters typed since, opens the list.
  updateMention(cx, input = this.threadInput) {
    const text = String(input.value() || "");
    const cursor = input.selected_range().end;
    const m = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, cursor));
    if (!m) {
      this.mention = null;
    } else {
      const start = cursor - m[2].length - 1;
      if (start === this.mentionOff) {
        this.mention = null;
      } else {
        const q = m[2].toLowerCase();
        const items = mentionCandidates(this.currentThread())
          .filter((c) => !q || c.name.toLowerCase().includes(q) || c.address.toLowerCase().startsWith(q))
          .slice(0, 8);
        const sel = this.mention && this.mention.start === start && this.mention.input === input ? Math.min(this.mention.sel, Math.max(0, items.length - 1)) : 0;
        this.mention = { start, cursor, items, sel, input };
      }
    }
    if (cx) cx.notify();
  }

  noteModifiers(m) {
    if (!m) return;
    this.modsLive = true;
    this.shiftDown = m.shift === true;
  }

  mentionKey(e, cx) {
    this.noteModifiers(e.modifiers);
    const mt = this.mention;
    if (!mt || !mt.items.length) return;
    const k = e.key;
    if (k === "down" || k === "up") {
      mt.sel = (mt.sel + (k === "down" ? 1 : mt.items.length - 1)) % mt.items.length;
      cx.stop_propagation();
      cx.notify();
    } else if (k === "escape") {
      this.mentionOff = mt.start;
      this.mention = null;
      cx.stop_propagation();
      cx.notify();
    } else if (k === "tab") {
      cx.stop_propagation();
      this.acceptMention(mt.sel, cx);
    }
  }

  mentionBlur(input, cx) {
    const mt = this.mention;
    if (!mt || !mt.items.length || mt.input !== input) return;
    if (this.menuPress && Date.now() - this.menuPress < 1500) return;
    this.acceptMention(mt.sel, cx);
  }

  acceptMention(i, cx) {
    this.menuPress = 0;
    const mt = this.mention;
    const it = mt && mt.items[i];
    if (!it) return;
    const input = mt.input || this.threadInput;
    const text = String(input.value() || "");
    const insert = `@${it.name} `;
    const next = text.slice(0, mt.start) + insert + text.slice(mt.cursor);
    const at = mt.start + insert.length;
    this.mention = null;
    input.set_value(next);
    input.set_selected_range({ start: at, end: at });
    input.focus();
    cx.notify();
  }

  openNewThread(cx) {
    this.newForm = { note: "" };
    this.mention = null;
    this.newTopic.set_value("");
    this.newWith.set_value("");
    this.newFirst.set_value("");
    cx.notify();
  }

  cancelNewThread(cx) {
    this.newForm = null;
    this.mention = null;
    cx.notify();
  }

  // office-say new "<topic>" --from you --to <each picked>, then the first
  // message as an ask. The owner is "you", so replies are read in the view.
  startNewThread(cx) {
    if (this.threadBusy || !this.newForm) return;
    const topic = String(this.newTopic.value() || "").replace(/\s+/g, " ").trim();
    if (!topic) {
      this.newForm.note = "Give the thread a topic.";
      cx.notify();
      return;
    }
    const known = mentionCandidates(null);
    const to = [];
    const unknown = [];
    for (const m of String(this.newWith.value() || "").matchAll(/@([^\s@]+)/g)) {
      const q = m[1].toLowerCase();
      const hit = known.find((c) => c.name.toLowerCase() === q || c.address.toLowerCase() === q);
      if (!hit) unknown.push(m[1]);
      else if (!to.includes(hit.address)) to.push(hit.address);
    }
    if (unknown.length) {
      this.newForm.note = `Nobody called @${unknown[0]}. Pick from the list.`;
      cx.notify();
      return;
    }
    const first = String(this.newFirst.value() || "").trim();
    const live = shared("office.allowSend") === true;
    this.threadBusy = true;
    this.newForm.note = "";
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const made = await this.officeSay(["new", topic, "--from", "you", ...to.flatMap((a) => ["--to", a])]);
        const id = String(made.stdout || "").trim().split("\n").pop().trim();
        if (!/^th-/.test(id)) throw new Error("no thread id came back");
        if (first) await this.officeSay(["say", id, "ask", first, "--from", "you", "--split", ...(live ? [] : ["--quiet"])]);
        this.newForm = null;
        this.mention = null;
        this.sentIn = id;
        this.chase = { id, until: Date.now() + 8000, calm: 0 };
        this.pickThread(id, null);
        this.threadNote = "";
      } catch (e) {
        if (this.newForm) this.newForm.note = `Failed: ${e.message}`;
      }
      this.threadBusy = false;
      this.pollThreads(cx2);
      cx2.notify();
    });
  }

  // Send: the box is cleared, the message is shown and scrolled to in this frame,
  // and office-say runs behind it. If it fails, the message stays with a "not
  // sent" mark and its text goes back into the box.
  sayInThread(cx) {
    const chosen = this.currentThread();
    const text = String(this.threadInput.value() || "").trim();
    if (!chosen || !text) return;
    const kind = threadState(chosen) === "waiting" ? "answer" : "note";
    const live = shared("office.allowSend") === true;
    // --split: a long message from the person goes as numbered parts, never cut.
    const args = ["say", chosen.id, kind, text, "--from", "you", "--split", ...(live ? [] : ["--quiet"])];
    this.pending = this.pending.filter((p) => !(p.failed && p.id === chosen.id));
    this.threadNote = live ? "" : SAVED_NOT_SENT;
    this.sentIn = chosen.id;
    const entry = this.addPending(chosen, kind, text);
    this.threadInput.set_value("");
    this.mention = null;
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        await this.officeSay(args);
      } catch (e) {
        entry.failed = true;
        entry.msg = { ...entry.msg, failed: true };
        this.sentIn = null;
        this.chase = null;
        this.threadNote = `Failed: ${e.message}`;
        if (!String(this.threadInput.value() || "").trim()) this.threadInput.set_value(text);
        cx2.notify();
        return;
      }
      this.pollThreads(cx2);
      cx2.notify();
    });
  }

  // The docked column's ⋯ menu: open for one thread id, or closed (null).
  toggleDockMenu(id, cx) {
    this.dockMenu = id && this.dockMenu !== id ? id : null;
    if (!this.dockMenu) this.deleteArmed = null;
    if (cx) cx.notify();
  }

  // ⋯ › Mark done: the person closes the thread with a result of done, as
  // an agent's result would (office-say say ID result --state done).
  markThreadDone(cx) {
    const chosen = this.currentThread();
    if (!chosen) return;
    const live = shared("office.allowSend") === true;
    const args = ["say", chosen.id, "result", "Marked done.", "--state", "done", "--from", "you", ...(live ? [] : ["--quiet"])];
    cx.spawn(async (cx2) => {
      try {
        await this.officeSay(args);
        this.threadNote = "";
      } catch (e) {
        this.threadNote = `Failed: ${e.message}`;
      }
      this.pollThreads(cx2);
      cx2.notify();
    });
  }

  deleteThread(cx) {
    const chosen = this.currentThread();
    if (!chosen) return;
    if (this.deleteArmed !== chosen.id) {
      this.deleteArmed = chosen.id;
      cx.notify();
      return;
    }
    this.deleteArmed = null;
    this.threadId = null;
    setShared("office.threadChosen", null);
    setShared("office.threadDockedOn", null);
    cx.spawn((cx2) => this.threadAction(cx2, ["rm", chosen.id]));
  }

  // The dialog that says what to do when macOS blocks the folder.
  openAccessHelp() {
    openOverlay({
      mod: "office",
      props: { role: "access", dir: this.access?.dir || "" },
      kind: "dialog",
      width: 460,
      height: 430,
      frame: "none",
    });
  }

  // From that dialog: the Full Disk Access list in System Settings.
  openFullDisk(cx) {
    cx.spawn(async () => {
      try {
        await exec("open", [FULL_DISK_URL]);
      } catch {
        /* the dialog's steps say where it is */
      }
    });
  }

  // True when the floor band is pinned to the rail. Read during render so the
  // button follows layout() (including a collapse Herdr restored at start).
  floorIsCollapsed() {
    try {
      return floorCollapsed(layout());
    } catch {
      return false;
    }
  }

  // 0: the floor collapsed, 1: both, 2: the terminal collapsed.
  railPos() {
    try {
      return railPosition(layout());
    } catch {
      return 1;
    }
  }

  // The rail's arrows. dir -1 (up) gives the terminal more room, +1 (down) the
  // office. The open split is remembered when leaving the middle.
  moveRail(dir) {
    if (checking()) return;
    let root = null;
    try {
      root = layout();
    } catch {
      return;
    }
    if (!findNode(root, TOP_ID)) return;
    const plan = movePlan(root, dir, readJson(FLOOR_STORE));
    if (!plan) return;
    if (plan.save) writeJson(FLOOR_STORE, plan.save);
    for (const args of plan.resizes) run("layout.resize", args);
  }

  // Collapse pins office-top to the rail. Expand puts back the split that was
  // saved first, or the layout file's weights when nothing was saved.
  toggleFloor() {
    if (checking()) return;
    let root = null;
    try {
      root = layout();
    } catch {
      return;
    }
    if (!findNode(root, TOP_ID)) return;
    if (floorCollapsed(root)) {
      for (const args of expandPlan(readJson(FLOOR_STORE))) run("layout.resize", args);
      return;
    }
    const saved = rememberSplit(root);
    if (saved) writeJson(FLOOR_STORE, saved);
    run("layout.resize", collapseArgs());
  }

  render() {
    // The look: whatever theme is saved, applied before anything draws.
    let app = null;
    let set = null;
    try { app = appTheme(); } catch { /* no app theme to follow */ }
    try { set = settings(); } catch { /* no settings to read */ }
    applyTheme(this.themeId(), app, set);
    // Padding under the panes, as wide as the gaps beside them.
    if (this.role === "foot") return div().size_full().bg(C.foot);
    // Only the floor shrinks to fit; every other view is drawn at K.
    if (this.role !== "floor") setScale(K);
    if (this.role === "header") return drawHeader(this);
    if (this.role === "rail") return drawRail(this);
    if (this.role === "pane") return drawPane(this);
    if (this.role === "hire") return drawHire(this);
    if (this.role === "newspace") return drawNewSpace(this);
    if (this.role === "spacesettings") return drawSpaceSettings(this);
    if (this.role === "hirelimit") return drawHireLimit(this);
    if (this.role === "kirotools") return drawKiroTools(this);
    if (this.role === "settings") return drawSettings(this);
    if (this.role === "update") return drawUpdate(this);
    if (this.role === "schedules") return drawSchedules(this);
    if (this.role === "standup") return drawStandup(this);
    if (this.role === "access") return drawAccess(this);
    if (this.role === "threads") return this.docked ? drawThreadsDocked(this) : drawThreads(this);
    if (this.role === "spaces") return drawSpaces(this);
    if (this.role === "team") return drawTeam(this);
    if (this.role === "tour") return drawTour(this);
    if (this.role === "themes") return drawThemes(this);
    if (this.role === "helper") return drawHelperView(this);
    if (this.role === "graph") return drawGraph(this);
    if (this.role === "artifacts") return drawArtifacts(this);
    // A role this copy does not know (a newer layout's) draws nothing, not a second floor.
    if (this.role !== "floor") return div().size_full();
    // The floor block's second view: the Agent Graph in the floor's place. The
    // floor's own drawing (and its model) is skipped while it shows; its timer
    // keeps publishing what the graph and the rails read.
    if (viewNow() === "graph") {
      setScale(K);
      // A desk's card floats over the graph, exactly as it does over the floor.
      let card = null;
      if (this.selected) {
        this.model = this.floorModel();
        // Below the graph's bar, so Fit and the pop-out stay in reach.
        card = cardOverlay(this.model, this, 40);
      }
      return drawGraph(this, { embedded: true, card, keys: (el) => withFloorKeys(el, this.selected ? this.model : null, this) });
    }
    this.model = this.floorModel();
    return drawFloor(this.model, this);
  }
}
