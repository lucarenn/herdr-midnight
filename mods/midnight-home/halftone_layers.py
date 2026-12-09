#!/usr/bin/env python3
"""Paint the midnight home background as layers, so it can breathe.

A halftone plume in moonlit white (a 12px dot grid whose size and colour
follow a soft light field), split into:

  halftone-base.png       every dot; the bright plume drawn a little dimmer
  halftone-glow.png       the bright plume at full strength (transparent)
  halftone-bloom.png      a blurred copy of the glow: soft haze around the bright patches
  halftone-noise-N.png    every dot a little brighter, weighted by smooth noise
                          (transparent); neighbouring layers are nearby slices
                          of one 3D noise, so crossfading them reads as drift
  (halftone-shimmer-N.png  optional twinkle layers; SHIMMER_LAYERS = 0, main.js draws stars)

The midnight-home mod stacks them and fades the bloom, glow and noise layers
with native loops. NOISE_LAYERS here must match NOISE_PERIODS in main.js. Regenerate after a change:

    python halftone_layers.py

Needs Pillow. Writes beside this script.
"""

import colorsys
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

WIDTH, HEIGHT = 2400, 1400
PITCH = 12
BACKGROUND = "#0a0a0a"

RAMP = [
    (0.00, "#0c0d14"),
    (0.40, "#1f2133"),
    (0.72, "#3e4260"),
    (0.90, "#5e6386"),
    (0.97, "#767b9e"),
    (1.00, "#8d92b4"),
]

# Tint: applied to RAMP and BACKGROUND, so one pair of numbers recolours the
# whole sky. The untouched ramp sits at a hue of about 233 (lavender-blue).
TINT_HUE = 228         # degrees: ~215 bluer, ~205 toward cyan, ~240 violet; None keeps each colour's own
TINT_SATURATION = 0.72  # multiplier: 1 untouched, higher more vivid, 0 grey
TINT_LIGHTNESS = 0.37   # multiplier for the whole ramp's brightness


def tint(rgb):
    h, l, s = colorsys.rgb_to_hls(*(c / 255 for c in rgb))
    if TINT_HUE is not None:
        h = (TINT_HUE % 360) / 360
    l = min(1.0, l * TINT_LIGHTNESS)
    s = min(1.0, s * TINT_SATURATION)
    return tuple(round(c * 255) for c in colorsys.hls_to_rgb(h, l, s))


def hex_of(rgb):
    return "#%02x%02x%02x" % rgb


BACKGROUND = hex_of(tint(bytes.fromhex(BACKGROUND[1:])))
STOPS = [(light, tint(tuple(bytes.fromhex(color[1:])))) for light, color in RAMP]
SMALL, LARGE = 0.10, 0.44

GLOW_FROM = 0.24      # dots brighter than this pulse with the glow layer
GLOW_DIM = 0.06       # how much dimmer they sit in the base
BLOOM_BLUR = 30       # px of soft haze around the brighter patches
BLOOM_ALPHA = 0.9     # how strong that haze is

# The night sky: an even field of small dots with faint, slightly brighter
# patches scattered over it (like the old top-left corner). A fixed seed keeps
# the same sky; change it for another.
SKY_SEED = 5         # 9, 26, 5
SKY_FLOOR = 0.1      # light everywhere: the small dots
SKY_PATCHES = 1     # faint patches, anywhere
# Where slightly brighter patches sit (fractions of the image), e.g.
# [(0.40, 0.10), (0.86, 0.14)]. Empty: only the faint patches.
SKY_BRIGHT = []
SKY_TOP_LEFT = False  # the old top-left glow
SHIMMER_FROM = 0.22   # dots brighter than this can twinkle
SHIMMER_LAYERS = 0  # the stars in main.js twinkle instead
SHIMMER_SHARE = 0.07  # of eligible dots, per layer
SHIMMER_LIFT = 0.10   # how much brighter a twinkling dot gets
SHIMMER_GROW = 1.10

# Drifting brightness: each noise layer lifts every dot by up to NOISE_LIFT,
# weighted by a slice of smooth 3D noise. main.js crossfades the slices on
# out-of-step loops, so brighter clouds wander slowly over the dots.
NOISE_LAYERS = 5
NOISE_SEED = 11
NOISE_SCALE = 370     # px across the largest noise features
NOISE_OCTAVES = 3     # finer detail on top of them
NOISE_STEP = 0.6      # how far apart the slices sit (smaller: more alike)
NOISE_FROM = 0.42     # noise below this leaves a dot alone
NOISE_FULL = 0.72     # noise above this gives the full lift
NOISE_LIFT = 0.52     # how much brighter a dot gets at full lift
NOISE_QUIET = 0.6     # how much calmer it is behind the composer (0..1)


