// The Artifacts view: the list with its filters, and the viewer for one
// artifact. Drawn in the panel tab (role "artifacts") or in a window it is
// popped out to. The state lives on the view (`view.art`); reading and writing
// is main.js. Plain data and words come from artifactui.js.

import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { shared, agents, spaces } from "herdr";
import { C } from "./theme.js";
import { artifactWho, resizable, skinKey, skinText } from "./draw.js";
import { savedName } from "./threads.js";
import { scaleNow } from "./scale.js";
import { truncate } from "./text.js";
import { fmtBytes, hostOf, liveEntries } from "./artifacts.js";
import { progressWords } from "./artifactfetch.js";
import { deleteChoices, choiceLabel } from "./artifactdelete.js";
import { listRows, pageRows, filterChoices, filterKey, filtersOn, NO_FILTERS, ageWord, lineDiff, foldChanges, patchRows, patchFiles, codeWindow, splitTables, KIND_WORD, iconOf, closeTip, isPage, viewKind } from "./artifactui.js";
import { safeHref } from "./pagehtml.js";

const SM = 13;
const TYPE = { xs: SM - 2, sm: SM, md: SM + 1, lg: SM + 3 };
const ts = (name) => (TYPE[name] || SM) / (scaleNow() || 1);
const MONO = "Geist Mono";
const ICONS = "mods/office/assets/icons";

// The view's state: the three filters (artifactui.js cleanFilters), the thread
// chip, which filter's list is open (menu), pages and the open artifact.
export const artState = () => ({ ...NO_FILTERS, thread: null, menu: null, pages: 1, open: null });

const stop = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

const entriesShared = () => {
  const list = shared("office.artifacts");
  return Array.isArray(list) ? list : [];
};

// The office's own key look (draw.js skinKey): Starship's pills, Cyberpunk's
// notched neon frames and Retro's amber boxes, and the plain chip in the
// other themes. `on` marks the picked one (a filter, the shown version),
// `accent` the one main action. `under` is what is behind the key, for
// Cyberpunk's cut corner.
function button(id, label, onClick, { on = false, tip = null, accent = false, under = C.card } = {}) {
  const base = div().id(id).when(!!tip, (el) => el.tooltip(tip)).on_click((_e, cx) => onClick(cx));
  return skinKey(base, { on, go: accent, under, h: 24, px: 8 },
    (sk) => [skinText(sk, label, "xs", 700)],
    // The picked one also gets an edge: in Light, pick and chip are too close to tell apart.
    (el) => el.h(24).px(8).flex().flex_none().items_center().justify_center().rounded(6).cursor_pointer()
      .border(1).border_color(on && !accent ? C.dim : "#00000000")
      .bg(accent ? C.accent : on ? C.pick : C.chip).hover((s) => s.bg(accent ? C.accent : C.hover))
      .child(div().text_size(ts("xs")).font_weight(700).text_color(accent ? C.accentInk : on ? C.ink : C.soft).child(label)));
}

function iconButton(id, icon, tip, onClick, { under = C.card } = {}) {
  const base = div().id(id).tooltip(tip).on_click((_e, cx) => onClick(cx));
  return skinKey(base, { under, h: 24, px: 7 },
    (sk) => [svg(`${ICONS}/${icon}`).size(13).text_color(sk.ink)],
    (el) => el.h(24).w(28).flex().flex_none().items_center().justify_center().rounded(6).cursor_pointer()
      .bg(C.chip).hover((s) => s.bg(C.hover))
      .child(svg(`${ICONS}/${icon}`).size(13).text_color(C.soft)));
}

function kindMark(kind) {
  return div().flex_none().w(28).h(28).flex().items_center().justify_center().rounded(6).bg(C.chip)
    .child(svg(iconOf(kind)).size(15).text_color(C.soft));
}

// The author as the floor names them (the desk or helper), not the address.
// The author as the floor names them, else the name a thread kept, else "a closed desk": never the address.
const whoOf = (e) => {
  const w = artifactWho(e.by, e.name || null, e.machine || null);
  if (w !== e.by || e.by === "you") return w;
  return threadSavedName(e.machine ? `${e.machine}/${e.by}` : e.by) || "a closed desk";
};

