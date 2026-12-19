# Midnight

A dark and sleek layout from outer space: a dynamic home screen greets you with a night sky of twinkling stars and an animated hand-drawn pixel alien. The Files panel now shows what your agents marked, so you can review or tweak immediately. The sidebar shows your Claude usage and has a focus timer.

![Midnight](preview.png)

## What you see

Top to bottom, the window is a column on `canvas` `#050505`, with no system title bar.

- **Top bar** (26 px, `#050505`): empty, drags the window. On Windows and Linux it has the
  window buttons in the top-right corner (40 px wide each, `dim` icons; close turns
  `#c42b1c` with white on hover). On macOS the traffic lights sit at `[16, 15]`.
- **Body** (a row with 6 px horizontal padding):
  - **Sidebar** (268 px, 56–460 px, 10/6 px padding on `canvas`): one card in `chrome`
    `#101113`, 1 px `border` `#1f1f1f`, radius 12. Four slots, top to bottom:
    - *Head* (46 px, drags the window): the sidebar-fold button on the left, previous/next
      workspace chevrons on the right.
    - *Nav* (125 px): four 30 px rows with a 15 px icon and 13 px label: **Home** (Lucide
      sparkle), **New session** (plus), **Agents** (layers; "Agents · 2 working" while agents work,
      plus a dot and count in `accent` `#e4e6f0` for agents that are blocked or done), **Search**
      (magnifier). The selected row is `selected` `#202020`.
    - *Lists* (fills the rest, at least 120 px, scrolls): a `WORKSPACES` header (10.5 px caps,
      `dim`) with a + button, one 30 px row per space: the 24 px alien, the name, the machine
      name (if remote, with a red dot if it isn't answering), the branch if it isn't
      main/master (branch icon + Geist Mono 10 px), a 5 px status dot, and the time since
      its last change ("4m", "2h", "3d", "1w"). 28 px below, a `SESSIONS` header with a
      filter button and a + button, then one 28 px row per tab of every space, newest change
      first: status glyph, session name, age, and for tabs 1–9 of the shown space a 15 px
      outlined `Ctrl+N` number badge (outline `#3a3a40`). Settled tabs collect under a folding
      `SETTLED · N` header at the bottom.
    - *Footer* (84 px): two usage bars, **Session** and **Weekly** (label 11.5 px `muted`,
      "37% · 2h 14m" in Geist Mono `dim`, a 4 px bar on `input` `#2e2e2e`). A clock button sits
      beside Session, a gear beside Weekly. With the focus timer open the footer grows to 212 px
      and shows the timer above the bars.
  - **Main area**, a stack of two:
    - *Work*: the shown tab's panes as cards (10/6 px padding, 8 px gap, radius 12, 1 px
      `border` that stays the same when focused, framed even when alone, no pane header).
      Terminals have 16/20 px padding.
    - *Home*: the night sky (below).
  - **Side panel** (368 px, 280–900 px, hidden at start, 10/6 px padding), one at a time:
    - *Files* (`midnight-files`): a card in `background` `#101113`, 1 px `border`, radius 10.
      List view: a 42 px header with a search icon and a "Find a file…" field (12.8 px); then
      a `PINNED & MARKED` section (11 px `dim` caps) of 28 px file rows (file or file-text
      icon, name, its folder in 11 px `dim`, a pin button that shows on hover or when pinned);
      a marked file has an 8 px dot in the mark's colour instead of the icon, and under
      it one 24 px row per mark, the whole-file one first (6 px dot, note in 12 px `muted`, `:line` if any,
      an × to dismiss). Once all its marks are seen, a marked file shows its normal icon and, flush
      right, an 18 px bookmark in the mark's colour (a triangular tip pointing left, 11 px label and a small × in `background`, all notes
      as tooltip). Pinned folders show their files indented. Empty: "Nothing
      pinned yet." At the bottom a folded `ALL FILES` header (chevron, the root folder's
      name) opens an alphabetical tree with git status letters. Mark colours: tweak `ansi5`,
      read `ansi4`, warn `blocked`.
      File view: a 38 px header (← back, file name in medium weight, a 7 px `blocked` dot
      while unsaved, Edit/Preview for Markdown, Revert and Save while unsaved, pin), the folder
      path in 11 px `dim`, then the editor (terminal font, soft wrap, line numbers, theme
      ANSI syntax colours) or the rendered Markdown.
    - *Changes*: Herdr's `changes` view (changed files, diff, commit message and Commit) with a
      Push button beside Commit.
