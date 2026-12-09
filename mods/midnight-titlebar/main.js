// A slim strip across the top of the work area: room to drag the window, and
// the window buttons in the top-right corner where Windows and Linux expect
// them. macOS draws its own buttons, so there the strip is just a drag area.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, window } from "herdr";

export default class MidnightTitlebar extends View {
  render() {
    const t = theme();
    const w = window();
    const button = (id, icon, action, tip, danger) => div()
      .id(id)
      .w(40)
      .h_full()
      .flex()
      .items_center()
      .justify_center()
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => danger ? s.bg("#c42b1c").text_color("#ffffff") : s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      // A press on a button must not start a window drag.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(svg(icon).size(14));
    return h_flex()
      .size_full()
      .bg(t.canvas)
      .child(div().flex_1())
      .when(Boolean(w?.buttons), (el) => el
        .child(button("midnight-minimize", "mods/tabs/win-min.svg", () => run("window.minimize"), "Minimize"))
        .child(button("midnight-maximize", w.maximized ? "mods/tabs/win-restore.svg" : "mods/tabs/win-max.svg",
          () => run("window.maximize"), w.maximized ? "Restore" : "Maximize"))
        .child(button("midnight-close-window", "mods/tabs/win-close.svg", () => run("window.close"), "Close window", true)));
  }
}
