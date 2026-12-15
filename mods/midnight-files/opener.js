// Open a local file in the OS default app (images: the system image viewer), or in a
// chosen program (openWith).
import { exec, window, notify } from "herdr";

// powershell -Command joins extra arguments into the script, so a path with spaces would
// split: values go into the script as single-quoted literals instead, with no " anywhere.
const lit = (s) => "'" + s.replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&") + "'";
const powershell = (command) => exec("powershell", ["-NoProfile", "-Command",
  `try { ${command} } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }`], { timeout: 15000 });

export const IMAGE = /\.(png|jpe?g|gif|webp|bmp|tiff?|ico|avif|heic|heif)$/i;

export async function openExternal(path) {
  const platform = window()?.platform;
  try {
    if (platform === "windows") {
      let p = path;
      // With WSL, a guest file comes as a Linux path: ask WSL for its Windows path.
      if (p.startsWith("/")) {
        const r = await exec("wsl.exe", ["wslpath", "-w", p], { timeout: 10000 });
        if (r.code !== 0) throw new Error(r.stderr || "wslpath failed");
        p = r.stdout.trim();
      }
      const r = await powershell(`Invoke-Item -LiteralPath ${lit(p)} -ErrorAction Stop`);
      if (r.code !== 0) throw new Error(r.stderr.trim() || "Invoke-Item failed");
    } else if (platform === "macos") {
      const r = await exec("open", [path], { timeout: 15000 });
      if (r.code !== 0) throw new Error(r.stderr.trim() || "open failed");
    } else {
      // Detached: some xdg-open handlers wait for the viewer to close.
      const r = await exec("sh", ["-c", 'command -v xdg-open >/dev/null || exit 127; xdg-open "$1" >/dev/null 2>&1 &', "open", path], { timeout: 15000 });
      if (r.code === 127) throw new Error("xdg-open is not installed");
      if (r.code !== 0) throw new Error(r.stderr.trim() || "xdg-open failed");
    }
  } catch (e) {
    notify({ title: "Could not open " + path.split(/[\\/]/).pop(), body: String(e.message ?? e), level: "error" });
  }
}

// Start argv + [path] without waiting for it to exit (a viewer or editor stays open).
export async function openWith(argv, path) {
  const [cmd, ...args] = argv;
  try {
    if (window()?.platform === "windows") {
      // Start-Process joins its arguments with spaces: quote each one ([char]34 is ").
      const list = [...args, path].map((a) => `([char]34 + ${lit(a)} + [char]34)`).join(", ");
      const r = await powershell(`Start-Process -FilePath ${lit(cmd)} -ArgumentList @(${list}) -ErrorAction Stop`);
      if (r.code !== 0) throw new Error(r.stderr.trim() || "Start-Process failed");
    } else {
      const r = await exec("sh", ["-c", 'command -v "$1" >/dev/null || exit 127; "$@" >/dev/null 2>&1 &', "open", cmd, ...args, path], { timeout: 15000 });
      if (r.code === 127) throw new Error(cmd + " is not installed");
      if (r.code !== 0) throw new Error(r.stderr.trim() || cmd + " failed");
    }
  } catch (e) {
    notify({ title: "Could not open " + path.split(/[\\/]/).pop() + " in " + cmd, body: String(e.message ?? e), level: "error" });
  }
}