def blob(x, y, cx, cy, sx, sy):
    return math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2))


def make_patches():
    rng = random.Random(SKY_SEED)
    patches = [(0.06, 0.02, 0.16, 0.10, 0.28)] if SKY_TOP_LEFT else []
    for cx, cy in SKY_BRIGHT:
        patches.append((
            cx + rng.uniform(-0.04, 0.04),
            cy + rng.uniform(-0.04, 0.04),
            rng.uniform(0.07, 0.15),
            rng.uniform(0.07, 0.13),
            rng.uniform(0.32, 0.40),
        ))
    for _ in range(SKY_PATCHES):
        patches.append((
            rng.uniform(-0.05, 1.05),
            rng.uniform(-0.05, 1.05),
            rng.uniform(0.10, 0.28),
            rng.uniform(0.08, 0.22),
            rng.uniform(0.07, 0.15),
        ))
    return patches


PATCHES = make_patches()


def light(x, y):
    value = sum(amp * blob(x, y, cx, cy, sx, sy) for cx, cy, sx, sy, amp in PATCHES)
    value *= 1 - 0.5 * blob(x, y, 0.50, 0.46, 0.24, 0.24)  # quiet behind the composer
    value = max(0.0, min(1.0, value))
    return value + SKY_FLOOR


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def colour_of(value):
    value = max(0.0, value)
    for (low, a), (high, b) in zip(STOPS, STOPS[1:]):
        if value <= high:
            return mix(a, b, 0 if high == low else (value - low) / (high - low))
    return STOPS[-1][1]


def grain(cx, cy):
    return ((cx * 7 + cy * 13) % 5) - 2


def radius_of(value, row, col):
    radius = max(0.9, (SMALL + (LARGE - SMALL) * value ** 1.2) * PITCH)
    return radius * (1 + grain(row, col) * 0.02)


