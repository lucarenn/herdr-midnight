// midnight-files: quick-edit file panel. Pinned and agent-marked files on top,
// a fuzzy filter, the usual folder tree folded below, and an editable, wrapping
// editor (Markdown rendered by default). Replaces Herdr's read-only Files panel.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, InputState, Input, TextView } from "gpui-base";
import {
  spaces, panes, focused, exec, readTextFile, writeTextFile, watchFolder, theme, settings,
  window, appHome, checking, shared, setShared, nextCommand, notify,
} from "herdr";
import * as fs from "fs/promises";
import { IMAGE, openExternal, openWith } from "./opener.js";

const ICON = (name) => `mods/midnight-files/${name}.svg`;
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json", svelte: "html", vue: "html", markdown: "md", py: "python", pyw: "python" };
const PINNED_FOLDER = 200, PER_FOLDER = 500, TOTAL = 5000, FILE_LIST = 20000, MAX_TEXT = 1024 * 1024;
const DRAG_START = 5; // px the pointer moves before a press becomes a drag
const MD = /\.(md|markdown|mdx)$/i;

// ---- paths -------------------------------------------------------------------
// Keys everywhere: absolute, forward slashes, upper-case drive letter (mark.py agrees).
function norm(p) {
  if (!p) return p;
  let s = String(p).replace(/\\/g, "/");
  if (/^[a-z]:/.test(s)) s = s[0].toUpperCase() + s.slice(1);
  return s.length > 3 ? s.replace(/\/+$/, "") : s;
}
const join = (root, rel) => rel ? `${root.endsWith("/") ? root : root + "/"}${rel}` : root;
const caseless = () => window()?.platform !== "linux";
function relTo(root, abs) {
  const r = root.endsWith("/") ? root : root + "/";
  const same = caseless() ? abs.toLowerCase().startsWith(r.toLowerCase()) : abs.startsWith(r);
  return same ? abs.slice(r.length) : null;
}
const base = (p) => p.split("/").pop();
const dirOf = (p) => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";

function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  // A mod pane (this one, when focused) has no cwd: keep the last terminal's folder.
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