function head(view, title, left = [], right = []) {
  const popped = !!view.popped;
  return h_flex().flex_none().h(38).px(10).gap(8).items_center().border_b(1).border_color(C.line)
    .children(left)
    .child(div().flex_1().min_w(0).text_size(ts("md")).font_weight(800).text_color(C.ink).child(title))
    .children(right)
    .child(popped
      ? iconButton("artifacts-dock", "dock.svg", "Dock back into the panel", () => view.dockArtifacts())
      : iconButton("artifacts-popout", "popout.svg", "Pop out to a window", () => view.popOutArtifacts()))
    // Like the Threads view's: puts the panel away (the window: closes it).
    .child(iconButton("artifacts-close", "close.svg", closeTip(popped), () => view.closeArtifacts()));
}

// ---- The list ----------------------------------------------------------------

// What the entries do not say, from the floor as it is now: where a desk is
// (for artifacts made before spaces were recorded), a space's name, and a
// desk's floor name.
// The name a thread kept for an address (the desk or helper as it was named there),
// for one whose terminal is gone. An artifact on another machine is keyed machine/address.
function threadSavedName(key) {
  const list = shared("office.threads");
  if (!Array.isArray(list)) return null;
  const cut = String(key).indexOf("/");
  const bare = cut > 0 ? String(key).slice(cut + 1) : String(key);
  for (const t of list) {
    const s = savedName(t, key) || savedName(t, bare);
    if (s && s.name && s.name !== key && s.name !== bare) return s.name;
  }
  return null;
}

function filterCtx() {
  const ag = Array.isArray(agents()) ? agents() : [];
  const sp = Array.isArray(spaces()) ? spaces() : [];
  return {
    // A remote desk is keyed machine/address, and where it is comes back qualified the same way.
    spaceOf: (key) => {
      const s = (ag.find((a) => a && a.address === key) || {}).space || null;
      const cut = String(key).indexOf("/");
      return s && cut > 0 && !String(s).includes("/") ? `${key.slice(0, cut)}/${s}` : s;
    },
    // A space on another machine is listed with its machine; its id here is machine/id.
    spaceName: (id) => (sp.find((x) => x && (x.id === id || (x.machine && `${x.machine}/${x.id}` === id))) || {}).name || null,
    threadName: (key) => threadSavedName(key),
    // A desk on another machine is keyed machine/address; its name is the one that machine's floor gives it.
    deskName: (key) => {
      const cut = String(key).indexOf("/");
      const machine = cut > 0 ? key.slice(0, cut) : null;
      const by = cut > 0 ? key.slice(cut + 1) : key;
      const w = artifactWho(by, null, machine);
      return w && w !== by && w !== "someone" ? w : null;
    },
  };
}

const idOf = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");

// One row of an open filter list: its name, its count, picked or not.
function choiceRow(id, label, count, on, pick, indent = 0) {
  return stop(h_flex().id(id).gap(6).items_center().pl(8 + indent).pr(8).h(24).rounded(5).cursor_pointer()
    .bg(on ? C.pick : "#00000000").hover((x) => x.bg(C.hover))
    .on_click((_e, cx) => pick(cx))
    .child(div().flex_1().min_w(0).truncate().text_size(ts("sm")).text_color(on ? C.ink : C.soft).child(label))
    .child(div().flex_none().text_size(ts("xs")).text_color(C.dim).child(String(count))));
}

