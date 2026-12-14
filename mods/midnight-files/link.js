// Ctrl+click a file path in a terminal: open it in the Files panel (at its line);
// images open in the OS default image viewer instead.
import { shared, setShared, run, layout } from "herdr";
import { IMAGE, openExternal } from "./opener.js";

const find = (node, id) => !node ? null : node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null;

export async function handleLink({ link }) {
  if (link.kind !== "file" || !link.path) return "pass"; // remote or unresolved
  if (IMAGE.test(link.path)) { await openExternal(link.path); return "handled"; }
  if (shared("layout") !== "midnight" || !find(layout(), "files")) return "pass";
  setShared("midnight-files.open", { path: link.path, line: link.line ?? null, ts: Date.now() });
  run("layout.select", { stack: "panel-body", child: "files" });
  run("layout.show", { id: "panel" });
  return "handled";
}