def lattice(ix, iy, iz):
    """A fixed pseudo-random value in [0, 1] for each integer lattice point."""
    h = (ix * 374761393 + iy * 668265263 + iz * 1440670441 + NOISE_SEED * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 0xFFFF


def value_noise(x, y, z):
    """Smooth value noise in [0, 1]: lattice values blended with a smoothstep."""
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    ux, uy, uz = (f * f * (3 - 2 * f) for f in (fx, fy, fz))

    def lerp(a, b, t):
        return a + (b - a) * t

    def plane(k):
        top = lerp(lattice(ix, iy, k), lattice(ix + 1, iy, k), ux)
        bottom = lerp(lattice(ix, iy + 1, k), lattice(ix + 1, iy + 1, k), ux)
        return lerp(top, bottom, uy)

    return lerp(plane(iz), plane(iz + 1), uz)


def fbm(x, y, z):
    """Octaves of value noise, each half as strong and twice as fine."""
    total, amp, norm, freq = 0.0, 1.0, 0.0, 1.0
    for octave in range(NOISE_OCTAVES):
        # Offset each octave so their lattices don't line up.
        total += amp * value_noise(x * freq + octave * 17.3, y * freq + octave * 31.7, z * freq)
        norm += amp
        amp *= 0.5
        freq *= 2.0
    return total / norm


def smoothstep(low, high, value):
    t = max(0.0, min(1.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def noise_weight(layer, x, y):
    """How strongly noise layer `layer` lifts the dot at pixel (x, y), 0..1."""
    n = fbm(x / NOISE_SCALE, y / NOISE_SCALE, layer * NOISE_STEP)
    weight = smoothstep(NOISE_FROM, NOISE_FULL, n)
    return weight * (1 - NOISE_QUIET * blob(x / WIDTH, y / HEIGHT, 0.50, 0.46, 0.24, 0.24))


def dot(draw, x, y, radius, colour):
    draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=colour)


def streak(path):
    """A shooting star: a bright head bottom-left, a tail fading up-right at 30 degrees.

    Drawn at 2x; main.js shows it at 220x130 with the head at (14, 116).
    """
    k = 2
    w, h = 220 * k, 130 * k
    head = (14 * k, 116 * k)
    length = 200 * k
    angle = math.radians(30)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    steps = 400
    for i in range(steps):
        t = i / steps                     # 0 at the tail end, 1 at the head
        d = length * (1 - t)
        x = head[0] + d * math.cos(angle)
        y = head[1] - d * math.sin(angle)
        r = (0.4 + 1.4 * t ** 2) * k
        a = round(255 * t ** 2.2 * 0.9)
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(232, 236, 255, a))
    halo = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(halo).ellipse((head[0] - 7 * k, head[1] - 7 * k, head[0] + 7 * k, head[1] + 7 * k), fill=(214, 220, 255, 150))
    halo = halo.filter(ImageFilter.GaussianBlur(4 * k))
    img = Image.alpha_composite(halo, img)
    ImageDraw.Draw(img).ellipse((head[0] - 2.2 * k, head[1] - 2.2 * k, head[0] + 2.2 * k, head[1] + 2.2 * k), fill=(250, 251, 255, 255))
    img.save(path, optimize=True)


def star_glow(path, size=128):
    """A soft round halo for the stars' bloom: brightest in the middle,
    fading to nothing at the edge. main.js scales it per star."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = img.load()
    c = (size - 1) / 2
    for y in range(size):
        for x in range(size):
            d = math.hypot(x - c, y - c) / c       # 0 centre, 1 edge
            if d >= 1:
                continue
            a = math.exp(-(d / 0.38) ** 2) * (1 - d) ** 0.5
            px[x, y] = (224, 230, 255, round(255 * a))
    img.save(path, optimize=True)


def main():
    out = Path(__file__).parent
    star_glow(out / "star-glow.png")
    rng = random.Random(7)
    base = Image.new("RGB", (WIDTH, HEIGHT), BACKGROUND)
    glow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    shimmer = [Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0)) for _ in range(SHIMMER_LAYERS)]
    noise = [Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0)) for _ in range(NOISE_LAYERS)]
    draws = ImageDraw.Draw(base), ImageDraw.Draw(glow), [ImageDraw.Draw(s) for s in shimmer]
    noise_draws = [ImageDraw.Draw(n) for n in noise]

    for row in range(HEIGHT // PITCH):
        y = (row + 0.5) * PITCH
        for col in range(WIDTH // PITCH):
            x = (col + 0.5) * PITCH
            value = light(x / WIDTH, y / HEIGHT) + grain(col, row) * 0.014
            if value <= 0.045:
                continue
            value = min(0.985, value)
            radius = radius_of(value, row, col)
            if value > GLOW_FROM:
                dot(draws[0], x, y, radius, colour_of(value - GLOW_DIM))
                dot(draws[1], x, y, radius, colour_of(value) + (255,))
            else:
                dot(draws[0], x, y, radius, colour_of(value))
            # Dots don't overlap, so drawing with alpha straight onto the
            # transparent layer is exact. Opaque colour, faded by the weight.
            lifted = colour_of(min(0.985, value + NOISE_LIFT))
            for i, layer in enumerate(noise_draws):
                weight = noise_weight(i, x, y)
                if weight > 0.01:
                    dot(layer, x, y, radius, lifted + (round(255 * weight),))
            if value > SHIMMER_FROM:
                for layer in draws[2]:
                    if rng.random() < SHIMMER_SHARE:
                        lifted = min(0.985, value + SHIMMER_LIFT)
                        dot(layer, x, y, radius * SHIMMER_GROW, colour_of(lifted) + (255,))

    base.save(out / "halftone-base.png", optimize=True)
    glow.save(out / "halftone-glow.png", optimize=True)
    bloom = glow.filter(ImageFilter.GaussianBlur(BLOOM_BLUR))
    bloom.putalpha(bloom.getchannel("A").point(lambda a: round(a * BLOOM_ALPHA)))
    bloom.save(out / "halftone-bloom.png", optimize=True)
    streak(out / "meteor.png")
    for i, layer in enumerate(shimmer, 1):
        layer.save(out / f"halftone-shimmer-{i}.png", optimize=True)
    for i, layer in enumerate(noise, 1):
        layer.save(out / f"halftone-noise-{i}.png", optimize=True)
    print("wrote layers to", out)
    print(f'background {BACKGROUND}: set DUSK_BACKGROUND in main.js to match')
    print(f'brightest dot {hex_of(STOPS[-2][1])}: a good WAVE.color in main.js')


if __name__ == "__main__":
    main()