// Type | Desk | Space: three dropdown keys side by side, a "clear" key when any
// is set, and under them the open one's choices with their counts (a choice
// with nothing under the other two filters is left out). Desks list their
// helpers under them.
function filterBar(view, entries, ctx) {
  const st = view.art;
  const ch = filterChoices(entries, st, ctx);
  const total = (list) => list.reduce((n, x) => n + x.count, 0);
  const set = (patch) => (cx) => view.artSet({ ...patch, menu: null, pages: 1 }, cx);
  const key = (which, on) => {
    const k = filterKey(which, st, ch);
    return button(`art-filter-${which}`, `${k.label} ▾`, (cx) => view.artSet({ menu: st.menu === which ? null : which }, cx), { on, tip: k.tip });
  };
  // One row, never wrapped: a set key shows only its value (filterKey), and clear is a small × key.
  const row = h_flex().flex_none().px(10).py(6).gap(4).items_center().overflow_hidden()
    .child(key("type", st.type !== "all"))
    .child(key("desk", !!(st.desk || st.author)))
    .child(key("space", !!st.space))
    .when(filtersOn(st), (el) => el.child(button("art-filters-clear", "×", set({ ...NO_FILTERS }), { tip: "Clear filters" })));
  let list = null;
  if (st.menu === "type") {
    list = ch.type.map((t) => choiceRow(`art-type-${t.id}`, t.label, t.count, st.type === t.id, set({ type: t.id })));
  } else if (st.menu === "desk") {
    list = [choiceRow("art-desk-all", "All", total(ch.desk), !st.desk && !st.author, set({ desk: null, author: null }))];
    for (const d of ch.desk) {
      if (d.key) list.push(choiceRow(`art-desk-${idOf(d.key)}`, d.name, d.count, st.desk === d.key, set({ desk: d.key, author: null })));
      for (const h of d.helpers) list.push(choiceRow(`art-author-${idOf(h.key)}`, `› ${h.name}`, h.count, st.author === h.key, set({ author: h.key, desk: null }), 14));
    }
  } else if (st.menu === "space") {
    list = [choiceRow("art-space-all", "All", total(ch.space), !st.space, set({ space: null })),
      ...ch.space.map((x) => choiceRow(`art-space-${idOf(x.id)}`, x.name, x.count, st.space === x.id, set({ space: x.id })))];
  }
  const extra = st.thread
    ? h_flex().flex_none().px(10).pb(6).gap(4).items_center().child(button("art-thread", `Thread ${truncate(st.thread, 16)}  ×`, (cx) => view.artSet({ thread: null, pages: 1 }, cx), { on: true, tip: "Show every thread again" }))
    : null;
  return v_flex().flex_none().child(row)
    .when(!!list, (el) => el.child(v_flex().id(`art-menu-${st.menu}`).mx(10).mb(6).p(4).gap(1).rounded(8).bg(C.input).border(1).border_color(C.line).max_h(260).overflow_y_scrollbar().children(list || [])))
    .when(!!extra, (el) => el.child(extra));
}

function listRow(view, e, fresh) {
  const meta = [KIND_WORD[viewKind(e)] || e.kind, e.kind === "link" ? hostOf(e.url || "") : e.kind === "diff" || e.kind === "image" || e.kind === "file" ? `v${e.v}` : `v${e.v}`, whoOf(e), e.machine ? `on ${e.machine}` : null].filter(Boolean).join(" · ");
  return stop(h_flex().id(`art-row-${e.id}`).w_full().px(8).py(6).gap(8).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(C.hover))
    .on_click((_e, cx) => view.openArtifact(e.id, null, e.machine || null, cx))
    .child(kindMark(viewKind(e)))
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(div().text_size(ts("sm")).font_weight(700).text_color(C.ink).truncate().child(e.title))
      .child(div().text_size(ts("xs")).text_color(C.dim).truncate().child(meta)))
    .on_hover((on, cx) => view.artHover(`${e.machine || ""}/${e.id}`, on, cx))
    .child(v_flex().flex_none().items_end().gap(2)
      // The delete key takes the place of the age while the row is hovered.
      .child(view.art.hover === `${e.machine || ""}/${e.id}`
        ? iconButton(`art-row-del-${e.id}`, "trash.svg", "Delete this artifact", (cx) => { cx.stop_propagation(); view.askDeleteArtifact(e.id, e.machine || null, cx); })
        : div().text_size(ts("xs")).text_color(C.dim).child(ageWord(e.updated)))
      .when(fresh, (el) => el.child(div().px(5).h(14).flex().items_center().rounded(7).bg(C.accent).text_size(ts("xs") - 1).font_weight(800).text_color(C.accentInk).child("new")))));
}

