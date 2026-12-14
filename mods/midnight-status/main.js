// The bottom line: where this workspace lives, its branch, the agents, the
// side panels. Quiet enough to read as a footnote. (The palette-key hint was
// removed on purpose; the palette is still on its hotkey.)

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  checking, spaces, agents, theme, run, layout, openOverlay, nextCommand, setShared,
  focused, panes, exec, readTextFile, watchFolder, appHome, window,
} from "herdr";
import * as fs from "fs/promises";

const I = (name) => `mods/workspace-chrome/${name}.svg`;

// ---- new marks in the Files panel (midnight-files) --------------------------------
// mark.py writes <app home>/midnight-files/marks.json: { "<abs path>": [{ ts, ... }] }.
// Paths: forward slashes, upper-case drive letter, as midnight-files keys them.
function norm(p) {
  if (!p) return p;
  let s = String(p).replace(/\\/g, "/");
  if (/^[a-z]:/.test(s)) s = s[0].toUpperCase() + s.slice(1);
  return s.length > 3 ? s.replace(/\/+$/, "") : s;
}
const MARKS_DIR = () => norm(appHome()) + "/midnight-files";
const SEEN_KEY = "midnight.filesSeen";
function under(root, abs) {
  const r = root.endsWith("/") ? root : root + "/";
  return window()?.platform === "linux" ? abs.startsWith(r) : abs.toLowerCase().startsWith(r.toLowerCase());
}
// The folder the Files panel shows: the focused terminal's folder, like midnight-files.
function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class MidnightStatus extends View {
  init(_props, cx) {
    this.marks = {};
    this.root = null;      // the Files panel's root folder (git top or cwd), local only
    // Newest mark time seen per root; roots never shown count from the first run.
    try { this.seen = JSON.parse(localStorage.getItem(SEEN_KEY)); } catch {}
    if (!this.seen?.roots) {
      this.seen = { since: Date.now(), roots: {} };
      localStorage.setItem(SEEN_KEY, JSON.stringify(this.seen));
    }
    if (checking()) return;
    this.watchMarks(cx);
    // Open on Home rather than the last terminal. The layout remembers the
    // stack's last child, so pick Home once per app start; this bar is always
    // on screen, unlike Home itself, so it does it.
    if (!globalThis.midnightOpenedHome) {
      globalThis.midnightOpenedHome = true;
      run("layout.select", { stack: "main-stack", child: "home" });
    }
    // Herdr delivers commands only to visible mods, so listen outside the sidebar.
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand().catch(() => null);
        if (command === null) return;
        // toggle-files / toggle-changes: the same switch as the status-bar buttons.
        const panelId = { "toggle-files": "files", "toggle-changes": "changes" }[command];
        if (panelId) {
          const root = layout();
          const open = !find(root, "panel")?.hidden;
          if (open && find(root, "panel-body")?.active === panelId) {
            run("layout.hide", { id: "panel" });
          } else {
            run("layout.select", { stack: "panel-body", child: panelId });
            run("layout.show", { id: "panel" });
            // Opened by key: put the keyboard in midnight-files' filter box.
            if (panelId === "files") setShared("midnight-files.focus", Date.now());
          }
          continue;
        }
        if (command !== "toggle-sidebar") continue;
        if (find(layout(), "sidebar")?.hidden) {
          run("layout.show", { id: "sidebar" });
        } else {
          run("midnight-sidebar.toggle");
        }
      }
    });
  }

  watchMarks(cx) {
    cx.spawn(async (cx) => {
      await fs.mkdir(MARKS_DIR(), { recursive: true }).catch(() => {});
      for (;;) {
        const text = await readTextFile(MARKS_DIR() + "/marks.json").catch(() => null);
        try { this.marks = text ? JSON.parse(text) ?? {} : {}; } catch { /* mid-write: keep the last */ }
        cx.notify();
        try {
          this.marksWatch = watchFolder(MARKS_DIR());
          if (!(await this.marksWatch).length) return; // cancelled
        } catch { await cx.sleep(5000); }
      }
    });
  }

  close() { this.marksWatch?.cancel(); }

  // Follow the focused folder to its git top, as the Files panel does.
  syncRoot(cx) {
    const { cwd, on } = location();
    const key = JSON.stringify([on, norm(cwd)]);
    if (key === this.rootKey) return;
    this.rootKey = key;
    this.root = null;
    if (!cwd || on) return; // marks are local paths: remote spaces get no dot
    cx.spawn(async (cx) => {
      const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd }).catch(() => null);
      if (this.rootKey !== key) return;
      this.root = norm(top?.code === 0 ? top.stdout.trim() : cwd);
      cx.notify();
    });
  }

  // Newest mark under root (0 if none).
  latestMark(root) {
    let latest = 0;
    for (const [abs, list] of Object.entries(this.marks)) {
      if (!Array.isArray(list) || !under(root, abs)) continue;
      for (const m of list) latest = Math.max(latest, m?.ts ?? 0);
    }
    return latest;
  }

  // True while marks newer than the last look wait under the panel's root.
  // Showing the Files panel counts as looking.
  unseenMarks(filesShown) {
    if (!this.root) return false;
    const latest = this.latestMark(this.root);
    const seen = this.seen.roots[this.root] ?? this.seen.since;
    if (latest <= seen) return false;
    if (!filesShown) return true;
    this.seen.roots[this.root] = latest;
    localStorage.setItem(SEEN_KEY, JSON.stringify(this.seen));
    return false;
  }

  // A side panel toggle: Files or Changes, as a quiet word here.
  panel(t, id, label, icon, open, active, dot) {
    return h_flex()
      .id(`status-${id}`)
      .h_full()
      .px(8)
      .gap(5)
      .flex_none()
      .items_center()
      .text_size(10.5)
      .text_color(open && active ? t.foreground : t.dim)
      .when(open && active, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(`${label} panel`)
      .on_click(() => {
        if (open && active) {
          run("layout.hide", { id: "panel" });
          return;
        }
        run("layout.select", { stack: "panel-body", child: id });
        run("layout.show", { id: "panel" });
      })
      .child(svg(icon).size(12).flex_none().text_color(t.dim))
      .child(div().child(label))
      .when(Boolean(dot), (el) => el.tooltip(`${label} panel · new marks`)
        .child(div().size(5).flex_none().rounded_full().bg(t.accent)));
  }

  render(cx) {
    const t = theme();
    if (!checking()) this.syncRoot(cx);
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked" || a.status === "done").length;
    const working = list.filter((a) => a.status === "working").length;
    const root = layout();
    const atHome = find(root, "main-stack")?.active === "home";
    const tab = space?.tabs.find((item) => item.active)?.id;
    // With no space left, the tab block draws Herdr's native "No space open"
    // hint (its key glyphs are compiled into the app, so ⇧ can't be changed
    // there). Show Home instead.
    if (!atHome && spaces().length === 0 && !checking()) {
      run("layout.select", { stack: "main-stack", child: "home" });
    }
    // This bar stays visible while Home is hidden, so it also sees native tab changes.
    if (atHome && this.atHome && tab && tab !== this.tab) {
      run("layout.select", { stack: "main-stack", child: "work" });
    } else if (atHome && !this.atHome) {
      run("midnight-home.focus");
    }
    this.atHome = atHome;
    this.tab = tab;
    const panel = find(root, "panel");
    const body = find(root, "panel-body");
    const open = Boolean(panel && !panel.hidden);
    const filesShown = open && body?.active === "files";
    const newMarks = this.unseenMarks(filesShown);
    return h_flex()
      .size_full()
      .px(16)
      .gap(14)
      .items_center()
      .bg(t.canvas)
      .text_size(11.5)
      .text_color(t.dim)
      .child(h_flex().flex_1().min_w(0).gap(12).items_center().font_family("Geist Mono").text_size(10.5)
        .child(h_flex().id("status-machine").min_w(0).gap(6).items_center().tooltip(space?.machine ?? "This computer")
          .child(svg(space?.machine ? I("server") : I("monitor")).size(12).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().child(space?.machine ?? "This computer")))
        .when(Boolean(space?.branch), (el) => el.child(h_flex().id("status-branch").min_w(0).gap(6).items_center().tooltip(space.branch)
          .child(svg(I("branch")).size(12).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().child(space.branch)))))
      .child(h_flex().id("status-agents").flex_none().gap(6).items_center().cursor_pointer()
        .hover((s) => s.text_color(t.muted))
        .tooltip("Agents, with their state and pins")
        .on_click(() => openOverlay({ mod: "midnight-agentlist", kind: "dialog", width: 420, height: 560 }))
        .child(div().size(5).rounded_full().bg(needs ? t.accent : working ? t.working : t.input)
          .when(!needs && working > 0, (el) => el.loop("opacity", { from: 0.35, to: 1, period: 1300 })))
        .child(div().font_family("Geist Mono").text_size(10.5).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`))
        .when(needs > 0, (el) => el.child(div().text_color(t.accent).child(`· ${needs} need attention`))))
      .child(h_flex().flex_none().h(20).rounded(6).border_1().border_color(t.border).overflow_hidden()
        .child(this.panel(t, "files", "Files", "mods/files/file.svg", open, body?.active === "files", newMarks))
        .child(this.panel(t, "changes", "Changes", "mods/workspace-chrome/git-compare.svg", open, body?.active === "changes")));
  }
}
