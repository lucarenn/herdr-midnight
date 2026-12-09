"""Turn a small pixel-art PNG into a crisp SVG (one rect per horizontal run of a colour),
so Herdr can draw it at any size without blurring.

    python branding/build_pixel_icon.py branding/claude_icon.png pixel-icons/claude.svg

Paths are relative to ~/.config/herdr-app. Fully transparent pixels are left out;
partly transparent ones keep their alpha.
"""
import sys
from pathlib import Path

from PIL import Image

HOME = Path(__file__).resolve().parent.parent


def main(src, dst):
    im = Image.open(HOME / src).convert("RGBA")
    w, h = im.size
    rects = []
    for y in range(h):
        x = 0
        while x < w:
            p = im.getpixel((x, y))
            n = 1
            while x + n < w and im.getpixel((x + n, y)) == p:
                n += 1
            if p[3]:
                fill = "#%02x%02x%02x" % p[:3]
                alpha = "" if p[3] == 255 else f' fill-opacity="{p[3] / 255:.3f}"'
                rects.append(f'<rect x="{x}" y="{y}" width="{n}" height="1" fill="{fill}"{alpha}/>')
            x += n
    out = HOME / dst
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'shape-rendering="crispEdges">\n' + "\n".join(rects) + "\n</svg>\n",
        encoding="utf-8", newline="\n",
    )
    print(f"{src}: {w}x{h}, {len(rects)} rects -> {out}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