function drawList(view) {
  const st = view.art;
  const all = entriesShared();
  const ctx = filterCtx();
  const rows = listRows(all, st, ctx);
  const { shown, hidden } = pageRows(rows, st.pages);
  const was = shared("office.artifacts.seen")?.was;
  const live = liveEntries(all).length;
  const body = !live
    ? v_flex().flex_1().items_center().justify_center().gap(6).px(20)
      .child(div().text_size(ts("md")).font_weight(700).text_color(C.soft).child("Nothing here yet"))
      .child(div().text_size(ts("sm")).text_color(C.dim).text_center().child("When an agent saves a document, image, diff, file or link for you, it shows up here."))
    : !rows.length
      ? v_flex().flex_1().items_center().justify_center().gap(6).px(20)
        .child(div().text_size(ts("sm")).text_color(C.dim).child("Nothing matches these filters."))
        .child(button("art-clear", "Clear filters", (cx) => view.artSet({ ...NO_FILTERS, thread: null, menu: null, pages: 1 }, cx)))
      : div().id("art-list").flex_1().min_h(0).overflow_y_scrollbar()
        .child(v_flex().p(8).gap(2)
          .children(shown.map((e) => listRow(view, e, Number.isFinite(was) && e.updated > was)))
          .when(hidden > 0, (el) => el.child(h_flex().justify_center().pt(6).child(button("art-more", `Show ${Math.min(hidden, 20)} more (${hidden} left)`, (cx) => view.artSet({ pages: st.pages + 1 }, cx))))));
  return v_flex().id("office-artifacts").size_full().bg(C.card).text_color(C.ink)
    .child(head(view, `Artifacts${live ? `  ${live}` : ""}`))
    .child(filterBar(view, all, ctx))
    .child(body);
}

// ---- The viewer ----------------------------------------------------------------

const meta = (text) => div().text_size(ts("xs")).text_color(C.dim).child(text);

function versionStrip(view, art, open) {
  const vs = art.versions || [];
  if (vs.length < 2) return null;
  return h_flex().id("art-versions").flex_none().px(10).py(4).gap(4).items_center().flex_wrap()
    .child(div().text_size(ts("xs")).text_color(C.dim).child("Versions"))
    .children(vs.map((v) => v.pruned
      ? div().px(6).h(22).flex().items_center().rounded(6).text_size(ts("xs")).text_color(C.dim).tooltip("Dropped to keep the store small").child(`v${v.n}`)
      : button(`art-v-${v.n}`, `v${v.n}`, () => view.openArtifact(art.id, v.n, open.machine), { on: v.n === open.v, tip: `${artifactWho(v.by, null, open.machine)} · ${ageWord(v.at)}${v.note ? ` · ${v.note}` : ""}` })))
    .when(open.v > 1 && !vs.find((v) => v.n === open.v - 1)?.pruned && ["markdown", "text", "code"].includes(art.kind), (el) => el
      .child(button("art-changes", open.changes ? "Show the text" : `Changes from v${open.v - 1}`, () => view.artChanges(), { on: !!open.changes })));
}

function lineRow(n, text, color = C.ink, bg = null) {
  return h_flex().w_full().gap(8).px(6).bg(bg || "#00000000")
    .child(div().flex_none().w(34).text_size(ts("xs")).font_family(MONO).text_color(C.dim).text_right().child(n === null ? "" : String(n)))
    .child(div().flex_1().min_w(0).text_size(ts("xs")).font_family(MONO).text_color(color).child(text === "" ? " " : text));
}

// An artifact on another machine while its bytes come over (artifactfetch.js),
// or why they could not, with Retry. Null once it is here: it then draws as a
// local one, from the copy.
function remoteState(view, open) {
  if (!open.machine) return null;
  if (open.state === "loading") {
    const p = open.progress;
    const part = p && p.total > 0 ? Math.max(0, Math.min(1, p.done / p.total)) : 0;
    return v_flex().flex_1().items_center().justify_center().gap(8).px(20)
      .child(h_flex().gap(8).items_center()
        .child(div().size(8).rounded(4).bg(C.accent).loop("opacity", { from: 1, to: 0.2, period: 900 }))
        .child(div().text_size(ts("md")).font_weight(700).text_color(C.soft).child(`Loading from ${open.machine}…`)))
      .when(!!progressWords(p), (el) => el
        .child(div().w(180).h(4).rounded(2).bg(C.chip).child(div().h(4).rounded(2).bg(C.accent).w(Math.round(180 * part))))
        .child(div().text_size(ts("xs")).text_color(C.dim).child(progressWords(p))));
  }
  if (open.state === "failed") {
    const err = open.error || {};
    return v_flex().flex_1().items_center().justify_center().gap(6).px(20)
      .child(div().text_size(ts("md")).font_weight(700).text_color(C.soft).child(err.title || "Couldn't open this one"))
      .child(div().text_size(ts("sm")).text_color(C.dim).text_center().child(err.message || open.why || ""))
      .child(h_flex().pt(4).child(button("art-retry", "Retry", () => view.openArtifact(open.id, open.v || null, open.machine), { accent: true })));
  }
  return null;
}

