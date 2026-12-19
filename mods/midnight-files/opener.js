// Open a local file in the OS default app (images: the system image viewer), or in a
// chosen program (openWith). On Windows, files that would run when opened are shown in
// their folder instead.
import { exec, hc, window, notify } from "herdr";

export const IMAGE = /\.(png|jpe?g|gif|webp|bmp|tiff?|ico|avif|heic|heif)$/i;

// Windows ignores dots and spaces at the end of a name, so "x.exe." counts too.
const RUNS = /\.(exe|com|scr|pif|cpl|msc|dll|ocx|sys|bat|cmd|ps1|psm1|psd1|ps1xml|vbs|vbe|js|jse|mjs|cjs|ws|wsf|wsc|wsh|sct|hta|chm|msi|msp|mst|msix|msixbundle|appx|appxbundle|appinstaller|application|appref-ms|settingcontent-ms|search-ms|library-ms|jar|jnlp|lnk|url|website|scf|reg|inf|py|pyw|pyz|pyzw|pyc|rb|pl|lua|ahk|au3|sh|iso|img|vhd|vhdx|diagcab|xll|rdp)[. ]*$/i;

// Explorer splits a plain path at its commas, so it gets an encoded file address. Only
// ASCII is encoded: Explorer misreads encoded umlauts.
const fileUrl = (path) => {
  const p = path.replace(/\\/g, "/").replace(/[ -~]/g, (c) => /[\w.\/:~-]/.test(c) ? c : "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return p.startsWith("//") ? "file:" + p : "file:///" + p;
};

const fail = (path, e, where = "") =>
  notify({ title: "Could not open " + path.split(/[\\/]/).pop() + where, body: String(e.message ?? e), level: "error" });

export async function openExternal(path) {
  const platform = window()?.platform;
  try {
    if (platform === "windows") {
      let p = path;
      // With WSL, a guest file comes as a Linux path: ask WSL for its Windows path.
      if (p.startsWith("/") && !p.startsWith("//")) {
        const r = await exec("wsl.exe", ["wslpath", "-w", p], { timeout: 10000 });
        if (r.code !== 0) throw new Error(r.stderr || "wslpath failed");
        p = r.stdout.trim();
      }
      // Explorer's exit code is 1 even when it worked.
      await exec("explorer.exe", [(RUNS.test(p) ? "/select," : "") + fileUrl(p)], { timeout: 15000 });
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
    fail(path, e);
  }
}

// Start argv + [path] without waiting for it to exit (a viewer or editor stays open).
export async function openWith(argv, path) {
  const [cmd, ...args] = argv;
  try {
    if (window()?.platform === "windows") {
      // herdr-core starts it in a terminal of its own (not shown in Herdr) and returns at once.
      const r = await hc(["run", "--json", "--bg", "--rm", "--no-parent", "--outlive-parent", "--", cmd, ...args, path]);
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || "hc run failed");
    } else {
      const r = await exec("sh", ["-c", 'command -v "$1" >/dev/null || exit 127; "$@" >/dev/null 2>&1 &', "open", cmd, ...args, path], { timeout: 15000 });
      if (r.code === 127) throw new Error(cmd + " is not installed");
      if (r.code !== 0) throw new Error(r.stderr.trim() || cmd + " failed");
    }
  } catch (e) {
    fail(path, e, " in " + cmd);
  }
}
