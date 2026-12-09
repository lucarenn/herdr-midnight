// The bottom line: where this workspace lives, its branch, the agents, the
// side panels. Quiet enough to read as a footnote. (The palette-key hint was
// removed on purpose; the palette is still on its hotkey.)

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, spaces, agents, theme, run, layout, openOverlay, nextCommand } from "herdr";

const I = (name) => `mods/workspace-chrome/${name}.svg`;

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
    if (checking()) return;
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

  // A side panel toggle: Files or Changes, as a quiet word here.
  panel(t, id, label, icon, open, active) {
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
      .child(div().child(label));
  }

  render() {
    const t = theme();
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
        .child(this.panel(t, "files", "Files", "mods/files/file.svg", open, body?.active === "files"))
        .child(this.panel(t, "changes", "Changes", "mods/workspace-chrome/git-compare.svg", open, body?.active === "changes")));
  }
}