function textBody(view, art, open) {
  const far = remoteState(view, open);
  if (far) return far;
  if (open.state === "loading") return stateLine("Loading…");
  if (open.state === "failed") return stateLine("Couldn't open this one", open.why || "");
  if (open.changes) return changesBody(open);
  if (art.kind === "markdown") {
    return div().id("art-body").flex_1().min_h(0).overflow_y_scrollbar()
      .child(v_flex().p(12).gap(8).children(splitTables(open.text || "").map((seg, n) => (seg.t === "table"
        ? tableBlock(seg, n)
        // The text view takes the office's ink, not the app's own default colour, so it reads on every theme.
        : div().text_size(ts("sm")).text_color(C.ink).child(TextView.markdown(`art-md-${n}`, seg.text).raw_html(false).selectable(true).text_color(C.ink))))));
  }
  if (art.kind === "diff") return diffBody(open);
  const w = codeWindow(open.text || "", open.pages || 1);
  return div().id("art-body").flex_1().min_h(0).overflow_y_scrollbar()
    .child(v_flex().py(6)
      .children(w.lines.map((s, i) => lineRow(i + 1, s)))
      .when(w.more > 0, (el) => el.child(h_flex().justify_center().py(8).child(button("art-lines-more", `Show ${Math.min(w.more, 300)} more lines (${w.more} left)`, () => view.artMoreLines())))));
}

// A markdown table in the theme's colours (see splitTables).
function tableBlock(seg, n) {
  const cell = (text, head, last) => div().flex_1().min_w(0).px(8).py(5).border_r(last ? 0 : 1).border_color(C.line).text_size(ts("sm")).font_weight(head ? 700 : 400).text_color(C.ink).child(text);
  const row = (cells, head, key) => h_flex().id(`art-tbl-${n}-${key}`).w_full().border_b(1).border_color(C.line).bg(head ? C.chip : "#00000000")
    .children(cells.map((c, k) => cell(c, head, k === cells.length - 1)));
  return v_flex().w_full().rounded(6).border(1).border_color(C.line).overflow_hidden()
    .child(row(seg.head, true, "h"))
    .children(seg.rows.map((r, k) => row(r, false, k)));
}

function changesBody(open) {
  const rows = foldChanges(lineDiff(open.prev || "", open.text || ""));
  if (!rows.length) return stateLine("No changes", "The text is the same as the version before.");
  return div().id("art-body").flex_1().min_h(0).overflow_y_scrollbar()
    .child(v_flex().py(6).children(rows.map((r) => r.t === "skip"
      ? div().px(6).py(2).text_size(ts("xs")).text_color(C.dim).child(`… ${r.n} unchanged ${r.n === 1 ? "line" : "lines"}`)
      : lineRow(r.t === "add" ? "+" : r.t === "del" ? "−" : null, r.s, r.t === "add" ? C.good : r.t === "del" ? C.bad : C.soft, r.t === "add" ? "#5ce08a14" : r.t === "del" ? "#ef6b4314" : null))));
}

function diffBody(open) {
  const files = patchFiles(open.text || "");
  const rows = patchRows(open.text || "").filter((r) => !(r.t === "meta" && /^(---|\+\+\+) /.test(r.s))).slice(0, 1200);
  return div().id("art-body").flex_1().min_h(0).overflow_y_scrollbar()
    .child(v_flex().py(6)
      .when(files.length > 1, (el) => el.child(v_flex().px(10).pb(6).gap(2).children(files.map((f) => h_flex().gap(8).child(div().flex_1().min_w(0).text_size(ts("xs")).text_color(C.ink).truncate().child(f.name)).child(div().text_size(ts("xs")).font_family(MONO).text_color(C.good).child(`+${f.add}`)).child(div().text_size(ts("xs")).font_family(MONO).text_color(C.bad).child(`−${f.del}`))))))
      .children(rows.map((r) => r.t === "file"
        ? div().px(6).pt(8).pb(2).text_size(ts("xs")).font_weight(800).text_color(C.ink).child(r.s)
        : r.t === "hunk" || r.t === "meta"
          ? div().px(6).text_size(ts("xs")).font_family(MONO).text_color(C.dim).child(r.s)
          : lineRow(r.t === "add" ? "+" : r.t === "del" ? "−" : null, r.s, r.t === "add" ? C.good : r.t === "del" ? C.bad : C.soft, r.t === "add" ? "#5ce08a14" : r.t === "del" ? "#ef6b4314" : null))));
}

