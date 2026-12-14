// Open a local file in the OS default app (images: the system image viewer).
import { exec, window, notify } from "herdr";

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
      const r = await exec("powershell", ["-NoProfile", "-Command", "& { param($p) try { Invoke-Item -LiteralPath $p -ErrorAction Stop } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 } }", p], { timeout: 15000 });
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
