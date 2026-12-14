// The midnight sidebar. The layout places four copies of this mod by `part`:
// "head" (fold button, previous/next workspace), "nav" (Home, New session, Agents,
// Search), "list" (workspaces, then sessions newest first) and "foot" (Claude usage
// bars and the focus timer). Under 208 px wide every part draws as an icon rail.
//
// Clicks: a workspace selects its space, a session selects its tab, and both show
// the work area. Home goes back to the home screen.

import { View, div, svg, image, PathBuilder } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { FRAMES, DURATIONS, INK, LOOP } from "./working-anim.js";
import { spaces, agents, panes, machines, run, openOverlay, theme, layout, window, home, props, shared, setShared, nextCommand, updates, settings, readTextFile, checking, playSound } from "herdr";

const I = (name) => `mods/workspace-chrome/${name}.svg`;
const RAIL_ICON_SIZE = 18;
// Session icon colour: the theme's lavender (ansi6, #a5a0b6) with more saturation.
const STAR = "#9b8dc8";
// Outline of the Ctrl+N badges on session rows: the theme's `border` vanishes on the selected row.
const BADGE_EDGE = "#3a3a40";
const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

// Workspace icon: an Aseprite animation built into working-anim.js by
// branding/build_working_anim.py (which animation, its loop and timing are set there).
// Frame 1 at rest. When an agent in the workspace starts working: play up to the loop,
// repeat the loop while it works, then play on from wherever it is to the last frame and
// come back to rest on frame 1.
// grace: how long (ms) a workspace must be not-working before the loop ends, so a short
// status blip (a permission prompt, the gap between turns) doesn't restart the animation.
const ANIM = { loopStart: LOOP.start, loopEnd: LOOP.end, tick: 50, px: 2, grace: 1500 };  // 0-based frame indexes
const ALIEN_BOX = 24;  // 12 px x 2

function alien(index) {
  const px = ANIM.px;
  const rows = FRAMES[index] ?? FRAMES[0];
  return v_flex().flex_none().w(px * rows[0].length).h(px * rows.length).children(rows.map((row) => {
    const cells = [];
    for (let i = 0; i < row.length;) {
      let n = 1;
      while (row[i + n] === row[i]) n++;
      const cell = div().flex_none().w(px * n).h(px);
      cells.push(row[i] === "." ? cell : cell.bg(INK[row[i]]));
      i += n;
    }
    return h_flex().flex_none().h(px).children(cells);
  }));
}

// One step of a workspace's animation; true when the shown frame changed.
function stepAlien(a, working) {
  if (a.phase === "idle") {
    if (!working) return false;
    a.phase = "play";
    a.frame = 0;
    a.elapsed = 0;
    return false;
  }
  a.elapsed += ANIM.tick;
  if (a.elapsed < (DURATIONS[a.frame] ?? 100)) return false;
  a.elapsed = 0;
  if (a.phase === "play" && !working) a.phase = "outro";
  if (a.phase === "play" && a.frame === ANIM.loopEnd) a.frame = ANIM.loopStart;
  else a.frame++;
  if (a.frame >= FRAMES.length) {
    a.frame = 0;
    a.phase = "idle";
  }
  return true;
}

// Claude usage bars in the footer (session + weekly), like Claude Code's /usage.
// Same undocumented endpoint Claude Code's /usage uses.
// The OAuth token is read fresh each fetch, sent only to api.anthropic.com, never stored;
// only the percentages and reset times go into shared state.
const USAGE = "midnight.usage";
const USAGE_EVERY = 5 * 60e3;
const HOUR = 3600e3, DAY = 24 * HOUR;

async function refreshUsage() {
  const prev = shared(USAGE) ?? {};
  const checked = Date.now();
  try {
    const creds = JSON.parse((await readTextFile(`${home()}/.claude/.credentials.json`)) ?? "null")?.claudeAiOauth;
    if (!creds?.accessToken) throw new Error("not signed in to Claude Code");
    if (creds.expiresAt && creds.expiresAt < Date.now()) throw new Error("login expired: run Claude Code to refresh it");
    const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
      headers: { Authorization: `Bearer ${creds.accessToken}`, "anthropic-beta": "oauth-2025-04-20", Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`usage API: HTTP ${res.status}`);
    const data = await res.json();
    const pick = (w) => (typeof w?.utilization === "number" ? { used: w.utilization, resets_at: w.resets_at ?? null } : null);
    setShared(USAGE, { checked, error: null, session: pick(data.five_hour), weekly: pick(data.seven_day) });
  } catch (e) {
    setShared(USAGE, { ...prev, checked, error: String(e?.message ?? e) });
  }
}