function stateLine(title, why = "") {
  return v_flex().flex_1().items_center().justify_center().gap(6).px(20)
    .child(div().text_size(ts("md")).font_weight(700).text_color(C.soft).child(title))
    .when(!!why, (el) => el.child(div().text_size(ts("sm")).text_color(C.dim).text_center().child(why)));
}

function linkPage(view, art, open) {
  const url = art.url || open.entry?.url || "";
  const shares = (art.shared || []).slice(-5).reverse();
  return v_flex().id("art-link").flex_1().min_h(0).p(16).gap(10)
    .child(div().text_size(ts("lg")).font_weight(800).text_color(C.accent).child(hostOf(url)))
    .child(div().text_size(ts("xs")).font_family(MONO).text_color(C.dim).child(truncate(url, 90)))
    .child(h_flex().gap(6)
      .child(button("art-link-open", "Open in browser", () => view.openLink(url), { accent: true }))
      .child(button("art-link-copy", "Copy link", () => view.copyText(url))))
    .when(shares.length > 0, (el) => el.child(v_flex().gap(2).pt(6)
      .child(div().text_size(ts("xs")).font_weight(700).text_color(C.soft).child("Shared by"))
      .children(shares.map((s) => meta(`${artifactWho(s.by, null, open.machine)} · ${ageWord(s.at)}`)))));
}

function imageBody(view, open) {
  const far = remoteState(view, open);
  if (far) return far;
  if (open.state === "loading") return stateLine("Loading…");
  if (!open.shown) return stateLine("Couldn't find the picture", "");
  // Drawn at its own proportions, as wide as the view allows.
  const room = view.popped ? 470 : 330;
  const size = open.size || { w: 4, h: 3 };
  const scale = Math.min(1, room / size.w, 560 / size.h);
  const w = Math.max(1, Math.round(size.w * scale));
  const h = Math.max(1, Math.round(size.h * scale));
  return div().id("art-body").flex_1().min_h(0).overflow_y_scrollbar()
    .child(v_flex().p(10).gap(6)
      .child(div().flex_none().w(w).h(h).rounded(6).overflow_hidden().child(image(open.shown).w(w).h(h)))
      .child(meta(`${size.w} × ${size.h}${scale < 1 ? " · shown smaller" : ""}`)));
}

// A web page (artifactui.js isPage): drawn by the text view from a cleaned copy
// (pagehtml.js: no script, style, frame or object, no event attribute, links to
// http, https and mailto only, pictures as their alt text), in the office's
// ink, its tables in the theme's colours. Links go through the same opener as a
// link artifact. A big page is drawn a part at a time (pagehtml.js pagePart),
// so a render stays inside its budget; the browser has the whole page. "View
// source" shows it as code.
function pageBody(view, art, open) {
  const far = remoteState(view, open);
  if (far) return far;
  if (open.state === "loading") return stateLine("Loading…");
  if (open.state === "failed") return stateLine("Couldn't open this one", open.why || "");
  if (open.source) return textBody(view, { ...art, kind: "code" }, open);
  // The part is cleaned and split in tasks of its own (main.js preparePage),
  // never in a render: a big page's cleaning ran past the render budget.
  const part = open.part || 1;
  const pv = open.partView && open.partView.part === part && open.partView.text === open.text ? open.partView : null;
  if (!pv) return stateLine("Getting the page ready…");
  const empty = !pv.segs.length;
  const link = (url) => {
    if (safeHref(url) && !String(url).startsWith("#")) view.openLink(url);
  };
  const more = pv.parts > 1;
  return div().id("art-body").flex_1().min_h(0).overflow_y_scrollbar()
    .child(v_flex().p(12).gap(8)
      .when(empty, (el) => el.child(div().text_size(ts("sm")).text_color(C.dim).child("This part of the page has no text of its own.")))
      .children(pv.segs.map((seg, n) => (seg.t === "table"
        ? pageTable(seg, `${part}-${n}`)
        : div().text_size(ts("sm")).text_color(C.ink).child(TextView.html(`art-page-${part}-${n}`, seg.html).selectable(true).text_color(C.ink).on_link_click(link)))))
      .when(more, (el) => el.child(h_flex().justify_center().gap(6).pt(4)
        .when(pv.part > 1, (e2) => e2.child(button("art-page-prev", "Previous part", (cx) => view.artPagePart(-1, cx))))
        .when(pv.part < pv.parts, (e2) => e2.child(button("art-page-next", `Next part (${pv.part + 1} of ${pv.parts})`, (cx) => view.artPagePart(1, cx))))))
      .when(more || pv.cut || !!open.cut || !!pv.segs.dropped, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).text_center()
        .child(`${more ? `Part ${pv.part} of ${pv.parts} of this page. ` : "Only the start of this page is shown here. "}Open it in the browser for the full page.`))));
}

