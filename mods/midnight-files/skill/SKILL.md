---
name: herdr-marks
description: Mark files and lines for the person in Herdr's Files panel (midnight-files). Use when you write a report, plan or other doc the person should read or make important changes to one, when you add or change values the person will likely tune by hand (colors, sizes, timings, thresholds), when they ask you to mark such values ("mark the knobs"), and whenever the person says they will review or check something you wrote or changed. Also use to clear marks on files you rewrite.
---

# Marks for the Files panel

The person runs Herdr with the `midnight-files` side panel (Ctrl+Shift+M). Its top
section lists pinned files and the files you mark, each with your note; line marks
jump straight to the line in an editor where the person changes values by hand.
A line mark goes away once the person clicks it. When all of a file's marks have been
seen, the file stays in the list with a colored bookmark showing your `--tag`, until
the person removes it. Keep marks few and useful.

The point is that the person finds the work you did fast, without asking you
where it is each time. Mark on your own whenever the rules below apply; don't
wait to be asked.

Script (stdlib Python; works from bash and PowerShell):

```sh
M="$HOME/.config/herdr-app/mods/midnight-files/mark.py"
python "$M" add <file> --note "<what to read or tweak>" --tag "<keyword>" [--line N] [--color tweak|read|warn]
python "$M" clear <file>     # all marks on a file
python "$M" remove <id>      # one mark (ids from `list`)
python "$M" list [folder]
```

Paths can be relative to your working directory. Marking the same line (or the
whole file) again replaces its note. If `$HERDR_APP_HOME` is set, the script uses it.

## When to mark

1. **Always:** a report, summary, plan or other document you wrote for the person
   to read, and one you made important changes to (new findings, a changed plan,
   a rewritten section; not a typo fix). One whole-file mark, `--color read`, note =
   what it is or what changed ("Benchmark results, 3 configs", "Plan: new step 3").
   Also mark anything the person says they will review or check (a line mark on
   the changed part, `--color read`, note "Review …"), even a small edit.
2. **When the person will likely tune it:** values in code that are a matter of
   taste or trial and error: colors, sizes, spacing, timings, thresholds, weights,
   prompts. Mark them when the person asks ("mark the knobs", "mark what I can
   tune"), when the project's CLAUDE.md / AGENTS.md says it's a tweak-heavy project,
   or when you added or changed such a value and expect the person to adjust it by
   feel. Don't mark ordinary code, values with one right answer, or values nobody
   is likely to touch.
3. `--color warn`: something the person must check or decide before it's right
   (a guessed constant, a placeholder value).

Don't mark every file you touched; the panel's tree and git already show that.

## Writing good marks

- `--line` is the line of the value itself (1-based), after your edit is saved.
  The panel follows the line if text above it changes later.
- Note: what the value does and a sensible range or the current choice, in a few
  words: "Glow radius px (4-16)", "Fade-in ms; lower = snappier".
- Tag: 1-3 words (under ~20 characters) saying what changed in the file: "Card sizing",
  "Benchmark results". Give every mark you add to one file the same tag.
- Group related values next to each other in the code when you can (a block of
  constants at the top of the file). One mark on the first line of such a block is
  enough, with a note for the whole group ("Player movement tuning"); mark single
  values only when they're scattered through the file.
- When you rewrite a file, `clear` it first, then mark what is still relevant.
- When done, tell the person in one line that you marked things in the Files panel.