function resetsIn(iso) {
  const end = Math.round(Date.parse(iso ?? "") / 60e3) * 60e3;
  if (!end) return "";
  const left = Math.max(0, end - Date.now());
  if (left >= DAY) return `${Math.floor(left / DAY)}d ${Math.floor((left % DAY) / HOUR)}h`;
  return `${Math.floor(left / HOUR)}h ${Math.floor((left % HOUR) / 60e3)}m`;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The rail goes by the sidebar's width, so dragging its edge narrows it too.
const rail = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 208;
const stack = () => find(layout(), "main-stack");

// Pomodoro timer in the footer, opened by the clock button next to the gear.
// State lives in shared `midnight.pomo`, so it survives reloads and restarts:
// { mode: "focus" | "break", endsAt (ms, while running) | null, left (ms, while stopped),
//   open, rang (ms of the last finish, for the dot) | null }
const POMO = "midnight.pomo";
const POMO_LEN = { focus: 25 * 60e3, break: 5 * 60e3 };
const POMO_LABEL = { focus: "Focus", break: "Break" };
const FOOT_PX = 84, POMO_PX = 128;  // footer slot closed, and what the open timer adds
const POMO_RING = 84, POMO_STROKE = 2, POMO_FILL = 4;  // track / fill stroke widths
function pomo() {
  const p = shared(POMO) ?? {};
  const mode = p.mode === "break" ? "break" : "focus";
  return { open: false, endsAt: null, rang: null, ...p, mode, left: typeof p.left === "number" ? p.left : POMO_LEN[mode] };
}
const setPomo = (patch) => setShared(POMO, { ...pomo(), ...patch });
const pomoLeft = (p) => (p.endsAt ? Math.max(0, p.endsAt - Date.now()) : p.left);
function mmss(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function pomoStartStop() {
  const p = pomo();
  if (p.endsAt) setPomo({ endsAt: null, left: pomoLeft(p) });
  else setPomo({ endsAt: Date.now() + (p.left > 0 ? p.left : POMO_LEN[p.mode]), rang: null });
}
const pomoMode = (mode) => setPomo({ mode, endsAt: null, left: POMO_LEN[mode], rang: null });
// The ring's arc: fraction f of a circle, clockwise from 12 o'clock, in % of its box.
function ringPath(f, size, stroke) {
  if (f <= 0.001) return null;
  const pc = (v) => `${(v / size) * 100}%`;
  // One centre line for every ring (set by the widest stroke), so the wider fill
  // fully covers the track's edges instead of fighting with them.
  const c = size / 2, r = c - POMO_FILL / 2;
  const b = PathBuilder.stroke(stroke).move_to(pc(c), pc(c - r));
  // Radius in plain px: a percent radius resolved differently from the points and
  // shifted the arc. Pieces of at most 90°: an exact 180° piece has its endpoints a
  // full diameter apart, so rounding flipped its bulge back and forth each tick.
  const to = (a) => b.arc_to(r, r, 0, false, true, pc(c + r * Math.sin(a)), pc(c - r * Math.cos(a)));
  const end = f >= 0.999 ? 2 * Math.PI : f * 2 * Math.PI;
  for (let a = Math.PI / 2; a < end - 1e-6; a += Math.PI / 2) to(a);
  to(end);
  return b.build();
}
const startSession = () => openOverlay({ mod: "midnight-newmenu", kind: "popup", width: 250, height: 512 });

function showWork() {
  if (stack()?.active !== "work") run("layout.select", { stack: "main-stack", child: "work" });
}
// Return to the last expanded width after the icon rail.
function toggleRail() {
  if (rail()) {
    const width = shared("midnight.rail.width");
    run("layout.resize", { id: "sidebar", px: typeof width === "number" && width >= 208 ? width : 268 });
  } else {
    setShared("midnight.rail.width", find(layout(), "sidebar")?.size?.px ?? 268);
    // The rail is the card plus the 6 px canvas padding on each side.
    run("layout.resize", { id: "sidebar", px: window()?.platform === "macos" ? 88 : 56 });
  }
}

function showHome() {
  if (stack()?.active !== "home") run("layout.select", { stack: "main-stack", child: "home" });
}

function ago(ms) {
  if (!ms) return "";
  const minutes = Math.floor((Date.now() - ms) / 60000);
  if (minutes < 1) return "1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d` : `${Math.floor(days / 7)}w`;
}


// A session's name: what someone called it, else the agent's terminal title (Claude Code
// sets a short summary of the conversation), else the first words it was started with
// (`midnight.tabHints`, written by midnight-home), else its number.
const strip = (text) => (text ?? "").replace(/^[^\p{L}\p{N}~/]+/u, "").trim();

// Hint for a tab: its stored one, else (for a few seconds while midnight-home creates it)
// the pending one, so a brand-new tab never flashes its number.
function tabHint(tab) {
  const stored = (shared("midnight.tabHints") ?? {})[tab.id];
  if (stored) return stored;
  const p = shared("midnight.pendingHint");
  if (p && Date.now() - p.at < 5000 && !(p.before ?? []).includes(tab.id)) return p.hint;
  return tab.name;
}

function sessionName(tab, pane) {
  if (tab.named) return tab.name;
  const hint = tabHint(tab);
  if (pane?.program?.shell) return hint;
  const title = strip(pane?.title);
  // A title that only names the program ("claude", "Claude Code") isn't a summary yet.
  const generic = [pane?.program?.name, pane?.program?.key, pane?.app].filter(Boolean).map((n) => n.toLowerCase());
  if (title && !generic.includes(title.toLowerCase()) && !/^[~/]|^[A-Za-z]:\\/.test(title)) return title;
  return hint;
}

const lastTouch = (space) => Math.max(0, ...(space.tabs ?? []).map((tab) => tab.changed_at ?? 0)) || null;

export default class MidnightSidebar extends View {
  init(_props, cx) {
    const part = props()?.part ?? "list";
    if (part === "list") {
      let folded;
      try { folded = JSON.parse(localStorage.getItem("midnight.folded")); } catch {}
      this.folded = new Set(Array.isArray(folded) ? folded : ["settled"]);
      this.mine = localStorage.getItem("midnight.mine") === "1";
      this.pressed = null;
      this.over = null;
      this.hovered = null;
      cx.timer.every(60000, (cx) => { if (!rail()) cx.notify(); });
      this.alien = new Map();
      if (!checking()) cx.timer.every(ANIM.tick, (cx) => this.animate(cx));
    }
    // Usage bars: fetch now if stale, then every 5 min; re-render each minute for the countdown.
    if (part === "foot" && !checking()) {
      // After an error (usually an expired login, renewed only when Claude Code runs) retry each minute.
      const due = () => {
        const u = shared(USAGE);
        return Date.now() - (u?.checked ?? 0) >= (u?.error ? 55e3 : USAGE_EVERY);
      };
      if (due()) cx.spawn(async (cx) => { await refreshUsage(); cx.notify(); });
      cx.timer.every(60000, (cx) => {
        if (due()) cx.spawn(async (cx) => { await refreshUsage(); cx.notify(); });
        cx.notify();
      });
      // Pomodoro: size the footer slot, finish the timer, repaint once a second while it runs.
      this.pomoSec = null;
      cx.timer.every(250, (cx) => this.pomoTick(cx));
    }
    // The status bar forwards toggle requests to the head while it is visible.
    if (part === "head") {
      cx.spawn(async (cx) => {
        for (;;) {
          try {
            const command = await nextCommand();
            if (command === "toggle") toggleRail();
          } catch {
            return;
          }
          cx.notify();
        }
      });
    }
  }

  // This mod's own icons.
  m(name) {
    return `mods/midnight-sidebar/${name}.svg`;
  }
  fold(id, cx) {
    if (this.folded.has(id)) this.folded.delete(id);
    else this.folded.add(id);
    localStorage.setItem("midnight.folded", JSON.stringify([...this.folded]));
    if (cx) cx.notify();
  }

  // A nav row: an icon and a label, with something on the right.
  nav(t, id, icon, label, action, right, on) {
    return h_flex()
      .id(id)
      .h(30)
      .flex_none()
      .px(8)
      .gap(10)
      .rounded(7)
      .items_center()
      .text_size(13)
      .text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(action)
      .child(svg(icon).size(15).flex_none().text_color(on ? t.foreground : t.dim))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(Boolean(right), (el) => el.child(right));
  }

  section(t, label, id, action, right) {
    const open = !this.folded.has(id);
    return h_flex()
      .id(`sec-${id}`)
      .h(30)
      .flex_none()
      .px(8)
      .pt(8)
      .gap(6)
      .items_center()
      .text_size(10.5)
      .font_medium()
      .text_color(t.dim)
      .when(Boolean(action), (el) => el.cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }))
      .child(div().flex_1().truncate().child(label.toUpperCase()))
      .when(Boolean(right), (el) => el.child(right))
      .when(Boolean(action), (el) => el.child(svg(I(open ? "chevron-down" : "chevron-right")).size(11).flex_none()));
  }

  // A count that speaks up: a dot and number in the accent colour.
  badge(t, count, hot) {
    if (!count) return null;
    return h_flex()
      .flex_none()
      .gap(5)
      .items_center()
      .child(div().size(6).rounded_full().bg(hot ? t.accent : t.dim))
      .child(div().text_size(11.5).text_color(hot ? t.accent : t.dim).child(String(count)));
  }

  head(t, compact) {
    const w = window();
    const lights = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen;
    const toggle = (tip) => div()
      .id("midnight-sidebar-toggle")
      .size(26)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(7)
      .cursor_pointer()
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(toggleRail)
      .child(svg(I("sidebar")).size(16));
    // On the rail the expand button sits where the collapse button was, in the top-left.
    // (On macOS the traffic lights own that row, so the footer keeps it there.)
    if (compact) {
      return lights
        ? v_flex().size_full().bg(t.chrome)
        : h_flex().size_full().items_center().justify_center().child(toggle("Show the sidebar"));
    }
    // Native window buttons stay the same size when Herdr zoom changes.
    const left = lights ? ((layout()?.traffic_lights?.[0] ?? 12) + 64) / settings().zoom : 12;
    const icon = (id, name, action, tip) => div()
      .id(id)
      .size(26)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(svg(name).size(15));
    return h_flex()
      .size_full()
      .items_center()
      .gap(4)
      .pl(left)
      .pr(10)
      .child(toggle("Collapse the sidebar"))
      .child(div().flex_1())
      .child(icon("midnight-prev", I("chevron-left"), () => run("space.prev"), "Previous workspace"))
      .child(icon("midnight-next", I("chevron-right"), () => run("space.next"), "Next workspace"));
      // The window buttons live in midnight-titlebar, in the top-right corner.
  }

  navPart(t, compact) {
    const atHome = stack()?.active === "home";
    const list = agents();
    const needing = list.filter((a) => a.status === "blocked" || a.status === "done").length;
    const working = list.filter((a) => a.status === "working").length;
    const search = () => run("mod.open", { name: "midnight-picker" });
    if (compact) {
      const cell = (id, name, action, tip, tone) => div()
        .id(id)
        .w(32)
        .h(28)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(7)
        .text_color(tone ?? t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(tip)
        .on_click(action)
        .child(svg(name).size(RAIL_ICON_SIZE));
      return v_flex().size_full().items_center().pt(2).gap(2)
        .child(cell("midnight-home", this.m("lucide-sparkle"), showHome, "Home", atHome ? t.foreground : undefined))
        .child(cell("midnight-new", I("plus"), startSession, "New session"))
        .child(cell("midnight-agents", I("layers"), () => openOverlay({ mod: "midnight-agentlist", kind: "dialog", width: 420, height: 560 }), needing ? `${needing} need attention` : "Agents", needing ? t.accent : working ? t.working : undefined))
        .child(cell("midnight-search", I("search"), search, "Search"));
    }
    return v_flex().size_full().pt(2).gap(1)
      .child(this.nav(t, "midnight-home", this.m("lucide-sparkle"), "Home", showHome, null, atHome))
      .child(this.nav(t, "midnight-new", I("plus"), "New session", startSession))
      .child(this.nav(t, "midnight-agents", I("layers"), working ? `Agents · ${working} working` : "Agents",
        () => openOverlay({ mod: "midnight-agentlist", kind: "dialog", width: 420, height: 560 }),
        this.badge(t, needing, true)))
      .child(this.nav(t, "midnight-search", I("search"), "Search", search));
  }


  // Steps every workspace's alien; repaints only when a shown frame changed.
  animate(cx) {
    const working = new Set(agents().filter((a) => a.status === "working").map((a) => a.space));
    let changed = false;
    const now = Date.now();
    for (const space of spaces()) {
      let a = this.alien.get(space.id);
      if (!a) this.alien.set(space.id, a = { phase: "idle", frame: 0, elapsed: 0, seen: 0 });
      if (working.has(space.id)) a.seen = now;
      // Starting needs a real "working"; once playing, it counts as working until `grace` has passed.
      const busy = a.phase === "idle" ? working.has(space.id) : now - a.seen < ANIM.grace;
      if (stepAlien(a, busy)) changed = true;
    }
    if (changed) cx.notify();
  }

  // The workspace's icon: the alien, on its current frame.
  mark(t, space, box = ALIEN_BOX) {
    return h_flex()
      .id(`mark-${space.id}`)
      .size(box)
      .flex_none()
      .items_center()
      .justify_center()
      .child(alien(this.alien?.get(space.id)?.frame ?? 0));
  }

  workspaces(t, compact) {
    const list = spaces();
    if (compact) {
      return v_flex().w_full().items_center().gap(3).pt(6)
        .children(list.map((s) => div()
          .id(`ws-${s.id}`)
          .relative()
          .size(26)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(7)
          .text_size(11.5)
          .font_semibold()
          .text_color(s.active ? t.foreground : t.muted)
          .when(s.active, (el) => el.bg(t.selected))
          .hover((s2) => s2.bg(t.hover))
          .tooltip(s.name)
          .on_click(() => { run("space.select", { id: s.id }); showWork(); })
          .child(this.mark(t, s))
          // Dot only for blocked: idle and done need none, working shows as the alien's animation.
          .when(s.status === "blocked", (s2) => s2.child(div().absolute().right(4).bottom(4).size(5).rounded_full().bg(t.blocked)))));
    }
    const pressedIndex = list.findIndex((space) => space.id === this.pressed);
    const unavailable = new Set(machines().filter((machine) => machine.layout === "unavailable").map((machine) => machine.name));
    // Same 28 px of air above Workspaces as between Workspaces and Sessions.
    return v_flex().pt(28)
      .child(this.section(t, "Workspaces", "workspaces", null,
        div().id("ws-new").size(20).flex_none().flex().items_center().justify_center().rounded(5)
          .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("New workspace")
          .on_click((_e, cx) => { cx.stop_propagation(); run("space.new"); })
          .child(svg(I("plus")).size(13))))
      .children(list.map((space, i) => {
        const time = lastTouch(space);
        const branch = space.branch && space.branch !== "main" && space.branch !== "master" ? space.branch : null;
        return h_flex()
          .id(`ws-${space.id}`)
          .relative()
          .h(30)
          .flex_none()
          .px(8)
          .gap(9)
          .rounded(6)
          .items_center()
          .text_size(13)
          .text_color(space.active ? t.foreground : t.muted)
          .when(space.active, (el) => el.bg(t.selected))
          .when(!space.active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
          .cursor_pointer()
          .when(this.pressed === space.id && this.over !== space.id, (el) => el.opacity(0.5))
          .when(this.pressed !== null && this.over === space.id && this.pressed !== space.id, (el) => el.child(
            div().absolute().left(0).right(0).h(2).bg(t.accent)
              .when(pressedIndex < i, (line) => line.bottom(0))
              .when(pressedIndex > i, (line) => line.top(0))))
          .on_mouse_down("left", () => { this.pressed = space.id; this.over = space.id; })
          .on_mouse_move((_e, cx) => {
            if (this.pressed === null) return;
            const source = list.find((item) => item.id === this.pressed);
            const over = source?.machine === space.machine ? space.id : null;
            if (this.over === over) return;
            this.over = over;
            cx.notify();
          })
          .on_mouse_up("left", (_e, cx) => {
            const from = this.pressed;
            const to = this.over;
            this.pressed = null;
            this.over = null;
            if (from && to === space.id && from !== to && list.find((item) => item.id === from)?.machine === space.machine) {
              run("space.move", { id: from, index: i + 1 });
            } else if (from === space.id) {
              run("space.select", { id: space.id });
              showWork();
            }
            cx.notify();
          })
          .on_mouse_down("right", () => openOverlay({ mod: "midnight-menu", kind: "popup", width: 220, height: 300, props: { tab: "space", target: { id: space.id } } }))
          .child(this.mark(t, space))
          .child(div().flex_1().min_w(0).truncate().child(space.name))
          .when(Boolean(space.machine), (el) => el.child(h_flex().flex_none().gap(4).items_center()
            .child(div().font_family("Geist Mono").text_size(10).text_color(t.dim).max_w(64).truncate().child(space.machine))
            .when(unavailable.has(space.machine),
              (off) => off.tooltip(`${space.machine} is not answering`).child(div().size(5).rounded_full().bg(t.blocked)))))
          .when(Boolean(branch), (el) => el.child(h_flex().flex_none().gap(3).items_center()
            .child(svg(I("branch")).size(10).flex_none().text_color(t.dim))
            .child(div().font_family("Geist Mono").text_size(10).text_color(t.dim).max_w(88).truncate().child(branch))))
          .when(Boolean(space.status), (el) => el.child(space.status === "working"
            ? div().size(5).rounded_full().flex_none().bg(t.working).loop("opacity", { from: 0.35, to: 1, period: 1300 })
            : div().size(5).rounded_full().flex_none().bg(t[space.status] ?? t.dim)))
          .when(Boolean(time), (el) => el.child(div().flex_none().font_family("Geist Mono").text_size(10.5).text_color(t.dim).child(ago(time))));
      }));
  }

  sessions(t, compact) {
    if (compact) return div();
    const all = spaces();
    const active = all.find((s) => s.active);
    const lead = new Map();
    for (const pane of panes()) if (pane.terminal && !lead.has(pane.tab)) lead.set(pane.tab, pane);
    const list = (this.mine && active ? [active] : all)
      .flatMap((space) => (space.tabs ?? []).map((tab) => ({ space, tab })))
      .sort((a, b) => (b.tab.changed_at ?? 0) - (a.tab.changed_at ?? 0));
    const newSession = div()
      .id("sessions-new")
      .size(20)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(5)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("New session: a terminal or an agent")
      .on_click((_e, cx) => { cx.stop_propagation(); startSession(); })
      .child(svg(I("plus")).size(13));
    const filter = div()
      .id("sessions-filter")
      .size(20)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(5)
      .text_color(this.mine ? t.accent : t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(this.mine ? `Showing ${active?.name ?? "this workspace"}: click for all` : "Showing every workspace: click for this one")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.mine = !this.mine;
        localStorage.setItem("midnight.mine", this.mine ? "1" : "0");
        cx.notify();
      })
      .child(svg(this.m("lucide-list-filter")).size(13));
    const rows = [this.section(t, "Sessions", "sessions", null,
      h_flex().flex_none().gap(2).items_center().child(filter).child(newSession))];

    const action = (tab, command, icon, label) => div()
      .id(`session-${command}-${tab.id}`)
      .size(16)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.raised).text_color(t.foreground))
      .tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, { id: tab.id }); })
      .child(svg(icon).size(10));

    const line = ({ space, tab }, settled) => {
      const on = tab.active && space.active;
      const name = sessionName(tab, lead.get(tab.id));
      const hovered = this.hovered === tab.id;
      return h_flex()
        .id(`session-${tab.id}`)
        .h(28)
        .flex_none()
        .px(8)
        .gap(8)
        .rounded(7)
        .items_center()
        .text_size(13)
        .text_color(on ? t.foreground : settled ? t.dim : t.muted)
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .cursor_pointer()
        .on_hover((over, cx) => {
          const next = over ? tab.id : null;
          if (this.hovered !== next) { this.hovered = next; cx.notify(); }
        })
        .on_click(() => { run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); showWork(); })
        .on_mouse_down("left", (e) => { if (e.click_count === 2) run("tab.rename", { id: tab.id }); })
        .on_mouse_down("right", () => openOverlay({ mod: "midnight-menu", kind: "popup", width: 220, height: 320, props: { tab: "tab", target: { id: tab.id, space: space.id } } }))
        .child(div()
          .w(12)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .text_size(12)
          .child(tab.status === "working"
            // Braille spinner, 10 frames over 0.8s, with a soft pulse for the shimmer.
            ? div().text_color(STAR).frames(SPINNER, 80).loop("opacity", { from: 0.6, to: 1, period: 800 })
            // Idle: a star, tinted when the session needs attention.
            : div().text_color(tab.status && tab.status !== "idle" ? t[tab.status] ?? STAR : STAR).child("✦")))
        .child(div().flex_1().min_w(0).truncate().child(name))
        .when(tab.zoomed, (el) => el.child(div().flex_none().font_family("Geist Mono").text_size(10).text_color(t.dim).child("Z")))
        .when(hovered, (el) => el
          .child(action(tab, tab.settled ? "tab.unsettle" : "tab.settle", I(tab.settled ? "chevron-left" : "archive"),
            tab.settled ? "Restore this session" : "Settle this session"))
          .child(action(tab, "tab.close", "mods/pane/close.svg", "Close this session")))
        .when(!hovered, (el) => el.child(div().flex_none().font_family("Geist Mono").text_size(10.5).text_color(t.dim).child(ago(tab.changed_at))))
        // Ctrl+N badge: only for tabs 1-9 of the shown workspace, the ones Ctrl+1..9 reach now.
        .when(space.active && tab.index <= 9, (el) => el.child(div()
          .id(`tabnum-${tab.id}`)
          .size(15)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(4)
          .border_1()
          .border_color(BADGE_EDGE)
          .font_family("Geist Mono")
          .text_size(9.5)
          .text_color(on ? t.foreground : t.dim)
          .tooltip(`Ctrl+${tab.index}`)
          .child(String(tab.index))));
    };

    // One flat list, most recently changed first (no Today / Last 7 days headers since
    // 2026-12-04). Settled sessions still fold away under their own header below.
    const away = [];
    for (const session of list) {
      const { tab, space } = session;
      const settled = tab.settled && !(tab.active && space.active) && tab.status !== "blocked" && tab.status !== "done";
      if (settled) away.push(session);
      else rows.push(line(session, false));
    }
    if (away.length) {
      rows.push(this.section(t, `Settled · ${away.length}`, "settled", (cx) => this.fold("settled", cx), null));
      if (!this.folded.has("settled")) for (const x of away) rows.push(line(x, true));
    }
    // A little air between the Workspaces block and the Sessions header.
    return v_flex().pt(28).children(rows);
  }

  foot(t, compact) {
    const gear = div()
      .id("midnight-settings")
      .size(26)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("Settings")
      .on_click(() => run("app.settings"))
      .child(svg(I("settings")).size(compact ? RAIL_ICON_SIZE : 15))
      .when(Boolean(updates()?.app?.ready), (el) => el.relative().child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    if (compact) {
      const unfold = div()
        .id("midnight-unfold")
        .size(26)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .text_size(RAIL_ICON_SIZE)
        .text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Show the sidebar")
        .on_click(toggleRail)
        .child("»");
      const w = window();
      const lights = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen;
      // Pinned to the bottom (the slot is tall for the usage bars), 13 px up like the open footer's gear.
      return v_flex().size_full().items_center().justify_end().gap(2).pb(13)
        .when(lights, (el) => el.child(unfold))
        .child(gear);
    }
    const p = pomo();
    const running = Boolean(p.endsAt);
    const timer = div()
      .id("midnight-pomo-toggle")
      .size(26)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_color(running ? STAR : p.open ? t.foreground : t.dim)
      .when(p.open, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(running ? `${POMO_LABEL[p.mode]} · ${mmss(pomoLeft(p))} left` : p.open ? "Hide focus timer" : "Focus timer")
      .on_click((_e, cx) => { setPomo({ open: !p.open, rang: null }); cx.notify(); })
      .child(svg(I("clock")).size(15))
      .when(Boolean(p.rang) && !p.open, (el) => el.relative().child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    // No avatar row (removed 2026-12-04): the usage bars sit at the bottom, each with
    // one button beside it, the timer next to Session and settings next to Weekly.
    return v_flex().size_full().justify_end()
      .when(p.open, (el) => el.child(this.pomoPanel(t, p)))
      .child(this.usage(t, [timer, gear]));
  }

  pomoTick(cx) {
    const p = pomo();
    // The open timer needs a taller footer; the rail has no room, so it stays closed there.
    const want = p.open && !rail() ? FOOT_PX + POMO_PX : FOOT_PX;
    const slot = find(layout(), "sidebar-footer");
    if (slot && Math.round(slot.size?.px ?? 0) !== want) run("layout.resize", { id: "sidebar-footer", px: want });
    if (p.endsAt && p.endsAt <= Date.now()) {
      // Done: chime, and line up the other mode (stopped, so a break never starts on its own).
      const next = p.mode === "focus" ? "break" : "focus";
      setShared(POMO, { ...p, mode: next, endsAt: null, left: POMO_LEN[next], rang: Date.now() });
      playSound("done");
      this.pomoSec = null;
      cx.notify();
      return;
    }
    const sec = p.endsAt ? Math.ceil(pomoLeft(p) / 1000) : -1;
    if (sec !== this.pomoSec) {
      this.pomoSec = sec;
      cx.notify();
    }
  }

  // A dot the fill's width at fraction f of the ring (clockwise from 12 o'clock).
  pomoCap(f, color) {
    const c = POMO_RING / 2, r = c - POMO_FILL / 2, a = f * 2 * Math.PI;
    return div().absolute()
      .left(c + r * Math.sin(a) - POMO_FILL / 2)
      .top(c - r * Math.cos(a) - POMO_FILL / 2)
      .size(POMO_FILL).rounded_full().bg(color);
  }

  // The open timer: a ring (click to start/pause) over mode chips and controls.
  pomoPanel(t, p) {
    const running = Boolean(p.endsAt);
    const left = pomoLeft(p);
    const total = POMO_LEN[p.mode];
    const paint = (path, color) => div().absolute().top(0).left(0).size(POMO_RING)
      .when(Boolean(path), (el) => el.child(globalThis.window.paint_path(path, color).size_full()));
    const ring = div()
      .id("midnight-pomo-ring")
      .relative()
      .size(POMO_RING)
      .flex_none()
      .cursor_pointer()
      .tooltip(running ? "Pause" : left < total ? "Resume" : "Start")
      .on_click((_e, cx) => { pomoStartStop(); cx.notify(); })
      .child(paint(ringPath(1, POMO_RING, POMO_STROKE), t.input))
      .child(paint(ringPath(left / total, POMO_RING, POMO_FILL), t.done))
      // Round caps on both ends of the fill. Paths aren't anti-aliased, so the arc's
      // end crawls across the pixel grid; a rounded div is, and sits at sub-pixel spots.
      .when(left / total > 0.001 && left / total < 0.999, (el) => el
        .child(this.pomoCap(0, t.done))
        .child(this.pomoCap(left / total, t.done)))
      .child(v_flex().absolute().top(0).left(0).size_full().items_center().justify_center().gap(1)
        .child(div().font_family("Geist Mono").text_size(17).text_color(running ? t.foreground : t.muted).child(mmss(left)))
        .child(div().text_size(10.5).text_color(t.dim).child(POMO_LABEL[p.mode])));
    const chip = (mode, mins) => div()
      .id(`midnight-pomo-${mode}`)
      .h(22)
      .px(7)
      .flex()
      .items_center()
      .rounded(6)
      .font_family("Geist Mono")
      .text_size(10.5)
      .text_color(p.mode === mode ? t.foreground : t.dim)
      .when(p.mode === mode, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(`${POMO_LABEL[mode]}, ${mins} min`)
      .on_click((_e, cx) => { pomoMode(mode); cx.notify(); })
      .child(`${POMO_LABEL[mode].toLowerCase()} ${mins}`);
    const icon = (id, file, tip, action) => div()
      .id(id)
      .size(22)
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_click((_e, cx) => { action(); cx.notify(); })
      .child(svg(`mods/midnight-sidebar/${file}`).size(12));
    return v_flex().h(POMO_PX).flex_none().items_center().justify_center().gap(10).px(12)
      .child(ring)
      .child(h_flex().items_center().gap(2)
        .child(chip("focus", 25))
        .child(chip("break", 5))
        .child(div().w(6))
        .child(icon("midnight-pomo-run", running ? "pomo-pause.svg" : "pomo-play.svg", running ? "Pause" : "Start", pomoStartStop))
        .child(icon("midnight-pomo-reset", "pomo-reset.svg", "Reset", () => pomoMode(p.mode))));
  }

  // The footer's two rows: the 5-hour session and the weekly limit, each bar with
  // one of `buttons` on its right (timer, then settings).
  usage(t, buttons) {
    const u = shared(USAGE) ?? {};
    const bar = (id, label, w) => {
      // A window whose reset time has passed is back at 0, even if the last fetch is older.
      if (w && Date.parse(w.resets_at ?? "") <= Date.now()) w = { used: 0, resets_at: null };
      const pct = w ? Math.max(0, Math.min(100, w.used)) : 0;
      const fill = pct >= 90 ? t.blocked : pct >= 75 ? t.working : STAR;
      const reset = w ? resetsIn(w.resets_at) : "";
      const tip = u.error ? `Couldn't update usage: ${u.error}`
        : w ? `${label}: ${Math.round(pct)}% used${reset ? `, resets in ${reset}` : ""}` : "Usage not loaded yet";
      return v_flex()
        .id(`midnight-usage-${id}`)
        .flex_1()
        .min_w(0)
        .gap(4)
        .tooltip(tip)
        .child(h_flex().items_center().gap(6)
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(label))
          .child(div().flex_none().font_family("Geist Mono").text_size(10.5).text_color(t.dim)
            .child(w ? `${Math.round(pct)}%${reset ? ` · ${reset}` : ""}` : "—")))
        .child(div().h(4).w_full().rounded_full().bg(t.input).overflow_hidden()
          .child(div().h_full().w(`${pct}%`).rounded_full().bg(fill)));
    };
    // Only the bars dim on an error, not the buttons beside them.
    const row = (b, button) => h_flex().items_center().gap(8)
      .child(div().flex_1().min_w(0).flex().when(Boolean(u.error), (el) => el.opacity(0.6)).child(b))
      .child(button);
    return v_flex().gap(6).pl(12).pr(8).pt(8).pb(18)
      .child(row(bar("session", "Session", u.session), buttons[0]))
      .child(row(bar("weekly", "Weekly", u.weekly), buttons[1]));
  }

  render() {
    const t = theme();
    const compact = rail();
    const part = props()?.part ?? "list";
    // No background of our own: the layout's rounded `sidebar-card` paints chrome,
    // and a square fill here would cover its corners.
    if (part === "head") return v_flex().size_full().child(this.head(t, compact));
    if (part === "nav") return v_flex().size_full().px(compact ? 0 : 8).child(this.navPart(t, compact));
    if (part === "foot") return v_flex().size_full().child(this.foot(t, compact));
    return v_flex()
      .size_full()
      .min_h(0)
      .px(compact ? 0 : 8)
      .pb(8)
      .child(v_flex()
        .id("midnight-sidebar-scroll")
        .flex_1()
        .min_h(0)
        .on_mouse_up("left", (_e, cx) => {
          if (this.pressed === null) return;
          this.pressed = null;
          this.over = null;
          cx.notify();
        })
        .overflow_y_scrollbar()
        .children([
          this.workspaces(t, compact),
          this.sessions(t, compact),
        ]));
  }
}