// A table from a page, drawn like a markdown table (tableBlock), with or without a header row.
function pageTable(seg, key) {
  const cell = (text, head, last) => div().flex_1().min_w(0).px(8).py(5).border_r(last ? 0 : 1).border_color(C.line).text_size(ts("sm")).font_weight(head ? 700 : 400).text_color(C.ink).child(text || " ");
  const row = (cells, head, k) => h_flex().id(`art-ptbl-${key}-${k}`).w_full().border_b(1).border_color(C.line).bg(head ? C.chip : "#00000000")
    .children(cells.map((c, i) => cell(c, head, i === cells.length - 1)));
  return v_flex().w_full().rounded(6).border(1).border_color(C.line).overflow_hidden()
    .when(!!seg.head, (el) => el.child(row(seg.head, true, "h")))
    .children(seg.rows.map((r, k) => row(r, false, k)));
}

function fileBody(view, art, open, v) {
  const far = remoteState(view, open);
  if (far) return far;
  return v_flex().flex_1().items_center().justify_center().gap(6).px(20)
    .child(div().text_size(ts("md")).font_weight(700).text_color(C.soft).child(v?.name || art.title))
    .child(div().text_size(ts("sm")).text_color(C.dim).child(`${fmtBytes(v?.size || 0)}${v?.mime ? ` · ${v.mime}` : ""}`))
    .child(div().text_size(ts("xs")).text_color(C.dim).text_center().child("No preview for this kind of file. Open it, or save a copy to Downloads."))
    .when(!!open.machine, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).text_center().child(`A copy brought from ${open.machine}: Open, Save and Reveal use it.`)));
}