- **Status line** (26 px, `canvas`, Geist Mono 10.5 px `dim`): on the left the machine (monitor
  or server icon, "This computer") and the branch; on the right a 5 px dot with
  "N agents · N need attention", then a bordered Files | Changes toggle. Files gets an
  `accent` dot when an agent marked something new under the current folder.

**Home screen.** Background `#04070d`. A 2400×1400 halftone plume (12 px dot grid, brighter
toward the bottom right) scaled to cover, in eight stacked PNG layers. 92 stars (a fixed seed,
so the same sky every time), kept out of the middle so the text stays clear and thinner where
the plume is bright. About a quarter are four-point sparkles (6–17 px), the rest round dots
(1.6–3.6 px), each with a soft halo at 18% strength. In the centre:

- The greeting in **Silkscreen** 26 px `#f2f2f2`, picked at random each time Home shows
  (never the same twice in a row): "What should we work on?", "Moonlit chat?", "Late night
  session?", "Midnight session?", "Welcome to the nightshift", "The clock is ticking",
  "Build something great", "Reach for the stars". The 24×24 alien stands to its right at 4×.
- The prompt box (up to 680 px wide, `background` `#101113`, 1 px `border`, radius 10, large
  shadow). The text field is Geist Mono 13 px ("Describe a task or ask a question") and grows
  from 2 to 6 rows. Under it are a bordered + button, the agent pill (its icon and name,
  Geist Mono 11.5 px), the folder chip, and a round 30 px send button with an up arrow
  (`solid` `#e4e6f0` when it can start, `raised` when it can't).
- Below the box, two small chips: the machine ("Local" or a machine name) and the shown
  workspace's name.

**Theme** `midnight`: terminal background `#101113`, text `#F7EEDD`, selection `#262833`,
cursor `#e4e6f0`, and a soft muted ANSI palette whose bright row repeats the normal row.
Status colours: working `#d8b64a`, blocked `#e2695a`, done `#8fd18f`, idle `#8a8380`.
The sidebar's own lavender is `#9b8dc8`.

## How it behaves

**Agent status**

| Status | Session row glyph | Workspace row | Rail | Status line dot |
|---|---|---|---|---|
| working | braille spinner (10 frames, 80 ms) in `#9b8dc8`, gently pulsing | alien plays its animation; pulsing `working` dot | alien plays | `working`, pulsing |
| blocked | `✦` in `blocked` | `blocked` dot | 5 px `blocked` dot on the alien | `accent`, "N need attention" |
| done | `✦` in `done` | `done` dot | nothing | `accent`, "N need attention" |
| idle | `✦` in `#9b8dc8` | `idle` dot | nothing | `input` grey |

The workspace alien starts when any agent in the space is `working`, loops its middle frames
while work goes on, and after 1.5 s without work plays to the end and rests on frame 1.

**Sessions.** A session's name is its `tab.rename` name; else the agent's terminal title
(Claude Code sets a summary), unless that title is only the program's name or a path; else
the first six words of the message it was started with; else its number. Click a session to
show it (and switch to Work). Double-click renames it. Right-click opens the tab menu. On hover,
the age turns into two buttons: settle/restore and close. The filter button limits the list
to the shown workspace (remembered). Blocked and done sessions never hide under Settled.

**Workspaces.** Click to show the space and switch to Work. Drag a row onto another row of the
same machine to reorder (an `accent` line shows where it lands). Right-click opens the space
menu (rename, worktrees, close). The + makes a new space. The head's chevrons go to the
previous/next space.

**Sidebar rail.** The fold button (or `ctrl-shift-b`) shrinks the sidebar to a 56 px rail (88 px
on macOS) and back to its last width. Under 208 px the sidebar always draws as the rail: the
expand button, icon-only nav (the Agents icon turns `accent` when something needs you, `working`
when agents work), one alien per workspace, and the gear at the bottom. Sessions and usage bars
are hidden there. `ctrl-shift-b` on a hidden sidebar shows it.

**Usage bars.** Session (5 hours) and Weekly limits of the person's Claude plan. The bar is
`#9b8dc8`, `working` at 75%, `blocked` at 90%. The tooltip gives the percentage and when it
resets. A window whose reset time has passed shows 0% until the next fetch. It fetches at start,
then every 5 minutes (every minute after an error). On an error the bars dim to 60% and the
tooltip says why ("not signed in to Claude Code", "login expired", an HTTP code).

**Focus timer.** The clock opens a panel: an 84 px ring (2 px `input` track, 4 px `done` `#8fd18f`
fill that empties clockwise from 12 o'clock) with "25:00" in Geist Mono 17 px and "Focus" under
it; then `focus 25` / `break 5` chips, play/pause and reset. Click the ring to start or pause.
When time is up the "done" sound plays, the other mode is lined up but not started, and a dot
appears on the clock if the panel is closed. While it runs the clock icon is `#9b8dc8` and its
tooltip shows the time left. The timer survives restarts.

**Home.** Shown when the app starts and whenever the last space closes. Every time it comes
on screen it picks a new greeting and sends a burst of 170 dots (`#8f96ca`) out from the
centre that fade as they spread. Every 5–12 s a shooting star crosses the upper sky down-left.
The alien rests, then every 5–16 s plays one of eleven animations (blink, wave, crouch, large
wave, a second blink, electro, box, spiral, sleep, walking, Saturn), picked by weight and never
the same twice in a row. All of this stops while Home isn't shown or the window is hidden.

The prompt: Enter (or the send button) starts the session. If the chosen machine is the shown
workspace's, it opens a new tab there; otherwise a new space on that machine. The agent runs
with the text as its first message (a shell ignores it). The view then switches to Work and
the field empties. The agent pill opens a popup ("START A SESSION WITH") listing the agents
installed on that machine plus Shell. The folder chip opens the system folder picker (local
only; it shows the focused terminal's folder until one is picked). The + opens the New session
menu. The machine chip opens "START SESSIONS ON": Follow this workspace, This computer, each
added machine (greyed while loading or unavailable), and Add machine…. The choice is
remembered. When a tab is selected some other way while Home is shown, the view switches to
Work.

**Files panel.** It shows the focused pane's git repo (its top folder), else the focused
terminal's folder. The top section holds pinned files, marked files and pinned folders in a fixed order:
drag a row to move it (an accent line shows where it lands; releasing outside the list cancels), marked files
come before pinned-only ones, each group keeps its own order, and new items go at its end. Pinned folders are folded trees, subfolders then files, alphabetical like the file tree.
Pin with the pin button or by right-clicking a row; right-click a folder in the tree to pin
the folder. Typing in the header fuzzy-filters every file (`git ls-files -co
--exclude-standard`, else a folder walk, up to 20,000 files); ↑/↓ pick, Enter opens, Esc
clears. Clicking a file opens it; Markdown opens rendered with an Edit button, everything else
in the editor. Ctrl+S saves (refusing to overwrite a file that changed on disk since it was
read); Revert drops the edits. When the file changes on disk it reloads if there are no
edits, else a banner says "Changed on disk since you opened it." with Reload and Overwrite.
CRLF files stay CRLF. Files on another machine open read-only. Clicking a line mark opens the
file, scrolls a dozen lines past the line, selects it and shows the note above the editor.
A clicked mark (or its ×) goes away; a whole-file mark opens the file from the top, and opening the file by its row counts too. When all
of a file's marks are seen, the file stays, with a bookmark: the mark's tag, else the start of its note.
The × on the file's row or bookmark removes its marks (a pinned file stays, as pinned); right-click only pins and unpins. Ctrl+click a file path in a terminal to open it here, at its line.
Ctrl+click a row in the panel to open it in the system's default app (a folder in the file
manager; on Windows, files that would run, like `.exe`, `.bat` or `.js`, are shown in their folder
instead); Ctrl+Shift+click copies its absolute path (backslashes on Windows).
Opening the Files panel clears the status line's dot for that folder.

**Marks.** Agents mark files with `mods/midnight-files/mark.py` (`add <file> [--line N] --note
… --tag … --color tweak|read|warn`, `clear`, `remove`, `list`), stdlib Python. A whole-file mark is a
report to read; a line mark is a value to tweak by hand, anchored by the line's text so it
survives edits. `mods/midnight-files/skill/SKILL.md` is a Claude Code skill (`herdr-marks`)
telling agents when to mark: always for reports and plans written for the person, for tweakable
values when asked or when the agent expects the person to tune them
(one mark per block of related constants).

**Other clicks.** Home in the nav goes back to Home. New session opens the New session menu
(250×512 popup). Agents opens an Agents dialog (420×560). Search opens the picker: go to any
tab, space or agent, with each space shown as the resting alien. The gear opens Settings, with
an `accent` dot when an update is ready. The status line's agents count opens the same Agents
dialog; Files and Changes open, switch or close the side panel. Right-clicking a terminal opens
the terminal menu.

**Keys** (`layout:midnight`): `ctrl-shift-h` Home, `ctrl-shift-j` Work, `ctrl-shift-b` sidebar
rail, `ctrl-shift-k` picker, `ctrl-shift-m` Files panel (and the keyboard in its filter),
`ctrl-shift-i` Changes panel. `mod:midnight-files`: `ctrl-s` save. In the palette: "Files: find
a file" and "Files: open the newest pinned or marked file".
Menus show shortcuts as "Ctrl Shift T" (the word "Shift", not ⇧) on Windows and Linux.

## Built from

**Layout** `layouts/midnight.json`, root `column` (`"titlebar": "none"`, `"resizable": false`,
`"terminal_opacity": 0`, `"terminal_padding": [16, 20]`, theme `midnight`,
`"terminal_menu": "midnight-menu"`, preview `layouts/midnight.svg`):

```
root (column, canvas)
├─ titlebar   block 26px  midnight-titlebar  window_drag
├─ work-body  row, padding [0,6], gap 0
│  ├─ sidebar  column 268px (56..460), padding [10,6], canvas
│  │  └─ sidebar-card  column, chrome, border 1, radius 12
│  │     ├─ sidebar-head    block 46px   midnight-sidebar {part:"head"}  window_drag
│  │     ├─ sidebar-nav     block 125px  midnight-sidebar {part:"nav"}
│  │     ├─ sidebar-lists   block weight 1, min 120  midnight-sidebar {part:"list"}
│  │     └─ sidebar-footer  block 84px   midnight-sidebar {part:"foot"}
│  ├─ main-stack  stack (active "home")
│  │  ├─ work  block {tab:"active", pane:{background, border 1, focus = border, radius 12, gap 8, lone:true}}, padding [10,6]
│  │  └─ home  block midnight-home, background #06070b
│  └─ panel  column 368px (280..900), hidden, padding [10,6]
│     └─ panel-body  stack: files (mod midnight-files), changes (mod midnight-changes)
└─ status     block 26px  midnight-status
```

**Mods**

- `midnight-sidebar`: four copies by `props.part`. `list` runs one 50 ms timer that steps each
  space's alien and repaints only when a frame changes. `foot` fetches usage and runs a 250 ms
  timer that resizes `sidebar-footer` (84 / 212 px), finishes the timer and repaints once a
  second while it runs. The ring is `paint_path` arcs (`PathBuilder.stroke` + `arc_to`) with
  round-div caps. `head` listens for `toggle` from `nextCommand()`. The alien frames come from
  `working-anim.js`, generated by `branding/build_working_anim.py`.
- `midnight-home`: the sky (`halftone-*.png`, `star-glow.png`, `sparkle.svg`, `meteor.png`,
  all fades and moves are native `.loop` / `.transition`), the creature (`home-anim.js`,
  generated by `branding/build_home_anim.py` from the tagged Aseprite export
  `branding/all_animations.png/.json`), the prompt (`TextareaState` with `set_auto_grow(2, 6)`).
  Its fonts load from `mods/midnight-home/fonts/` (Silkscreen, OFL). `halftone_layers.py`
  (Pillow) regenerates the plume layers.
- `midnight-status`: the status line. Also the keeper of the main stack: it selects Home once
  per app start and when no space is left, switches to Work when a tab changes under Home, and
  sends `midnight-home.focus` when Home appears. It takes the `toggle-files`,
  `toggle-changes` and `toggle-sidebar` key commands (it is always shown; Herdr delivers mod
  commands only to shown copies) and forwards the rail toggle as `midnight-sidebar.toggle`.
- `midnight-files`: the Files panel (`focusable`). It keeps the open file in one
  `EditorState` (`set_value` on reload; a new state blanks the view for about a second),
  watches the file's folder with `watchFolder` plus a 3 s check, and refreshes change times
  and the tree every 10 s while the window is focused. Commands from `nextCommand()`: `focus`,
  `save`, `open-top` (also palette entries in `mod.json`). `link.js` is its terminal link handler
  for text and code files: it sets shared `midnight-files.open` and shows the panel.
  Pins and open times are in `<app home>/midnight-files/state.json` (per repo root), marks in
  `marks.json` (keys: absolute paths, `/`, upper-case drive letter); `mark.py` writes it with a
  lock file and an atomic replace. Icons are Lucide copies.
  `midnight-status` reads `marks.json` with `watchFolder` for the new-marks dot (seen times
  per folder in `localStorage` `midnight.filesSeen`) and sets shared `midnight-files.focus`
  on `ctrl-shift-m`.
- `midnight-titlebar`: the top bar and window buttons (Herdr's `mods/tabs/win-*.svg`).
- `midnight-agents`, `midnight-machines`: the Home prompt's two popups; they write shared
  `midnight.agent` and `midnight.machine`.
- `midnight-picker`: a copy of Herdr's `picker` whose space avatar is the resting alien.
- `midnight-agentlist`: a copy of Herdr's `agents`, opened as a dialog. Changed so it uses the
  full rows as an overlay even when the sidebar is a rail, and its sort menu reopens itself.
- `midnight-newmenu`, `midnight-menu`: copies of Herdr's `new-menu` and `menu`, changed only to
  write "Shift" instead of ⇧.
- `midnight-changes`: a copy of Herdr's `changes` (the right panel's Changes view) with a Push
  button beside Commit: `Push ↑N` when the branch is ahead of its upstream, `Publish`
  (`git push -u origin <branch>`) when it has none, greyed when there's nothing to push.

**Shared state:** `midnight.usage` (percentages and reset times only), `midnight.pomo`,
`midnight.agent`, `midnight.machine`, `midnight.tabHints` (start text per tab),
`midnight.pendingHint`, `midnight.rail.width`, `midnight-files.open`, `midnight-files.focus`. The sidebar keeps its folds and filter in
`localStorage`.

**Herdr functions and commands:** `spaces`, `agents`, `panes`, `machines`, `layout`, `focused`,
`knownAgents`, `pickFolder`, `readTextFile`, `fetch`, `playSound`, `openOverlay`,
`shared`/`setShared`, `nextCommand`; `layout.select`, `layout.resize`, `layout.show`,
`layout.hide`, `space.new`, `space.select`, `space.move`, `space.prev`/`next`, `tab.new`,
`tab.select`, `tab.rename`, `tab.settle`/`unsettle`, `tab.close`, `mod.open`, `app.settings`,
`window.minimize`/`maximize`/`close`.

**Network and files:** the footer reads `~/.claude/.credentials.json` (the `claudeAiOauth`
token) on every fetch and calls `GET https://api.anthropic.com/api/oauth/usage` with
`anthropic-beta: oauth-2025-04-20`. The token is never stored. Nothing else leaves the machine.
The Files panel runs `git` (`rev-parse`, `ls-files`, `status`) and, without git, PowerShell
(Windows) or `sh`/`find` to list folders, on the space's machine. It reads and writes the
files you open and save, and its own state under `<app home>/midnight-files/`.

**Outside `layouts/` and `mods/`:** `themes/midnight.json`; `pixel-icons/claude-square.svg` (a
plain `#dc6938` square, 10 px in a 14 px box) set in `programs.json` as Claude's icon
(`"tint": false`); `keys.json`'s `layout:midnight` section.

**Art:** every pixel drawing is the author's own (Aseprite). UI icons in the mods' folders
are Lucide copies (`lucide-*.svg` and the Files panel's icons, ISC, with `LICENSE-Lucide.txt`).
Icons not in the mods' folders are Herdr's shipped ones (`mods/workspace-chrome/*.svg`,
`mods/files/file.svg`, `mods/pane/close.svg`, `mods/tabs/win-*.svg`).

## Watch out

- **Theme file:** `background`, `foreground`, `selection` go at the top level and never again in
  `colors` (there they override silently). Values must be `#rrggbb`; a colour name breaks the layout.
- **`terminal_opacity: 0`** keeps the rounded pane corners clean; at 1 the terminal's square
  fill shows past the radius.
- **Root `"resizable": false`**, or the top and bottom bar edges grab the pointer as splitters.
  The sidebar and panel dividers still resize because they belong to `work-body`.
- **Padding is all sides or `[vertical, horizontal]`**, so the 12 px gaps come from the 6 px
  `work-body` padding plus 6 px on each column.
- **No background in the sidebar mod:** the card paints `chrome`; a square fill in the mod
  would cover its rounded corners.
- **Animate natively.** Spinners use `.frames()`, pulses `.loop("opacity")`, the sky
  `.loop` and `.transition`. The only frame timers are the sidebar alien (50 ms, repaints only
  on a frame change) and the Home creature (one timer per frame, only while Home shows).
- **The ring:** arcs of at most 90° (an exact 180° arc flips its bulge as it rounds), radius in
  px not percent, and round divs over both ends, because paths aren't anti-aliased.
- **Herdr caches images by path:** save a changed image under a new name.
- **Don't hand-edit `working-anim.js` or `home-anim.js`;** change the Aseprite export and rerun
  the build script. Draw the workspace alien on a 12×12 grid and the Home creature on 24×24,
  every animation starting and ending on frame 1.
- **Keys:** the `terminal` section of `keys.json` beats `layout:midnight`, so a layout key must not
  be one the terminal section binds. Files sits on `ctrl-shift-m` (marks), not `ctrl-shift-f`,
  because Herdr's default `terminal` section keeps that for terminal search. Changes sits on
  `ctrl-shift-i` (inspect): Herdr has no default key for either panel, and a shifted punctuation
  key (`ctrl-shift-,`) arrives as a different character on other keyboard layouts.
- **The usage endpoint is undocumented** and may change. Without Claude Code signed in, the
  bars stay empty and their tooltip says why.
- **The rail hides the session list and usage bars.** The focus timer can't open there.
- **The copied mods** (`picker`, `agents`, `menu`, `new-menu`, `changes`) won't follow Herdr's updates to
  the originals. Re-copy them and reapply the small changes listed above.
- **Files panel:** never call `cx.notify()` while rendering (defer with `cx.timer.after(0, …)`).
  The editor can't highlight a line, so a mark jump selects it. Write `mod.json` before
  `main.js` in a new mod folder, or Herdr docks the folder into the layout first.
- **The new-marks dot is local only:** marks are local paths, so remote spaces get no dot.
- **UI font:** the layout doesn't set `ui_font`, so panels use the person's setting (Geist by
  default). The screenshots use Cascadia Code.

## Done when

- `herdr-app check` passes for each of the eleven `midnight-*` mods, and `layout.error` is absent
  after `layout.switch {"name": "midnight"}`.
- The app opens on Home: Silkscreen greeting, alien, twinkling stars, a dot burst; a shooting
  star within ~12 s; the alien plays an animation within ~16 s.
- Typing a task and pressing Enter starts the chosen agent with that task in a new tab and
  switches to Work. The session row shows the first words, then the agent's own title.
- While that agent works, its workspace alien animates and the session shows the spinner. When
  it finishes unseen, the session star turns `#8fd18f` and the status line says "1 need attention".
- The fold button and `ctrl-shift-b` switch between the 268 px sidebar and the 56 px rail, and back.
- Files and Changes in the status line (and `ctrl-shift-m` / `ctrl-shift-i` with the keys
  above) open, switch and close the side panel.
- `python mods/midnight-files/mark.py add README.md --note "Read me" --color read` in a repo
  puts an `accent` dot after Files in the status line; `ctrl-shift-m` shows README.md above the
  pinned files in Pinned & marked with its note, and the dot goes away.
- Opening a file, typing and pressing Ctrl+S saves it; changing it on disk meanwhile shows the
  Reload/Overwrite banner instead. Ctrl+click `path/to/file.py:12` in a terminal opens it at line 12.
- With Claude Code signed in, both usage bars show a percentage and reset time within a minute.
- The clock opens the timer, the footer grows to 212 px, and clicking the ring counts down.
- On Windows and Linux the top-right buttons minimize, maximize/restore and close the window.
