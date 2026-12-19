
### Herdr Midnight Layout


A dark and sleek layout from outer space, built for the long nights you spend working on your projects.

<img src="assets/home.png" width="1080">


### Installation
Tell your agent:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/lucarenn/herdr-midnight
```

### Features

<table>
  <tr>
    <td><img src="assets/clawdian.gif" width="256"></td>
    <td>Meet the <b>clawdian</b>, an alien who came from its faraway planet just to help you with your projects. You can find it in various parts of the layout and it cheers you on with handcrafted pixel animations made by me.</td>
  </tr>
  <tr>
    <td><img src="assets/file_panel.png" width="256"></td>
    <td>
      <b>Files panel:</b> agents can now mark files, so you can quickly review something or tweak a variable without searching for the file and opening it elsewhere. Clicking a marker jumps straight to its line in the editor. The panel can pin and edit files, has a fuzzy file finder and proper Markdown support. For the markers to work, install the skill (<code>mods/midnight-files/skill/</code>), so your agent knows when and how to add them.
    </td>
  </tr>
  <tr>
    <td><img src="assets/timer.png" width="256"></td>
    <td>
      <b>Focus timer:</b> the clock button next to the settings button opens a pomodoro timer: 25 minutes of focus, 5 minutes of break. Click the ring to start or pause it. A chime plays when time is up.
      <br><br>
      <b>Claude usage bars:</b> the bottom of the sidebar shows you how much of your session and weekly limits you've used.
    </td>
  </tr>
</table>

On the **home screen**, you are greeted by the clawdian and a random message each time you open it. It shows a dynamic night sky, with twinkling stars, and the input prompt lets you jump into work right away.

> The usage bars refresh every 5 minutes and need you to be signed in to Claude Code. They read your login from `~/.claude/.credentials.json` on every refresh and send it only to `api.anthropic.com`, the same place Claude Code sends it. The token is never saved anywhere else. The endpoint isn't officially documented, so it may break at some point.

### Hotkeys

| Keys | Action |
|---|---|
| `Ctrl+Shift+H` | Home screen |
| `Ctrl+Shift+J` | Back to your sessions |
| `Ctrl+Shift+K` | Search tabs, workspaces and agents |
| `Ctrl+Shift+B` | Fold the sidebar to icons and back |
| `Ctrl+Shift+M` | Files panel |
| `Ctrl+Shift+I` | Changes panel |
| `Ctrl+1` … `Ctrl+9` | Jump to a session of the current workspace (the numbers in the sidebar) |
| `Ctrl+Click` a file path in a terminal | Open it in the Files panel, at its line |
| `Ctrl+Click` a file or folder in the Files panel | Open it in your system's default app (folders in the file manager). On Windows, files that would run, like `.exe` or `.bat`, are shown in their folder instead |
| `Ctrl+Shift+Click` a file or folder in the Files panel | Copy its absolute path |

---

### Credits

- **[Factory](https://github.com/realtonypark/herdr-factory)** by Tony Park: the layout was originally inspired by Factory, but evolved into my own. Parts of the sidebar, home screen, status line and the agent/machine popups come from it. Much love to the original Factory creator.
- **[Herdr](https://herdr.dev):** the picker, the Agents dialog and the menus are modified copies of Herdr's own mods.
- **[Lucide](https://lucide.dev):** UI icons.
- **[Silkscreen](https://github.com/googlefonts/silkscreen)** by Jason Kottke: the pixel font of the home screen greeting.
- **The clawdian** is my own pixel art, but it's basically fan art of Clawd, the Claude Code mascot. The theme is not related to Anthropic in any way, I'll remove the art if asked.

### License

- Code: [MIT](LICENSE)
- Pixel art (the clawdian, its animations, the images in `assets/`): [CC BY-NC-ND 4.0](LICENSE-ART.md). Use it with the theme, but don't sell it, edit it or reuse it elsewhere.
- The Herdr copies (`midnight-picker`, `midnight-agentlist`, `midnight-menu`, `midnight-newmenu`, `midnight-changes`): Apache 2.0, see `LICENSE-Herdr.txt` in each folder.
- Lucide icons: ISC. Silkscreen: SIL Open Font License 1.1. Their license files sit next to them.