function drawViewer(view) {
  const open = view.art.open;
  const art = open.doc;
  const back = iconButton("art-back", "chevron-left.svg", "Back to the list", () => view.closeArtifact());
  if (!art) {
    return v_flex().id("office-artifacts").size_full().bg(C.card).text_color(C.ink)
      .child(head(view, open.entry?.title || "Artifact", [back]))
      .child(open.state === "failed" ? remoteState(view, open) || stateLine("Couldn't open this one", open.why || "") : stateLine(open.machine ? `Loading from ${open.machine}…` : "Loading…"));
  }
  const v = (art.versions || []).find((x) => x.n === open.v) || null;
  const link = art.kind === "link";
  const page = isPage(art, v);
  // On another machine, the actions wait for the copy (artifactfetch.js).
  const remote = !!open.machine && open.state !== "ok";
  const actions = h_flex().flex_none().px(10).py(6).gap(4).items_center().flex_wrap().border_b(1).border_color(C.line)
    .when(!link && !remote && !!v && page, (el) => el
      .child(button("art-page-browser", "Open in browser", () => view.openPageInBrowser(), { accent: true, tip: "Open this copy in the default browser" }))
      .child(button("art-page-source", "View source", () => view.artToggleSource(), { on: !!open.source, tip: open.source ? "Show the page again" : "The page's HTML as text" })))
    .when(!link && !remote && !!v, (el) => el
      .child(button("art-copy", "Copy", () => view.copyArtifact(), { tip: art.kind === "image" || (art.kind === "file" && !page) ? "Put the file on the clipboard" : "Put the text on the clipboard" }))
      .when(!page, (e2) => e2.child(button("art-open", "Open", () => view.openStored(), { tip: "Open with the app that handles it" })))
      .child(button("art-save", "Save to Downloads", () => view.saveStored()))
      .child(button("art-reveal", "Reveal in Finder", () => view.revealStored())))
    .when(!!open.note, (el) => el.child(div().text_size(ts("xs")).font_weight(700).text_color(C.good).child(open.note)));
  const sub = [KIND_WORD[viewKind(art, v)] || art.kind, link ? null : `v${open.v}`, artifactWho(art.author, art.authorName, open.machine), ageWord(v?.at || art.updated), link ? null : fmtBytes(v?.size || 0), open.machine ? `on ${open.machine}` : null].filter(Boolean).join(" · ");
  const body = link ? linkPage(view, art, open)
    : page ? pageBody(view, art, open)
    : art.kind === "image" ? imageBody(view, open)
      : art.kind === "file" ? fileBody(view, art, open, v)
        : textBody(view, art, open);
  return v_flex().id("office-artifacts").size_full().bg(C.card).text_color(C.ink)
    .child(head(view, art.title, [back], [iconButton("art-delete", "trash.svg", "Delete this artifact", (cx) => view.askDeleteArtifact(art.id, open.machine, cx))]))
    .child(h_flex().flex_none().px(10).py(4).child(meta(sub)))
    // The note wraps: as one row's only child with no width of its own it ran off the right edge.
    .when(!!v?.note, (el) => el.child(h_flex().flex_none().w_full().px(10).pb(4).child(div().flex_1().min_w(0).text_size(ts("xs")).line_height(1.4).text_color(C.soft).child(v.note))))
    .child(versionStrip(view, art, open) || div())
    .when(link ? !!open.note : true, (el) => el.child(actions))
    .child(body);
}

// The confirm: a card over the view, like the Threads window's delete confirm.
// When there are several versions it offers the shown one or all of them.
function confirmCard(view) {
  const c = view.art.confirm;
  const choices = deleteChoices(c.doc);
  const waiting = !c.doc;
  const key = (id, label, onClick, o = {}) => button(id, label, onClick, o);
  const card = v_flex().id("art-confirm").w(300).max_w_full().p(14).gap(10).rounded(10).bg(C.card).border(1).border_color(C.line)
    .child(div().text_size(ts("md")).font_weight(800).text_color(C.ink).child(`Delete ${truncate(c.title, 34)}?`))
    .child(div().text_size(ts("xs")).line_height(1.4).text_color(c.error ? C.bad : C.dim).child(c.error || (c.machine ? `It is deleted on ${c.machine} and its copy here is removed. It cannot be brought back.` : "Its files are removed. It cannot be brought back.")))
    .child(h_flex().gap(6).flex_wrap().items_center()
      .when(waiting, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).child(c.machine ? `Checking on ${c.machine}…` : "Checking…")))
      .when(!waiting && !c.busy, (el) => el.children(choices.map((ch) => key(`art-del-${ch.id}`, choiceLabel(ch, c.shown), (cx) => view.confirmDelete(ch.id, cx), { accent: ch.id !== "version" }))))
      .when(c.busy, (el) => el.child(div().text_size(ts("xs")).text_color(C.dim).child("Deleting…")))
      .child(key("art-del-cancel", "Cancel", () => view.cancelDelete())));
  return div().id("art-confirm-scrim").absolute().top(0).left(0).size_full().flex().items_center().justify_center().bg("#00000088")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(card);
}

export function drawArtifacts(view) {
  if (!view.art) view.art = artState();
  const shown = view.art.open ? drawViewer(view) : drawList(view);
  const body = view.art.confirm ? div().relative().size_full().child(shown).child(confirmCard(view)) : shown;
  // A window has no frame of its own here: a thin line keeps it apart from what is behind.
  return view.popped ? resizable(view, div().id("office-artifacts-root").relative().size_full().rounded(10).border(1).border_color(C.line).overflow_hidden().child(body)) : body;
}
