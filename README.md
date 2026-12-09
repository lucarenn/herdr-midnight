
### Herdr Midnight Layout
A dark and sleek layout from outer space, built for the long nights you spend working on your projects.
<img src="assets/home.png" width="1080">

### Installation
Tell your agent:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/lucarenn/herdr-midnight
```

**The home screen** is a dynamic night sky, with twinkling stars, a slowly breathing background and even shooting stars. You are greeted by the clawdian and a random message each time you open it. The input prompt lets you jump into work right away.


<table>
  <tr>
    <td><img src="assets/clawdian.gif" width="256"></td>
    <td>Meet the <b>clawdian</b>, an alien who came from its faraway planet just to help you with your projects. You can find it in various parts of the layout and it cheers you on with handcrafted pixel animations made by me.</td>
  </tr>
  <tr>
    <td><img src="assets/timer.png" width="256"></td>
    <td>
      <b>Claude usage bars:</b> the bottom of the sidebar shows you how much of your session and weekly limits you've used.
      <br><br>
      <b>Focus timer:</b> the clock button next to the settings button opens a pomodoro timer: 25 minutes of focus, 5 minutes of break. Click the ring to start or pause it. A chime plays when time is up.
    </td>
  </tr>
</table>

### Hotkeys

| Keys | Action |
|---|---|
| `Ctrl+Shift+H` | Home screen |
| `Ctrl+Shift+J` | Back to your sessions |
| `Ctrl+Shift+K` | Search tabs, workspaces and agents |
| `Ctrl+Shift+B` | Fold the sidebar to icons and back |
| `Ctrl+Shift+S` | Files panel |
| `Ctrl+Shift+D` | Changes panel |
| `Ctrl+1` … `Ctrl+9` | Jump to a session of the current workspace (the numbers in the sidebar) |

All of Herdr's own shortcuts keep working, including terminal search on `Ctrl+Shift+F`.

> The usage bars refresh every 5 minutes and need you to be signed in to Claude Code. They read your login from `~/.claude/.credentials.json` on every refresh and send it only to `api.anthropic.com`, the same place Claude Code sends it. The token is never saved anywhere else. The endpoint isn't officially documented, so it may break at some point.


> The layout was originally based on Factory, but evolved into my own. Much love to the original Factory creator.
> Although the design for the clawdian is basically fan art of the Clawd mascot, the theme is not related to Anthropic in any way.