// ---- process helpers ------------------------------------------------------------
const windowsLocal = (on) => !on && window()?.platform === "windows" && !settings()?.wsl;
const psQuote = (s) => "'" + String(s).replace(/['‘’‚‛]/g, "$&$&") + "'";
const PS = (script) => ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); " + script];

// One folder level, as the shipped Files panel lists it.
async function directory(path, on) {
  if (windowsLocal(on)) {
    const r = await exec("powershell", PS("& { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } " + psQuote(path)), { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const out = JSON.parse(r.stdout || "[]");
    return Array.isArray(out) ? out : [out];
  }
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  const r = await exec("sh", ["-c", script, "files", path], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const f = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < f.length; i += 2) out.push({ name: f[i + 1], dir: f[i] === "d" });
  return out;
}

// Every file under root (relative paths), for the filter and pinned folders.
async function fileList(root, on, git, limit = FILE_LIST) {
  if (git) {
    const r = await exec("git", ["-c", "core.quotepath=off", "ls-files", "-z", "-co", "--exclude-standard"], { cwd: root, on, timeout: 15000 });
    if (r.code === 0) return r.stdout.split("\0").filter(Boolean).slice(0, limit);
  }
  if (windowsLocal(on)) {
    const r = await exec("powershell", PS("& { param($p) $n = $p.Length + 1; Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\\\(node_modules|\\.git|\\.venv|__pycache__)\\\\' } | Select-Object -First " + limit + " | ForEach-Object { $_.FullName.Substring($n).Replace('\\', '/') } } " + psQuote(root)), { on, timeout: 15000 });
    return r.code === 0 ? r.stdout.split(/\r?\n/).filter(Boolean) : [];
  }
  const r = await exec("sh", ["-c", `cd "$1" && find . -type d \\( -name node_modules -o -name .git -o -name .venv \\) -prune -o -type f -print | head -n ${limit}`, "files", root], { on, timeout: 15000 });
  return r.code === 0 ? r.stdout.split("\n").filter(Boolean).map((p) => p.replace(/^\.\//, "")) : [];
}

// Last-modified times (ms) of absolute local paths.
async function modifiedTimes(paths) {
  if (!paths.length) return {};
  // Missing paths are left out of the result; null means the lookup itself failed.
  if (window()?.platform === "windows") {
    const list = paths.map(psQuote).join(",");
    const r = await exec("powershell", PS(`@(${list}) | ForEach-Object { $i = Get-Item -LiteralPath $_ -ErrorAction SilentlyContinue; if ($i) { $_ + [char]9 + [long]($i.LastWriteTimeUtc - [datetime]'1970-01-01').TotalMilliseconds } }`), { timeout: 10000 });
    if (r.code !== 0) return null;
    const out = {};
    for (const line of r.stdout.split(/\r?\n/)) { const [p, t] = line.split("\t"); if (p && t) out[norm(p)] = Number(t); }
    return out;
  }
  const r = await exec("sh", ["-c", 'for p; do t=$(stat -c %Y "$p" 2>/dev/null || stat -f %m "$p" 2>/dev/null) && printf "%s\\t%s\\n" "$p" "$t"; done', "mt", ...paths], { timeout: 10000 });
  if (r.code !== 0) return null;
  const out = {};
  for (const line of r.stdout.split("\n")) { const [p, t] = line.split("\t"); if (p && t) out[norm(p)] = Number(t) * 1000; }
  return out;
}

// Subsequence match; higher is better, null if no match. Name hits beat path hits.
function fuzzy(query, path) {
  const q = query.toLowerCase(), p = path.toLowerCase(), name = base(p);
  if (name.includes(q)) return 1000 - name.indexOf(q) * 2 - name.length;
  if (p.includes(q)) return 600 - p.length;
  let i = 0, score = 300, last = -1;
  for (let j = 0; j < p.length && i < q.length; j++) {
    if (p[j] === q[i]) { score -= last < 0 ? 0 : (j - last - 1); last = j; i++; }
  }
  return i === q.length ? score - p.length : null;
}

// ---- persistent state: <app home>/midnight-files/{state,marks}.json -----------
const DATA = () => norm(appHome()) + "/midnight-files";
async function readJson(path) {
  const text = await readTextFile(path).catch(() => null);
  try { return { text, data: text ? JSON.parse(text) : {} }; } catch { return { text, data: {} }; }
}
// Read-modify-write against the snapshot; retries when mark.py wrote in between.
async function updateJson(path, change) {
  await fs.mkdir(DATA(), { recursive: true }).catch(() => {});
  for (let attempt = 0; attempt < 5; attempt++) {
    const { text, data } = await readJson(path);
    const next = change(data && typeof data === "object" ? data : {});
    try { await writeTextFile(path, JSON.stringify(next, null, 1), text); return next; }
    catch { /* stale snapshot: read again */ }
  }
  throw new Error("Could not save " + base(path));
}

const MARK_COLOR = (t, c) => c === "read" ? t.ansi4 : c === "warn" ? t.blocked : t.ansi5;

// A reviewed file's bookmark: the agent's tag (the whole-file mark's, else the newest), or the start of a note.
function bookmarkOf(marks) {
  const whole = marks.find((m) => !m.line);
  const tagged = whole?.tag ? whole : [...marks].sort((a, b) => b.ts - a.ts).find((m) => m.tag);
  const main = whole ?? tagged ?? marks[0];
  const label = tagged?.tag || (main.note ?? "").split(/[:;,(]|\.\s/)[0].trim() || "Reviewed";
  return { label, color: main.color, notes: marks.map((m) => m.note).filter(Boolean).join(" · ") };
}

// Where a line mark is now: its anchor text near the saved line, else the saved line.
function resolveLine(lines, mark) {
  if (!mark.line) return null;
  const at = mark.line - 1, a = mark.anchor;
  if (!a || lines[at]?.trim() === a) return Math.min(mark.line, Math.max(1, lines.length));
  for (let d = 1; d < lines.length; d++) {
    if (lines[at - d]?.trim() === a) return at - d + 1;
    if (lines[at + d]?.trim() === a) return at + d + 1;
  }
  return Math.min(mark.line, Math.max(1, lines.length));
}

export default class MidnightFiles extends View {
  init(_props, cx) {
    this.state = { pins: {}, opened: {}, expanded: {}, order: {} };
    this.folderFiles = {};    // pinned folder -> its files (relative to root), listed directly
    this.marks = {};
    this.ctx = null;          // { key, cwd, on, root, git }
    this.files = null;        // relative paths under root
    this.mtimes = {};
    this.treeOpen = false;
    this.entries = new Map(); this.folders = new Set(); this.gitMarks = {};
    this.hover = null;
    this.drag = null;         // a pressed top row: { key, from, active, over, after }
    this.dragged = false;     // the last press ended as a drag: its click doesn't count
    this.doc = null;          // the open file
    this.query = "";
    this.input = InputState.new({ placeholder: "Find a file…" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim(); this.at = 0; this.ensureFiles(cx); cx.notify(); });
    this.input.on("submit", (_e, cx) => { const hit = this.results()[this.at ?? 0]; if (hit) this.open(join(this.ctx.root, hit), cx); });
    this.at = 0;
    this.handle = cx.focus_handle();
    this.seenOpen = shared("midnight-files.open")?.ts ?? 0;
    this.seenFocus = shared("midnight-files.focus") ?? 0;
    if (checking()) return;

    cx.spawn(async (cx) => { await this.loadData(); cx.notify(); this.watchData(cx); });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand().catch(() => null);
        if (c === null) return;
        if (c === "save") await this.save(cx);
        else if (c === "focus") this.focusFilter(cx);
        else if (c === "open-top") this.openTop(cx);
        cx.notify();
      }
    });
    // Backup for the folder watch: an agent's edit to the open file shows within seconds.
    cx.timer.every(3000, (cx) => {
      if (this.doc && window()?.visible !== false) this.checkDisk(this.doc, cx);
    });
    cx.timer.every(10000, (cx) => {
      if (window()?.visible === false || window()?.active === false) return;
      this.refreshTimes(cx);
      this.loadPinnedFolders(cx);
      if (this.treeOpen) this.refreshTree(cx);
    });
  }

  close() { this.docWatch?.cancel(); this.dataWatch?.cancel(); this.doc?.state?.release(); }

  // ---- data -----------------------------------------------------------------------
  async loadData() {
    const [s, m] = await Promise.all([readJson(DATA() + "/state.json"), readJson(DATA() + "/marks.json")]);
    this.state = { pins: s.data.pins ?? {}, opened: s.data.opened ?? {}, expanded: s.data.expanded ?? {}, order: s.data.order ?? {} };
    this.marks = m.data ?? {};
  }

  watchData(cx) {
    cx.spawn(async (cx) => {
      await fs.mkdir(DATA(), { recursive: true }).catch(() => {});
      for (;;) {
        try {
          this.dataWatch = watchFolder(DATA());
          const changed = await this.dataWatch;
          if (!changed.length) return; // cancelled
        } catch { await cx.sleep(5000); }
        await this.loadData();
        this.loadPinnedFolders(cx);
        this.refreshTimes(cx);
        cx.notify();
      }
    });
  }

  saveState(change) {
    change(this.state);
    const snapshot = JSON.parse(JSON.stringify(this.state));
    updateJson(DATA() + "/state.json", () => snapshot).catch((e) => notify({ title: "Files", body: String(e), level: "error" }));
  }

  isMarked(rel) { return Boolean(this.marks[join(this.ctx.root, rel)]?.length); }
  pins() { return this.ctx ? this.state.pins[this.ctx.root] ?? [] : []; }
  isPinned(rel) { return this.pins().includes(rel); }
  togglePin(rel, cx) {
    const root = this.ctx.root;
    this.saveState((s) => {
      const list = s.pins[root] ?? [];
      s.pins[root] = list.includes(rel) ? list.filter((p) => p !== rel) : [...list, rel];
      if (!s.pins[root].length) delete s.pins[root];
      if (rel.endsWith("/") && s.expanded[root]) {
        s.expanded[root] = s.expanded[root].filter((p) => !p.startsWith(rel));
        if (!s.expanded[root].length) delete s.expanded[root];
      }
    });
    if (rel.endsWith("/")) this.loadPinnedFolders(cx);
    this.refreshTimes(cx);
    cx.notify();
  }

  // ---- order of the top section: state.order[root], files and folders ("docs/") mixed --
  // The saved order, with items it doesn't know yet at the end: files, then folders.
  // Items that are gone for now (an agent clearing and re-adding its marks) keep their place.
  withNew(order) {
    const { files, folders } = this.topFiles(), known = new Set(order);
    const fresh = [...files, ...folders.map((f) => f.folder)].filter((key) => !known.has(key));
    return [...order, ...fresh];
  }

  // Applied to the file's own order, not to a snapshot, so a failed read can't wipe it.
  updateOrder(change) {
    const root = this.ctx.root;
    this.state.order[root] = change(this.state.order[root] ?? []);
    updateJson(DATA() + "/state.json", (d) => {
      d.order ??= {};
      d.order[root] = change(d.order[root] ?? []);
      return d;
    }).catch((e) => notify({ title: "Files", body: String(e), level: "error" }));
  }

  // Give new items a fixed place.
  settleOrder() {
    const order = this.state.order[this.ctx.root] ?? [];
    const next = this.withNew(order);
    if (next.length > order.length) this.updateOrder((list) => [...list, ...next.filter((key) => !list.includes(key))]);
  }

  dragOver(key, e, cx) {
    const d = this.drag;
    if (!d || e.pressed_button !== "left") return;
    if (this.isMarked(key) !== this.isMarked(d.key)) return; // marked files stay above pinned ones
    // Moving within the pressed item is still a click.
    if (!d.active && (key === d.key || Math.hypot(e.position.x - d.from.x, e.position.y - d.from.y) < DRAG_START)) return;
    const after = e.local_position.y > e.bounds.height / 2;
    if (d.active && d.over === key && d.after === after) return;
    Object.assign(d, { active: true, over: key, after });
    cx.notify();
  }

  endDrag(drop, cx) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (!d.active) return;
    this.dragged = true;
    if (drop && d.over !== d.key && this.ctx?.root === d.root) {
      const all = this.withNew(this.state.order[d.root] ?? []).filter((key) => key !== d.key);
      const at = all.indexOf(d.over);
      if (at >= 0) {
        all.splice(at + (d.after ? 1 : 0), 0, d.key);
        this.updateOrder(() => all);
      }
    }
    cx.notify();
  }

  // Folders in the pinned section start folded; the ones opened are saved ("docs/", "docs/paper/").
  isExpanded(folder) { return this.ctx ? (this.state.expanded[this.ctx.root] ?? []).includes(folder) : false; }
  toggleExpanded(folder, cx) {
    const root = this.ctx.root;
    this.saveState((s) => {
      const list = s.expanded[root] ?? [];
      s.expanded[root] = list.includes(folder) ? list.filter((p) => p !== folder) : [...list, folder];
      if (!s.expanded[root].length) delete s.expanded[root];
    });
    cx.notify();
  }

  // Pinned folders list their own files, ignored ones too (git ls-files would skip
  // a folder that .gitignore or .git/info/exclude leaves out).
  loadPinnedFolders(cx) {
    const ctx = this.ctx;
    if (!ctx || this.foldersLoading) return;
    const folders = this.pins().filter((p) => p.endsWith("/"));
    if (!folders.length) return;
    this.foldersLoading = true;
    cx.spawn(async (cx) => {
      const lists = await Promise.all(folders.map((f) =>
        fileList(join(ctx.root, f.slice(0, -1)), ctx.on, false, PINNED_FOLDER).catch(() => null)));
      this.foldersLoading = false;
      if (this.ctx !== ctx) return;
      const next = {};
      folders.forEach((f, i) => { if (lists[i]) next[f] = lists[i].map((p) => f + p.replace(/\\/g, "/")); });
      this.folderFiles = next;
      this.refreshTimes(cx);
      cx.notify();
    });
  }

  updateMarks(change, cx) {
    change(this.marks);
    cx.notify();
    updateJson(DATA() + "/marks.json", (d) => { change(d); return d; })
      .catch((e) => notify({ title: "Files", body: String(e), level: "error" }));
  }

  // Marks stay in marks.json once seen: their row goes, and when all of a file's are
  // seen the file shows a bookmark instead. mark.py drops seen marks on its next add.
  seeMarks(abs, which, cx) {
    const fresh = (m) => !m.seen && which(m);
    if (!this.marks[abs]?.some(fresh)) return;
    const now = Date.now();
    this.updateMarks((d) => { for (const m of d[abs] ?? []) if (fresh(m)) m.seen = now; }, cx);
  }
  // A clicked line mark sees only itself; opening the file as a whole sees its whole-file mark.
  seeOpened(abs, line, mark, cx) { this.seeMarks(abs, (m) => mark ? m.id === mark.id : !line && !m.line, cx); }

  // Takes the file out of the marked section (it stays if it's pinned too).
  clearMarks(rel, cx) {
    const abs = join(this.ctx.root, rel);
    this.updateMarks((d) => { delete d[abs]; }, cx);
    if (!this.isPinned(rel)) this.updateOrder((list) => list.filter((key) => key !== rel));
  }

  // ---- where we are ---------------------------------------------------------------
  syncContext(cx) {
    const { cwd, on } = location();
    const key = JSON.stringify([on, norm(cwd)]);
    if (!cwd || key === this.ctx?.key || key === this.resolving) return;
    this.resolving = key;
    cx.spawn(async (cx) => {
      const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
      if (this.resolving !== key) return;
      this.resolving = null;
      const git = top?.code === 0;
      const root = norm(git ? top.stdout.trim() : cwd);
      const same = this.ctx && this.ctx.root === root && this.ctx.on === on;
      this.ctx = { key, cwd: norm(cwd), on, root, git };
      if (same) return;
      this.files = null; this.filesLoading = false; this.entries = new Map(); this.folders = new Set(); this.gitMarks = {};
      this.mtimes = {}; this.folderFiles = {};
      if (this.query) this.ensureFiles(cx);
      this.loadPinnedFolders(cx);
      this.refreshTimes(cx);
      if (this.treeOpen) this.refreshTree(cx);
      cx.notify();
    });
  }

  ensureFiles(cx, force) {
    const ctx = this.ctx;
    if (!ctx || this.filesLoading || (this.files && !force)) return;
    this.filesLoading = true;
    cx.spawn(async (cx) => {
      const list = await fileList(ctx.root, ctx.on, ctx.git).catch(() => []);
      if (this.ctx !== ctx) return;
      this.files = list.map((p) => p.replace(/\\/g, "/"));
      this.filesLoading = false;
      this.refreshTimes(cx);
      cx.notify();
    });
  }

  // Files of the top section: pinned files, files in pinned folders, marked files.
  topFiles() {
    const root = this.ctx?.root;
    if (!root) return { files: [], folders: [] };
    const pins = this.pins(), set = new Set();
    for (const p of pins) if (!p.endsWith("/")) set.add(p);
    for (const abs of Object.keys(this.marks)) {
      const rel = relTo(root, abs);
      if (rel && this.marks[abs]?.length) set.add(rel);
    }
    const folders = pins.filter((p) => p.endsWith("/")).map((folder) => ({
      folder,
      files: (this.folderFiles[folder] ?? []).filter((f) => !set.has(f)),
      loaded: folder in this.folderFiles,
    }));
    return { files: [...set], folders };
  }

  recency(rel) {
    const abs = join(this.ctx.root, rel);
    return Math.max(this.mtimes[abs] ?? 0, this.state.opened[abs] ?? 0);
  }

  refreshTimes(cx) {
    const ctx = this.ctx;
    if (ctx?.on) this.settleOrder(); // no times for remote files
    if (!ctx || ctx.on || this.timesLoading) return;
    const { files, folders } = this.topFiles();
    // Pinned and marked files and pinned folders: checked for being deleted too.
    const own = [...files, ...folders.map((f) => f.folder.slice(0, -1))].map((r) => join(ctx.root, r));
    const paths = [...own, ...folders.flatMap((f) => f.files).map((r) => join(ctx.root, r))];
    if (!paths.length) return;
    this.timesLoading = true;
    cx.spawn(async (cx) => {
      try {
        const asked = paths.slice(0, 400);
        const times = await modifiedTimes(asked);
        if (this.ctx === ctx && times) {
          this.mtimes = times;
          const missing = new Set(own.filter((p) => asked.includes(p) && !(p in times)));
          // Gone on two checks in a row: deleted, not mid-rewrite. Drop its pin and marks.
          const gone = [...missing].filter((p) => this.missing?.has(p));
          this.missing = missing;
          if (gone.length) this.forget(ctx.root, gone);
          this.settleOrder();
        }
      } catch {}
      this.timesLoading = false;
      cx.notify();
    });
  }

  forget(root, gone) {
    const rels = new Set(gone.map((p) => relTo(root, p)));
    const order = this.state.order[root] ?? [];
    if ([...this.pins(), ...order].some((p) => rels.has(p.replace(/\/$/, "")))) {
      this.saveState((s) => {
        s.order[root] = order.filter((p) => !rels.has(p.replace(/\/$/, "")));
        s.pins[root] = (s.pins[root] ?? []).filter((p) => !rels.has(p) && !rels.has(p.replace(/\/$/, "")));
        if (!s.pins[root].length) delete s.pins[root];
      });
    }
    const marked = gone.filter((p) => this.marks[p]?.length);
    if (marked.length) {
      for (const p of marked) delete this.marks[p];
      updateJson(DATA() + "/marks.json", (d) => { for (const p of marked) delete d[p]; return d; }).catch(() => {});
    }
  }

  // ---- tree -----------------------------------------------------------------------
  async loadFolder(rel, ctx) {
    const list = await directory(join(ctx.root, rel), ctx.on);
    if (this.ctx !== ctx) return;
    this.entries.set(rel, list.slice(0, PER_FOLDER).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
  }

  refreshTree(cx) {
    const ctx = this.ctx;
    if (!ctx || this.treeLoading) return;
    this.treeLoading = true;
    cx.spawn(async (cx) => {
      try {
        for (const rel of ["", ...this.folders]) { if (this.ctx !== ctx) return; await this.loadFolder(rel, ctx); }
        if (ctx.git) {
          const r = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=off", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: ctx.root, on: ctx.on }).catch(() => null);
          const marks = {};
          if (r?.code === 0) for (const e of r.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = e.slice(0, 2);
            marks[e.slice(3)] = xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
          }
          if (this.ctx === ctx) this.gitMarks = marks;
        }
        this.treeError = null;
      } catch (e) { this.treeError = String(e); }
      finally { this.treeLoading = false; cx.notify(); }
    });
  }

  toggleFolder(rel, cx) {
    if (this.folders.has(rel)) {
      for (const f of [...this.folders]) if (f === rel || f.startsWith(rel + "/")) { this.folders.delete(f); this.entries.delete(f); }
    } else {
      this.folders.add(rel);
      const ctx = this.ctx;
      cx.spawn(async (cx) => { try { await this.loadFolder(rel, ctx); } catch (e) { this.treeError = String(e); } cx.notify(); });
    }
    cx.notify();
  }

  // ---- the open file --------------------------------------------------------------
  open(abs, cx, line, mark) {
    abs = norm(abs);
    const ctx = this.ctx, on = ctx && relTo(ctx.root, abs) !== null ? ctx.on : null;
    if (this.doc?.path === abs) { this.seeOpened(abs, line, mark, cx); if (line || mark) this.jump(line, mark, cx); return; }
    if (this.doc?.dirty) { notify({ title: "Unsaved changes", body: `Save or discard ${base(this.doc.path)} first (Ctrl+S, or Revert).`, level: "warning" }); return; }
    this.seeOpened(abs, line, mark, cx);
    this.closeDoc();
    // Back from a file lands on the main list, not the old search.
    if (this.query) { this.input.set_value(""); this.query = ""; this.at = 0; }
    this.input.blur();
    const doc = { path: abs, on, md: MD.test(abs), mode: MD.test(abs) && !line && !mark?.line ? "preview" : "edit", loading: true };
    this.doc = doc;
    if (!on) this.saveState((s) => {
      s.opened[abs] = Date.now();
      const keep = Object.entries(s.opened).sort((a, b) => b[1] - a[1]).slice(0, 300);
      s.opened = Object.fromEntries(keep);
    });
    cx.spawn(async (cx) => {
      await this.load(doc, cx);
      if (this.doc === doc && (line || mark)) this.jump(line, mark, cx);
      this.watchDoc(doc, cx);
      cx.notify();
    });
    cx.notify();
  }

  async load(doc, cx) {
    try {
      const raw = await readTextFile(doc.path, { on: doc.on });
      if (this.doc !== doc) return;
      if (raw === null) { doc.error = "This file no longer exists"; return; }
      if (raw.includes("\0")) { doc.error = "Binary file · no text view"; return; }
      doc.crlf = raw.includes("\r\n");
      doc.raw = raw;
      doc.text = doc.crlf ? raw.replace(/\r\n/g, "\n") : raw;
      if (doc.state) {
        // Reload in place: a new editor would blank the view and re-highlight from scratch.
        if (doc.state.value() !== doc.text) doc.state.set_value(doc.text);
        doc.dirty = false; doc.conflict = false; doc.error = null;
        return;
      }
      const t = theme(), ext = doc.path.includes(".") ? doc.path.split(".").pop().toLowerCase() : "txt";
      doc.state = EditorState.new({
        language: LANG[ext] ?? ext, value: doc.text, readonly: Boolean(doc.on), soft_wrap: true,
        font_family: settings().font_family,
        syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6,
          heading: t.ansi5, strong: t.foreground, code: t.ansi2, quote: t.dim, list: t.ansi4, link: t.ansi4 },
      });
      doc.state.on("change", (_e, cx) => {
        const dirty = doc.state.value() !== doc.text;
        if (dirty !== doc.dirty) { doc.dirty = dirty; cx.notify(); }
      });
      doc.dirty = false; doc.conflict = false; doc.error = null;
    } catch {
      if (this.doc === doc) doc.error = "Cannot open this file (binary, over 1 MiB, or unreadable)";
    } finally { doc.loading = false; }
  }

  // Reload from disk when it changes; warn instead if there are unsaved edits.
  async checkDisk(doc, cx) {
    if (this.doc !== doc || doc.on || doc.saving || doc.loading || doc.checking || doc.raw === undefined) return;
    doc.checking = true;
    try {
      const raw = await readTextFile(doc.path).catch(() => undefined);
      if (this.doc !== doc || raw === undefined || raw === doc.raw || doc.saving) return;
      if (raw === null) { doc.conflict = true; return; }
      if (doc.dirty) { doc.conflict = true; return; }
      const sel = doc.state?.selected_range();
      await this.load(doc, cx);
      if (sel && doc.state) try { const at = Math.min(sel.start, doc.text.length); doc.state.set_selected_range({ start: at, end: at }); } catch {}
    } finally { doc.checking = false; cx.notify(); }
  }

  watchDoc(doc, cx) {
    if (doc.on) return;
    cx.spawn(async (cx) => {
      while (this.doc === doc) {
        const watch = watchFolder(dirOf(doc.path));
        this.docWatch = watch;
        await this.checkDisk(doc, cx); // anything missed while no watch was running
        let changed;
        try { changed = await watch; } catch { await cx.sleep(3000); continue; }
        if (this.doc !== doc || !changed.length) return;
      }
    });
  }

  closeDoc() {
    this.docWatch?.cancel(); this.docWatch = null;
    this.doc?.state?.release();
    this.doc = null;
  }

  back(cx) {
    if (this.doc?.dirty) { notify({ title: "Unsaved changes", body: "Save (Ctrl+S) or Revert first.", level: "warning" }); return; }
    this.closeDoc(); cx.notify();
  }

  // Select the line a mark points at (or `line`), scrolled into view.
  jump(line, mark, cx) {
    const doc = this.doc;
    if (!doc?.state) return;
    const lines = doc.text.split("\n");
    const n = mark ? resolveLine(lines, mark) : line;
    if (!n) return;
    doc.mode = "edit";
    doc.jumped = mark ? { line: n, note: mark.note, color: mark.color } : null;
    let start = 0;
    for (let i = 0; i < n - 1 && i < lines.length; i++) start += lines[i].length + 1;
    const end = start + (lines[n - 1]?.length ?? 0);
    cx.notify();
    // The editor scrolls just enough to show the selection: go a dozen lines past
    // the mark first, so it lands with context below it rather than on the edge.
    let past = start;
    for (let i = n - 1; i < Math.min(n + 11, lines.length - 1); i++) past += lines[i].length + 1;
    cx.timer.after(60, (cx) => {
      if (this.doc !== doc) return;
      doc.state.focus();
      doc.state.set_selected_range({ start: past, end: past });
      cx.timer.after(40, () => { if (this.doc === doc) doc.state.set_selected_range({ start, end }); });
    });
  }

  async save(cx, force) {
    const doc = this.doc;
    if (!doc?.state || doc.saving) return;
    if (doc.on) { notify({ title: "Read-only", body: "Files on other machines can't be saved from here.", level: "warning" }); return; }
    const text = doc.state.value();
    if (!force && text === doc.text) return;
    doc.saving = true;
    try {
      const out = doc.crlf ? text.replace(/\n/g, "\r\n") : text;
      const expected = force ? await readTextFile(doc.path) : doc.raw;
      await writeTextFile(doc.path, out, expected);
      doc.raw = out; doc.text = text; doc.dirty = false; doc.conflict = false;
      if (doc.md) doc.mode = "preview"; // saved Markdown goes back to reading
    } catch {
      doc.conflict = true;
    } finally { doc.saving = false; cx.notify(); }
  }

  async revert(cx) {
    const doc = this.doc;
    if (!doc) return;
    if (doc.state && !doc.conflict) {
      // Back to the text as last opened or saved: it's in memory, no disk read.
      doc.state.set_value(doc.text);
      doc.dirty = false;
      cx.notify();
      return;
    }
    doc.dirty = false;
    await this.load(doc, cx); // Reload after a conflict: take what's on disk now
    cx.notify();
  }

  focusFilter(cx) {
    if (this.doc && !this.doc.dirty) this.closeDoc();
    cx.timer.after(50, () => this.input.focus());
    cx.notify();
  }

  // The newest file of the Pinned & marked list.
  openTop(cx) {
    if (!this.ctx) return;
    const rel = this.topFiles().files.sort((a, b) => this.recency(b) - this.recency(a))[0];
    if (!rel) return;
    const abs = join(this.ctx.root, rel), marks = this.marks[abs] ?? [];
    const fresh = marks.filter((m) => !m.seen);
    const first = fresh.some((m) => !m.line) ? null : fresh.sort((a, b) => a.line - b.line)[0];
    this.open(abs, cx, null, first);
  }

  results() {
    if (!this.query || !this.files) return [];
    const out = [];
    for (const f of this.files) { const s = fuzzy(this.query, f); if (s !== null) out.push([s, f]); }
    return out.sort((a, b) => b[0] - a[0]).slice(0, 60).map((x) => x[1]);
  }

  // ---- render ---------------------------------------------------------------------
  pinButton(id, rel, t, show) {
    const pinned = this.isPinned(rel);
    return div().id(id).flex_none().p(3).rounded(5).cursor_pointer()
      .when(!pinned && !show, (el) => el.opacity(0))
      .hover((s) => s.bg(t.raised))
      .on_click((_e, cx) => { cx.stop_propagation(); this.togglePin(rel, cx); })
      .child(svg(ICON(pinned ? "pin" : "pin")).size(12).text_color(pinned ? t.ansi5 : t.dim));
  }

  // Ctrl+click a row: open it outside Herdr, in the program config.json's "open" names for
  // its extension ({"open": {"md": ["markpad"]}}), else the OS default app (folders: the
  // file manager). Ctrl+Shift+click: copy its absolute path (backslashes on Windows).
  // Remote files can't open here, so they copy too. False on a plain click.
  ctrlClick(e, abs, cx) {
    if (!e.modifiers.control) return false;
    cx.stop_propagation();
    const local = !this.ctx.on;
    const path = local && window()?.platform === "windows" ? abs.replace(/\//g, "\\") : abs;
    if (e.modifiers.shift || !local) {
      cx.write_to_clipboard(path);
      notify({ title: "Path copied", body: path, level: "success" });
      return true;
    }
    this.seeOpened(abs, null, null, cx);
    cx.spawn(async () => {
      const ext = /\.([^./]+)$/.exec(abs)?.[1]?.toLowerCase();
      const program = ext ? (await readJson(DATA() + "/config.json")).data?.open?.[ext] : null;
      const argv = typeof program === "string" ? [program] : program;
      if (Array.isArray(argv) && argv.length && argv.every((a) => typeof a === "string")) await openWith(argv, path);
      else await openExternal(path);
    });
    return true;
  }

  // Pressing a top row may start a drag; its click then doesn't open or fold anything.
  draggable(row, key, click) {
    return row
      .on_mouse_down("left", (e) => { this.dragged = false; this.drag = { key, root: this.ctx.root, from: e.position, active: false }; })
      .on_click((e, cx) => { if (!this.dragged && !this.drag?.active) click(e, cx); });
  }

  // One top item (a file with its marks, a folder with its tree): a drop target.
  topItem(key, rows, t) {
    const d = this.drag?.active ? this.drag : null;
    return v_flex().id(`item-${key}`).relative().flex_none().gap(1)
      .when(d?.key === key, (el) => el.opacity(0.5))
      .on_mouse_move((e, cx) => this.dragOver(key, e, cx))
      .children(rows)
      .when(d?.over === key && d.key !== key, (el) => {
        const line = div().absolute().left(0).right(0).h(2).bg(t.accent);
        return el.child(d.after ? line.bottom(0) : line.top(0));
      });
  }

  fileRow(rel, t, { depth = 0, label, sub, dot, bookmark, idPrefix = "f", drag = false, onRemove } = {}) {
    const abs = join(this.ctx.root, rel), id = `${idPrefix}-${rel}`, hovered = this.hover === id;
    const click = (e, cx) => this.ctrlClick(e, abs, cx) || (IMAGE.test(rel) && !this.ctx.on ? (this.seeOpened(abs, null, null, cx), openExternal(abs)) : this.open(abs, cx));
    const row = h_flex().id(id).h(28).flex_none().pl(8 + depth * 16).pr(4).gap(7).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(this.doc?.path === abs, (el) => el.bg(t.selected))
      .on_hover((h, cx) => { const next = h ? id : this.hover === id ? null : this.hover; if (next !== this.hover) { this.hover = next; cx.notify(); } })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.togglePin(rel, cx); })
      .child(dot ? div().size(8).mx(3).flex_none().rounded(4).bg(dot) : svg(ICON(MD.test(rel) ? "file-text" : "file")).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().child(label ?? base(rel)))
      .when(Boolean(sub), (el) => el.child(div().flex_none().max_w(140).truncate().text_size(11).text_color(t.dim).child(sub)))
      .child(this.pinButton(`${id}-pin`, rel, t, hovered))
      .when(Boolean(bookmark), (el) => el.pr(0).child(this.bookmark(`${id}-bm`, bookmark, hovered ? t.hover : t.background, onRemove, t)))
      .when(Boolean(onRemove) && !bookmark, (el) => el.child(div().id(`${id}-x`).flex_none().p(3).rounded(5).cursor_pointer().hover((s) => s.bg(t.raised))
        .on_click((_e, cx) => { cx.stop_propagation(); onRemove(cx); })
        .child(svg(ICON("x")).size(11).text_color(t.dim))));
    return drag ? this.draggable(row, rel, click) : row.on_click(click);
  }

  // A ribbon with a tip pointing left and an x, flush with the row's right end. The tip is cut
  // out of one rectangle in the row's colour (`behind`): a separate triangle lands a pixel off.
  bookmark(id, { label, color, notes }, behind, onRemove, t) {
    const c = MARK_COLOR(t, color);
    return h_flex().id(id).relative().flex_none().h(18).pl(12).pr(4).gap(4).items_center().bg(c).rounded_r(3)
      .when(Boolean(notes), (el) => el.tooltip(notes))
      .child(svg(ICON("bookmark-cut")).absolute().left(-2).top(-2).w(10).h(22).text_color(behind))
      .child(div().max_w(150).truncate().text_size(11).font_medium().text_color(t.background).child(label))
      .child(div().id(`${id}-x`).flex_none().p(2).rounded(4).cursor_pointer().opacity(0.6).hover((s) => s.opacity(1))
        .on_click((_e, cx) => { cx.stop_propagation(); onRemove(cx); })
        .child(svg(ICON("x")).size(10).text_color(t.background)));
  }

  // One row per unseen mark: the whole-file one first (no line), then by line.
  markRows(rel, t, out) {
    const abs = join(this.ctx.root, rel);
    const marks = (this.marks[abs] ?? []).filter((m) => !m.seen).sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
    for (const m of marks) {
      const id = `m-${m.id}`;
      out.push(h_flex().id(id).min_h(24).flex_none().pl(30).pr(4).gap(7).items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.open(abs, cx, null, m.line ? m : null))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.togglePin(rel, cx); })
        .child(div().size(6).flex_none().rounded(3).bg(MARK_COLOR(t, m.color)))
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).child(m.note || "(no note)"))
        .when(Boolean(m.line), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`:${m.line}`)))
        .child(div().id(`${id}-x`).flex_none().p(3).rounded(5).cursor_pointer().hover((s) => s.bg(t.raised))
          .on_click((_e, cx) => { cx.stop_propagation(); this.seeMarks(abs, (x) => x.id === m.id, cx); })
          .child(svg(ICON("x")).size(11).text_color(t.dim))));
    }
  }

  topSection(t) {
    const items = [], root = this.ctx.root;
    const top = this.topFiles(), files = new Set(top.files), folders = new Map(top.folders.map((f) => [f.folder, f]));
    // Marked files first, then what's only pinned; each group in the saved order.
    const order = this.withNew(this.state.order[root] ?? []);
    for (const key of [...order.filter((k) => this.isMarked(k)), ...order.filter((k) => !this.isMarked(k))]) {
      const out = [];
      if (files.has(key)) this.topFile(key, t, out);
      else if (folders.has(key)) this.topFolder(folders.get(key), t, out);
      else continue;
      items.push(this.topItem(key, out, t));
    }
    if (!items.length) items.push(div().px(10).py(8).text_size(12).text_color(t.dim)
      .child("Nothing pinned yet."));
    return items;
  }

  topFile(rel, t, out) {
    const abs = join(this.ctx.root, rel), marks = this.marks[abs] ?? [];
    const whole = marks.find((m) => !m.line);
    const first = whole ?? marks[0], reviewed = marks.length > 0 && marks.every((m) => m.seen);
    out.push(this.fileRow(rel, t, {
      sub: dirOf(rel), dot: first && !reviewed ? MARK_COLOR(t, first.color) : null,
      bookmark: reviewed ? bookmarkOf(marks) : null, idPrefix: "top", drag: true,
      onRemove: first ? (cx) => this.clearMarks(rel, cx) : null,
    }));
    this.markRows(rel, t, out);
  }

  topFolder({ folder, files, loaded }, t, out) {
    const open = this.isExpanded(folder);
    out.push(this.folderRow(folder, folder, 0, open, t, { pinned: true }));
    if (!open) return;
    if (!loaded) out.push(div().pl(40).py(2).text_size(11).text_color(t.dim).child("Loading…"));
    else if (!files.length) out.push(div().pl(40).py(2).text_size(11).text_color(t.dim).child("Empty"));
    else this.pinnedTree(folder, files, 1, out, t);
  }

  // A folder row of the pinned section. Click folds; right-click pins or unpins it.
  folderRow(path, label, depth, open, t, { pinned = false } = {}) {
    const id = `pf-${path}`, hovered = this.hover === id;
    const click = (e, cx) => this.ctrlClick(e, join(this.ctx.root, path.slice(0, -1)), cx) || this.toggleExpanded(path, cx);
    const row = h_flex().id(id).h(28).flex_none().pl(8 + depth * 16).pr(4).gap(7).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_hover((h, cx) => { const next = h ? id : this.hover === id ? null : this.hover; if (next !== this.hover) { this.hover = next; cx.notify(); } })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.togglePin(path, cx); })
      .child(svg(ICON(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
      .child(svg(ICON("folder")).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().when(pinned, (el) => el.text_color(t.muted)).child(label))
      .child(this.pinButton(`${id}-pin`, path, t, pinned || hovered));
    return pinned ? this.draggable(row, path, click) : row.on_click(click);
  }

  // The files under a pinned folder as a tree: subfolders first (folded until opened), then files,
  // both alphabetical like the file tree.
  pinnedTree(prefix, files, depth, out, t) {
    const subs = new Set(), here = [];
    for (const f of files) {
      const rest = f.slice(prefix.length), cut = rest.indexOf("/");
      if (cut < 0) here.push(f); else subs.add(prefix + rest.slice(0, cut + 1));
    }
    for (const sub of [...subs].sort((a, b) => a.localeCompare(b))) {
      const open = this.isExpanded(sub);
      out.push(this.folderRow(sub, base(sub.slice(0, -1)), depth, open, t));
      if (open) this.pinnedTree(sub, files.filter((f) => f.startsWith(sub)), depth + 1, out, t);
    }
    here.sort((a, b) => a.localeCompare(b));
    for (const rel of here) out.push(this.fileRow(rel, t, { depth, idPrefix: "pff" }));
  }

  treeRows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const e of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (!e.dir) {
        const mark = this.gitMarks[rel];
        out.push(this.fileRow(rel, t, { depth, idPrefix: "tree", sub: mark }));
        continue;
      }
      const open = this.folders.has(rel), id = `td-${rel}`, hovered = this.hover === id;
      out.push(h_flex().id(id).h(28).flex_none().pl(8 + depth * 16).pr(4).gap(7).items_center().rounded(7).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((h, cx) => { const next = h ? id : this.hover === id ? null : this.hover; if (next !== this.hover) { this.hover = next; cx.notify(); } })
        .on_click((e, cx) => this.ctrlClick(e, join(this.ctx.root, rel), cx) || this.toggleFolder(rel, cx))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.togglePin(rel + "/", cx); })
        .child(svg(ICON(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
        .child(svg(ICON("folder")).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(e.name))
        .child(this.pinButton(`${id}-pin`, rel + "/", t, hovered)));
      if (open) this.treeRows(rel, depth + 1, out, t);
    }
    return out;
  }

  section(id, label, t, extra) {
    return h_flex().id(id).h(24).mt(6).flex_none().px(8).gap(6).items_center().text_size(11).text_color(t.dim).font_medium()
      .child(div().flex_1().child(label)).when(Boolean(extra), (el) => el.child(extra));
  }

  listView(t) {
    // A drag ends on release; outside the list, or with the button let go outside the window, it's cancelled.
    const body = v_flex().id("mf-list").flex_1().min_h(0).overflow_y_scrollbar().p(6).gap(1)
      .on_window_mouse_move((e, cx) => { if (this.drag && e.pressed_button !== "left") this.endDrag(false, cx); })
      .on_window_mouse_up("left", (e, cx) => {
        const p = e.local_position, b = e.bounds;
        this.endDrag(Boolean(p && b) && p.x >= 0 && p.y >= 0 && p.x <= b.width && p.y <= b.height, cx);
      });
    if (!this.ctx) return body.child(div().p(8).text_size(12).text_color(t.dim).child("No folder"));
    if (this.query) {
      const hits = this.results();
      return body
        .child(this.section("mf-hits-h", this.files ? `${hits.length >= 60 ? "60+" : hits.length} matches` : "Listing files…", t))
        .children(hits.map((rel, i) => this.fileRow(rel, t, { sub: dirOf(rel), idPrefix: "hit" })
          .when(i === this.at, (el) => el.bg(t.hover))));
    }
    const treeHeader = h_flex().id("mf-tree-h").h(28).mt(8).flex_none().px(8).gap(7).items_center().rounded(7).cursor_pointer()
      .text_size(11).text_color(t.dim).font_medium().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.treeOpen = !this.treeOpen; if (this.treeOpen) this.refreshTree(cx); cx.notify(); })
      .child(svg(ICON(this.treeOpen ? "chevron-down" : "chevron-right")).size(12).text_color(t.dim))
      .child(div().flex_1().child("ALL FILES"))
      .child(div().text_color(t.dim).child(base(this.ctx.root)));
    return body
      .child(this.section("mf-top-h", "PINNED & MARKED", t))
      .children(this.topSection(t))
      .child(treeHeader)
      .when(this.treeOpen, (el) => el.children(this.treeRows("", 0, [], t))
        .when(Boolean(this.treeError), (el) => el.child(div().p(8).text_size(12).text_color(t.blocked).child(this.treeError))));
  }

  docView(t) {
    const doc = this.doc, rel = this.ctx ? relTo(this.ctx.root, doc.path) : null;
    const btn = (id, label, fn, accent) => div().id(id).flex_none().px(7).py(2).rounded(5).cursor_pointer().text_size(11)
      .text_color(accent ? t.foreground : t.muted).when(accent, (el) => el.bg(t.raised)).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => fn(cx)).child(label);
    const header = h_flex().h(38).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
      .child(div().id("mf-back").flex_none().w(22).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => this.back(cx)).child("←"))
      .child(div().flex_1().min_w(0).truncate().font_medium().child(base(doc.path)))
      .when(Boolean(doc.dirty), (el) => el.child(div().size(7).flex_none().rounded(4).bg(t.blocked)))
      .when(doc.md && Boolean(doc.state), (el) => el.child(btn("mf-mode", doc.mode === "preview" ? "Edit" : "Preview",
        (cx) => { doc.mode = doc.mode === "preview" ? "edit" : "preview"; cx.notify(); })))
      .when(Boolean(doc.dirty), (el) => el.child(btn("mf-revert", "Revert", (cx) => this.revert(cx))).child(btn("mf-save", "Save", (cx) => this.save(cx), true)))
      .when(rel !== null, (el) => el.child(this.pinButton("mf-doc-pin", rel, t, true)));
    const path = h_flex().flex_none().px(12).pb(4).text_size(11).text_color(t.dim).child(div().truncate().child(rel !== null && rel.includes("/") ? dirOf(rel) : doc.on ? `${doc.on}: read-only` : ""));
    let content;
    if (doc.error) content = div().p(12).text_color(t.dim).child(doc.error);
    else if (!doc.state) content = div().p(12).text_color(t.dim).child("Loading…");
    else if (doc.md && doc.mode === "preview")
      content = v_flex().id("mf-md").flex_1().min_h(0).overflow_y_scrollbar().px(14).py(10)
        .child(TextView.markdown(`mf-md-${doc.path}`, doc.dirty ? doc.state.value() : doc.text).selectable(true));
    else {
      const font = settings();
      content = Editor.new(doc.state).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0);
    }
    const banner = doc.conflict && h_flex().flex_none().mx(8).my(4).px(10).py(6).gap(8).items_center().rounded(7).bg(t.raised).text_size(12)
      .child(div().flex_1().text_color(t.blocked).child("Changed on disk since you opened it."))
      .child(btn("mf-reload", "Reload", (cx) => this.revert(cx)))
      .child(btn("mf-overwrite", "Overwrite", (cx) => this.save(cx, true), true));
    const jumped = doc.jumped && doc.state && doc.mode === "edit" && h_flex().id("mf-jumped").flex_none().mx(8).mb(4).px(10).py(5).gap(8).items_center().rounded(7).bg(t.raised).text_size(12)
      .child(div().size(7).flex_none().rounded(4).bg(MARK_COLOR(t, doc.jumped.color)))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(doc.jumped.note || "Marked line"))
      .child(div().flex_none().text_color(t.dim).child(`:${doc.jumped.line}`))
      .child(div().id("mf-jumped-x").flex_none().p(3).rounded(5).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { doc.jumped = null; cx.notify(); }).child(svg(ICON("x")).size(11).text_color(t.dim)));
    return v_flex().flex_1().min_h(0).child(header).child(path).when(Boolean(banner), (el) => el.child(banner))
      .when(Boolean(jumped), (el) => el.child(jumped)).child(content);
  }

  render(cx) {
    if (!checking()) this.syncContext(cx);
    // Requests from link.js (Ctrl+click a path) and the status bar's Ctrl+Shift+M.
    const req = shared("midnight-files.open");
    if (req?.ts > this.seenOpen) {
      this.seenOpen = req.ts;
      if (this.doc?.path === norm(req.path) || !this.doc?.dirty) cx.timer.after(0, (cx) => this.open(req.path, cx, req.line));
    }
    const focusReq = shared("midnight-files.focus") ?? 0;
    if (focusReq > this.seenFocus) { this.seenFocus = focusReq; cx.timer.after(0, (cx) => this.focusFilter(cx)); }

    const t = theme();
    const root = v_flex().id("midnight-files").track_focus(this.handle).size_full().min_h(0).overflow_hidden()
      .text_color(t.foreground).text_size(13).rounded(10).bg(t.background).border_1().border_color(t.border)
      .on_key_down((e, cx) => {
        if (e.key === "s" && e.modifiers.control && !e.modifiers.shift) { this.save(cx); cx.stop_propagation(); return; }
        if (this.doc || !this.query) {
          if (e.key === "escape" && this.doc) { this.doc.state?.blur(); }
          return;
        }
        const n = this.results().length;
        if (e.key === "down" && n) this.at = (this.at + 1) % n;
        else if (e.key === "up" && n) this.at = (this.at + n - 1) % n;
        else if (e.key === "escape") { this.input.set_value(""); this.query = ""; this.input.blur(); }
        else return;
        cx.stop_propagation();
        cx.notify();
      });
    if (this.doc) return root.child(this.docView(t));
    return root
      .child(h_flex().h(42).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg(ICON("search")).size(14).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .child(this.listView(t));
  }
}
