// The home screen: a night sky, a greeting with the pixel creature beside it, and a
// composer that starts a session. Enter in the box starts it; the pill picks the agent,
// the chip picks the folder, and the machine chip below picks where it runs.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { checking, run, theme, spaces, machines, focused, knownAgents, pickFolder, nextCommand, openOverlay, shared, setShared, settings, layout, window } from "herdr";
import { ANIMATIONS, FRAMES, INK, REST } from "./home-anim.js";

// The dusk, as layers drawn by halftone_layers.py. Fades are native loops
// (there and back in `period` ms), so nothing redraws from script.
const DUSK = { width: 2400, height: 1400 };
const DUSK_BACKGROUND = "#04070d";  // printed by halftone_layers.py
// Drifting brightness over the dots: slices of one smooth noise, each fading
// in and out on its own loop. The periods don't divide evenly into each
// other, so the mix never settles into a visible cycle; alternate slices
// start bright, so they don't all rise together when Home appears. One period
// per halftone-noise-N.png (NOISE_LAYERS in halftone_layers.py).
const NOISE_PERIODS = [14600, 19300, 23900, 28700, 33100];
const NOISE_LAYERS = NOISE_PERIODS.map((period, i) => ({
  name: `noise-${i + 1}`,
  loop: i % 2 ? { from: 1, to: 0, period } : { from: 0, to: 1, period },
}));
const DUSK_LAYERS = [
  { name: "base" },
  { name: "bloom", loop: { from: 0.6, to: 1, period: 16000 } },
  { name: "glow", loop: { from: 0.7, to: 1, period: 16000 } },
  ...NOISE_LAYERS,
];

// The sky: stars twinkling on their own native loops. Positions are fractions
// of the block; a fixed seed keeps the same sky every time.
const STAR_COUNT = 92;

// A shooting star now and then: one-way native transitions, launched by a
// rare timer only while Home is on screen.
const METEOR = {
  every: [5000, 12000],   // ms between shooting stars, random in this range
  duration: [700, 1100],   // ms to cross
  length: [520, 920],      // px travelled
  image: { width: 150, height: 100, headX: 14, headY: 116 },  // meteor.png at 1x
};
const meteorAngle = Math.PI / 6;  // matches the streak in meteor.png

// A wave: a loose burst of dots that leaves the centre and spreads past the
// edges, fading as it goes. One each time Home comes on screen, never on a
// timer. Every dot gets its own angle, reach, speed, size, brightness and a
// slight curve, so it scatters like a puff rather than a perfect ring. Native
// transitions do the motion; the script only steps each wave through
// start → out → fading → gone. Pairs are [min, max], picked per dot.
const WAVE = {
  duration: [4200, 6400], // ms for a dot to spread
  dots: 170,              // in the whole burst
  scatter: 320,           // ms: dots set off up to this much after the first
  size: [2.5, 3.9],         // px
  color: "#8f96ca",       // the brightest background dots (printed by halftone_layers.py)
  opacity: [0.3, 0.7],    // at its brightest
  start: [100, 120],      // px from the centre where a dot appears
  angleJitter: 0.9,       // how far a dot strays from even spacing, in gaps between neighbours
  reach: [0.78, 0.95],    // how far it travels, as a multiple of the centre-to-corner distance
  wobble: 0.2,           // how unevenly x and y move (0: straight lines, higher: more curve)
  fadeIn: 300,            // ms to reach full brightness after appearing
  fadeAt: 0.08,           // share of the spread after which it starts dimming
  fadeFor: 0.45,          // share of the spread it takes to dim to nothing
  poll: 200,              // ms between checks for Home coming on screen
};

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
const STAR_SEED = 20261201;
const STAR_COLORS = ["#f2f3ff", "#e6e9ff", "#dde2ff", "#eef4ff", "#fff7ee"];
// Bloom around each star: a soft halo (star-glow.png) that twinkles with it.
// strength 0..1; dot/sparkle: halo diameter as a multiple of the star's size.
const STAR_BLOOM = { strength: 0.18, dot: 8, sparkle: 3.4 };

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStars() {
  const r = random(STAR_SEED);
  const between = (low, high) => low + (high - low) * r();
  const stars = [];
  while (stars.length < STAR_COUNT) {
    const x = r();
    const y = r();
    // Keep the question and the composer clear.
    if (x > 0.22 && x < 0.78 && y > 0.28 && y < 0.72) continue;
    // Fewer stars where the plume is bright (bottom-right).
    if (r() < 0.75 * ((x + y) / 2) ** 2) continue;
    const sparkle = r() < 0.28;
    const size = sparkle ? (r() < 0.15 ? between(13, 17) : between(6, 12)) : between(1.6, 3.6);
    stars.push({
      x,
      y,
      sparkle,
      size,
      color: STAR_COLORS[Math.floor(r() * STAR_COLORS.length)],
      fade: { from: between(0, 0.12), to: between(0.5, 1), period: Math.round(between(3000, 10000)), easing: "ease-in-out" },
      breathe: Math.round(between(4000, 9000)),
    });
  }
  return stars;
}

const I = (name) => `mods/workspace-chrome/${name}.svg`;

// The creature beside the heading: tagged Aseprite animations built into home-anim.js by
// branding/build_home_anim.py. It rests on the default frame (REST) between animations.
// Each time Home opens it waits `helloDelay` ms and plays the `hello` animation (a tag name).
// From then on, after a random pause (`pause`: shortest and longest, ms) it plays a random animation,
// never the same one twice in a row; each tag's `weight` (set in the build script) makes
// it more or less likely. Each frame lasts its own Aseprite duration, one timer per frame,
// and it only animates while Home is on screen.
// lift: px the creature's box sits above the heading's bottom, so its feet (on the frame's
// second-to-last row) line up with the bottom of the letters. Measured from a screenshot.
const POSE = { px: 4, hello: "wave", helloDelay: 300, pause: [5000, 16000], lift: 3 };

function creature(index) {
  const px = POSE.px;
  const rows = FRAMES[index] ?? FRAMES[REST];
  return v_flex().flex_none().w(px * rows[0].length).h(px * rows.length).children(rows.map((row) => {
    const cells = [];
    for (let i = 0; i < row.length;) {
      let n = 1;
      while (row[i + n] === row[i]) n++;
      const cell = div().flex_none().w(px * n).h(px);
      cells.push(row[i] === "." ? cell : cell.bg(INK[row[i]]));
      i += n;
    }
    return h_flex().flex_none().h(px).children(cells);
  }));
}

// Home heading: a new one each time the home screen is shown, never the same twice in a row.
const GREETINGS = [
  "What should we work on?",
  "Moonlit chat?",
  "Late night session?",
  "Midnight session?",
  "Welcome to the nightshift",
  "The clock is ticking",
  "Build something great",
  "Reach for the stars",
];

function pickGreeting(previous) {
  const options = GREETINGS.filter((g) => g !== previous);
  return options[Math.floor(Math.random() * options.length)];
}

// A session's name from its first words, so the sidebar and the tab read well.
function shortName(text) {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const line = words.slice(0, 6).join(" ");
  return line.length > 44 ? `${line.slice(0, 43)}…` : line;
}


export default class MidnightHome extends View {
  init(_props, cx) {
    this.folder = null;
    this.stars = makeStars();
    this.input = TextareaState.new({ placeholder: "Describe a task or ask a question", rows: 2 });
    this.input.set_auto_grow(2, 6);
    this.input.set_soft_wrap(true);
    this.input.on("submit", (_e, cx) => this.submit(cx));
    this.meteor = null;
    this.meteors = 0;
    this.meteorRandom = random(Date.now());
    this.waves = [];
    this.waveCount = 0;
    this.wasHome = false;
    this.greeting = pickGreeting(null);
    this.poseFrame = REST;
    this.poseLast = -1;
    this.poseRun = 0;
    if (checking()) return;
    this.scheduleMeteor(cx);
    cx.timer.every(WAVE.poll, (cx) => this.watchWave(cx));
    this.input.focus();
    cx.spawn(async () => {
      for (;;) {
        if (await nextCommand() === "focus") this.input.focus();
      }
    });
  }

  loadAgents(target, cx) {
    const request = { target, agents: null, failed: false };
    this.agentRequest = request;
    cx.spawn(async (cx) => {
      try {
        request.agents = (await knownAgents({ on: target || null })).filter((agent) => agent.installed);
      } catch {
        request.agents = [];
        request.failed = true;
      }
      if (this.agentRequest === request) cx.notify();
    });
  }

  scheduleMeteor(cx) {
    const r = this.meteorRandom;
    const [low, high] = METEOR.every;
    cx.timer.after(Math.round(low + (high - low) * r()), (cx) => this.launchMeteor(cx));
  }

  // Start at a random spot in the upper sky, appear, streak down-left, fade.
  launchMeteor(cx) {
    const home = find(layout(), "main-stack")?.active === "home";
    if (!home || !this.size || window()?.visible === false) {
      this.scheduleMeteor(cx);
      return;
    }
    const r = this.meteorRandom;
    const between = ([low, high]) => low + (high - low) * r();
    const length = between(METEOR.length);
    const duration = Math.round(between(METEOR.duration));
    const meteor = {
      n: ++this.meteors,
      x: between([0.4, 0.97]),
      y: between([0.02, 0.3]),
      dx: -length * Math.cos(meteorAngle),
      dy: length * Math.sin(meteorAngle),
      duration,
      at: "start",
    };
    this.meteor = meteor;
    cx.notify();
    cx.timer.after(40, (cx) => {
      meteor.at = "flying";
      cx.notify();
      cx.timer.after(Math.round(duration * 0.65), (cx) => {
        meteor.at = "fading";
        cx.notify();
        cx.timer.after(Math.round(duration * 0.35) + 300, (cx) => {
          if (this.meteor === meteor) this.meteor = null;
          cx.notify();
          this.scheduleMeteor(cx);
        });
      });
    });
  }

  homeShown() {
    return find(layout(), "main-stack")?.active === "home" && Boolean(this.size) && window()?.visible !== false;
  }

  // Which animation plays next: random by weight, never the last one again.
  nextPose() {
    const options = ANIMATIONS.map((anim, i) => i).filter((i) => i !== this.poseLast || ANIMATIONS.length === 1);
    const total = options.reduce((sum, i) => sum + ANIMATIONS[i].weight, 0);
    let pick = Math.random() * total;
    for (const i of options) {
      pick -= ANIMATIONS[i].weight;
      if (pick < 0) return i;
    }
    return options[options.length - 1];
  }

  // Home just opened: greet with the hello animation, then carry on with random ones.
  // A new `run` number ends whatever loop was still going from the last visit.
  helloPose(cx) {
    const run = ++this.poseRun;
    this.poseFrame = REST;
    const hello = ANIMATIONS.findIndex((anim) => anim.name === POSE.hello);
    if (hello < 0) this.schedulePose(cx, run);
    else cx.timer.after(POSE.helloDelay, (cx) => this.startPose(cx, run, hello));
  }

  schedulePose(cx, run) {
    const [low, high] = POSE.pause;
    cx.timer.after(Math.round(low + (high - low) * Math.random()), (cx) => this.startPose(cx, run));
  }

  startPose(cx, run, index = null) {
    if (run !== this.poseRun || !ANIMATIONS.length) return;
    if (!this.homeShown()) {
      this.schedulePose(cx, run);
      return;
    }
    this.poseLast = index ?? this.nextPose();
    this.stepPose(cx, run, ANIMATIONS[this.poseLast], 0);
  }

  // Show frame `step` of `anim`, then the next after its duration; back to rest at the
  // end, or at once if Home goes away. Repaints only when the picture changes.
  stepPose(cx, run, anim, step) {
    if (run !== this.poseRun) return;
    const done = step >= anim.frames.length || !this.homeShown();
    const frame = done ? REST : anim.frames[step];
    if (frame !== this.poseFrame) {
      this.poseFrame = frame;
      cx.notify();
    }
    if (done) this.schedulePose(cx, run);
    else cx.timer.after(anim.durations[step], (cx) => this.stepPose(cx, run, anim, step + 1));
  }

  // Launch a wave each time Home comes on screen; nothing while it stays up
  // or while it is hidden.
  watchWave(cx) {
    const home = find(layout(), "main-stack")?.active === "home" && Boolean(this.size) && window()?.visible !== false;
    const arrived = home && !this.wasHome;
    this.wasHome = home;
    if (arrived) {
      this.greeting = pickGreeting(this.greeting);
      this.launchWave(cx);
      this.helloPose(cx);
      cx.notify();
    }
  }

  // Each dot's randomness is picked once here, so renders during the wave
  // keep the same targets and the native transitions run undisturbed.
  makeWaveDots() {
    const r = this.meteorRandom;
    const between = ([low, high]) => low + (high - low) * r();
    const gap = (Math.PI * 2) / WAVE.dots;
    const dots = [];
    for (let i = 0; i < WAVE.dots; i++) {
      const duration = between(WAVE.duration);
      // Moving x and y at slightly different speeds and easings bends the path.
      const skew = 1 + (r() * 2 - 1) * WAVE.wobble;
      dots.push({
        angle: (i + (r() - 0.5) * WAVE.angleJitter) * gap,
        start: between(WAVE.start),
        reach: between(WAVE.reach),
        size: between(WAVE.size),
        opacity: between(WAVE.opacity),
        delay: Math.round(r() ** 2 * WAVE.scatter),  // most leave early, a few straggle
        durationX: Math.round(duration * (skew > 1 ? 1 : skew)),
        durationY: Math.round(duration * (skew > 1 ? 1 / skew : 1)),
        easingX: r() < 0.25 ? "ease-in-out" : "ease-out",
        easingY: r() < 0.25 ? "ease-in-out" : "ease-out",
        fadeFor: Math.round(duration * WAVE.fadeFor * between([0.8, 1.25])),
      });
    }
    return dots;
  }

  launchWave(cx) {
    const wave = { n: ++this.waveCount, at: "start", dots: this.makeWaveDots() };
    this.waves.push(wave);
    cx.notify();
    const [shortest, longest] = WAVE.duration;
    cx.timer.after(40, (cx) => {
      wave.at = "out";
      cx.notify();
      cx.timer.after(Math.round(shortest * WAVE.fadeAt), (cx) => {
        wave.at = "fading";
        cx.notify();
        cx.timer.after(Math.round(longest * Math.max(1 - WAVE.fadeAt, WAVE.fadeFor * 1.25)) + WAVE.scatter + 100, (cx) => {
          this.waves = this.waves.filter((w) => w !== wave);
          cx.notify();
        });
      });
    });
  }

  waveElements(width, height) {
    const cxp = width / 2;
    const cyp = height / 2;
    const corner = Math.hypot(width, height) / 2;
    const elements = [];
    for (const wave of this.waves) {
      const moved = wave.at !== "start";
      wave.dots.forEach((dot, i) => {
        const r = moved ? corner * dot.reach : Math.min(dot.start, corner / 2);
        const half = dot.size / 2;
        const fade = wave.at === "fading"
          ? { duration: dot.fadeFor, delay: dot.delay, easing: "linear" }
          : { duration: WAVE.fadeIn, delay: dot.delay, easing: "ease-out" };
        elements.push(div()
          .id(`wave-${wave.n}-${i}`)
          .absolute()
          .left(cxp + Math.cos(dot.angle) * r - half)
          .top(cyp + Math.sin(dot.angle) * r - half)
          .size(dot.size)
          .rounded_full()
          .bg(WAVE.color)
          .opacity(wave.at === "out" ? dot.opacity : 0)
          .transition("left", { duration: dot.durationX, delay: dot.delay, easing: dot.easingX })
          .transition("top", { duration: dot.durationY, delay: dot.delay, easing: dot.easingY })
          .transition("opacity", fade));
      });
    }
    return elements;
  }

  meteorElement(width, height) {
    const m = this.meteor;
    if (!m) return null;
    const img = METEOR.image;
    const moved = m.at !== "start";
    const x = m.x * width + (moved ? m.dx : 0) - img.headX;
    const y = m.y * height + (moved ? m.dy : 0) - img.headY;
    const travel = { duration: m.duration, easing: "linear" };
    return div()
      .id(`meteor-${m.n}`)
      .absolute()
      .left(x)
      .top(y)
      .w(img.width)
      .h(img.height)
      .opacity(m.at === "flying" ? 1 : 0)
      .transition("left", travel)
      .transition("top", travel)
      .transition("opacity", { duration: m.at === "fading" ? Math.round(m.duration * 0.35) + 200 : 160, easing: "ease-out" })
      .child(image("mods/midnight-home/meteor.png").w(img.width).h(img.height));
  }

  // This mod's own icons.
  m(name) {
    return `mods/midnight-home/${name}.svg`;
  }

  // The dusk layers, scaled to cover the block and centred, all alike so the
  // dots line up.
  dusk() {
    if (!this.size) return div();
    const zoom = settings()?.zoom || 1;
    const width = this.size.width / zoom;
    const height = this.size.height / zoom;
    const scale = Math.max(width / DUSK.width, height / DUSK.height);
    const w = DUSK.width * scale;
    const h = DUSK.height * scale;
    const left = (width - w) / 2;
    const top = (height - h) / 2;
    const layers = DUSK_LAYERS.map((layer) => div()
      .id(`dusk-${layer.name}`)
      .absolute()
      .left(left)
      .top(top)
      .w(w)
      .h(h)
      .when(Boolean(layer.loop), (el) => el.loop("opacity", layer.loop))
      .child(image(`mods/midnight-home/halftone-${layer.name}.png`).w(w).h(h)));
    const stars = this.stars.map((star, i) => {
      // The star sits centred in its halo; both fade together.
      const halo = star.size * (star.sparkle ? STAR_BLOOM.sparkle : STAR_BLOOM.dot);
      const box = Math.max(halo, star.size * 1.2);
      const shape = star.sparkle
        // A sparkle also grows and shrinks a little around its centre.
        ? div()
          .id(`star-${i}-shape`)
          .w(star.size)
          .h(star.size)
          .loop("width", { from: star.size * 0.7, to: star.size, period: star.breathe })
          .loop("height", { from: star.size * 0.7, to: star.size, period: star.breathe })
          .child(svg(this.m("sparkle")).size_full().text_color(star.color))
        : div().size(star.size).rounded_full().bg(star.color);
      return div()
        .id(`star-${i}`)
        .absolute()
        .left(star.x * width - box / 2)
        .top(star.y * height - box / 2)
        .size(box)
        .flex()
        .items_center()
        .justify_center()
        .loop("opacity", star.fade)
        .when(STAR_BLOOM.strength > 0, (el) => el.child(div()
          .absolute()
          .left((box - halo) / 2)
          .top((box - halo) / 2)
          .size(halo)
          .opacity(STAR_BLOOM.strength)
          .child(image("mods/midnight-home/star-glow.png").size(halo))))
        .child(shape);
    });
    const meteor = this.meteorElement(width, height);
    const waves = this.waveElements(width, height);
    return div().absolute().inset_0().overflow_hidden().children(meteor ? [...layers, ...waves, ...stars, meteor] : [...layers, ...waves, ...stars]);
  }

  agent() {
    const chosen = shared("midnight.agent");
    const list = this.agentRequest?.agents ?? [];
    if (chosen === "Shell") return null;
    return list.find((a) => a.name === chosen) ?? list[0] ?? null;
  }

  // "" is this computer, a name is another machine, null follows the space.
  target(space) {
    return shared("midnight.machine") ?? space?.machine ?? "";
  }

  machineState(target) {
    return target ? (machines().find((machine) => machine.name === target)?.layout ?? "unavailable") : "ready";
  }

  submit(cx) {
    const space = spaces().find((s) => s.active);
    const target = this.target(space);
    if (this.machineState(target) !== "ready" || this.agentRequest?.target !== target || !this.agentRequest.agents
      || (this.agentRequest.failed && shared("midnight.agent") !== "Shell")) return;
    const text = (this.input.value() ?? "").trim();
    const agent = this.agent();
    const sameSpace = space && target === (space.machine ?? "");
    // The tab isn't named, so the sidebar can show the agent's own title (Claude Code sets one).
    // Until it does, the sidebar falls back to this hint, kept per tab in shared `midnight.tabHints`.
    const hint = text ? shortName(text) : agent?.name;
    const args = {};
    if (!target && this.folder) args.folder = this.folder;
    if (agent?.run) {
      args.argv = agent.run;
      if (text) args.task = text;
    }
    const tabIds = () => new Set(spaces().flatMap((s) => (s.tabs ?? []).map((t) => t.id)));
    const before = tabIds();
    // Set before the tab exists, so the sidebar has a name for it from its first frame.
    if (hint) setShared("midnight.pendingHint", { hint, at: Date.now(), before: [...before] });
    if (sameSpace) {
      run("tab.new", { ...args, space: space.id });
    } else {
      run("space.new", { ...args, machine: target });
    }
    const tab = focused()?.tab;
    if (tab && hint && !before.has(tab)) {
      const live = tabIds();
      const kept = Object.fromEntries(Object.entries(shared("midnight.tabHints") ?? {}).filter(([id]) => live.has(id)));
      setShared("midnight.tabHints", { ...kept, [tab]: hint });
    }
    if (hint) setShared("midnight.pendingHint", null);
    run("layout.select", { stack: "main-stack", child: "work" });
    this.input.set_value("");
    this.folder = null;
    if (cx) cx.notify();
  }

  pick(cx) {
    cx.spawn(async (cx) => {
      let folder;
      try {
        folder = await pickFolder({ prompt: "Choose session folder" });
      } catch {
        return;
      }
      if (!folder) return;
      this.folder = folder;
      cx.notify();
    });
  }

  composer(t, space, target, machineState) {
    const agent = this.agent();
    const request = this.agentRequest;
    const ready = machineState === "ready";
    const loading = ready && !request?.agents;
    const canChoose = ready && !loading;
    const canStart = canChoose && (!request.failed || shared("midnight.agent") === "Shell");
    const icon = agent?.icon
      ? (agent.tint ? svg(agent.icon).size(14).flex_none().text_color(t.accent) : image(agent.icon).w(14).h(14).flex_none())
      : svg(agent || loading ? this.m("lucide-audio-lines") : I("terminal")).size(14).flex_none().text_color(t.accent);
    const pill = h_flex()
      .id("midnight-agent")
      .h(28)
      .px(7)
      .gap(7)
      .flex_none()
      .items_center()
      .rounded(6)
      .font_family("Geist Mono")
      .text_size(11.5)
      .text_color(t.muted)
      .when(canChoose, (el) => el.cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Choose what to start")
        .on_click(() => openOverlay({ mod: "midnight-agents", kind: "popup", width: 232, height: 300,
          props: { agents: request.agents, selected: canStart ? (agent?.name ?? "Shell") : null, failed: request.failed } })))
      .child(icon)
      .child(div().max_w(125).truncate().child(!ready ? (machineState === "loading" ? "Loading machine…" : "Machine unavailable") : loading ? "Checking agents…"
        : !canStart ? "Agent check failed" : agent?.name ?? "Shell"))
      .when(canChoose, (el) => el.child(svg(I("chevron-down")).size(11).flex_none().text_color(t.dim)));
    const folder = (!target && this.folder) || ((space?.machine ?? "") === target && (focused()?.cwd || space?.folder));
    const folderName = folder ? folder.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || folder : "~";
    const chip = h_flex()
      .id("midnight-folder")
      .h(26)
      .px(7)
      .gap(6)
      .min_w(0)
      .items_center()
      .rounded(6)
      .font_family("Geist Mono")
      .text_size(11.5)
      .text_color(t.muted)
      .tooltip(target ? (folder || "Machine home folder") : (folder || "Choose a local folder"))
      .when(!target, (el) => el.cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.pick(cx)))
      .child(svg(I("folder")).size(13).flex_none().text_color(t.dim))
      .child(div().min_w(0).max_w(180).truncate().child(folderName))
      .when(!target, (el) => el.child(svg(I("chevron-down")).size(11).flex_none().text_color(t.dim)));
    const send = div()
      .id("midnight-send")
      .size(30)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded_full()
      .bg(canStart ? t.solid : t.raised)
      .when(canStart, (el) => el.cursor_pointer()
        .hover((s) => s.opacity(0.88))
        .tooltip(agent ? "Start agent session" : "Start shell session")
        .on_click((_e, cx) => this.submit(cx)))
      .child(svg(this.m("lucide-arrow-up")).size(15).text_color(canStart ? t.solid_foreground : t.dim));
    return v_flex()
      .w_full()
      .max_w(680)
      .mt(30)
      .rounded(10)
      .bg(t.background)
      .border_1()
      .border_color(t.border)
      .shadow_lg()
      .child(Textarea.new(this.input).px(16).pt(15).font_family("Geist Mono").text_size(13).text_color(t.foreground))
      .child(h_flex()
        .px(12)
        .pb(12)
        .pt(4)
        .gap(8)
        .items_center()
        .child(div()
          .id("midnight-plus")
          .size(28)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(6)
          .border_1()
          .border_color(t.border)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("More actions in the current workspace")
          .on_click(() => openOverlay({ mod: "midnight-newmenu", kind: "popup", width: 250, height: 512 }))
          .child(svg(I("plus")).size(14)))
        .child(pill)
        .child(div().flex_1())
        .child(chip)
        .child(send));
  }

  render(cx) {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const target = this.target(space);
    const machineState = this.machineState(target);
    if (machineState === "ready" && this.agentRequest?.target !== target && !checking()) this.loadAgents(target, cx);
    if (machineState !== "ready") this.agentRequest = null;
    return div()
      .id("midnight-home-root")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(DUSK_BACKGROUND)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .child(this.dusk())
      .child(v_flex()
        .absolute()
        .inset_0()
        .flex_1()
        .items_center()
        .justify_center()
        .px(24)
        .pb(40)
      .child(h_flex().mt(26).gap(14).items_end()
        .child(div().font_family("Silkscreen").text_size(26).font_normal().text_color("#f2f2f2").child(this.greeting))
        .child(div().mb(POSE.lift).child(creature(this.poseFrame))))
      .child(this.composer(t, space, target, machineState))
      .child(h_flex().mt(14).gap(8).items_center()
        .child(h_flex()
          .id("midnight-machine")
          .h(24)
          .px(8)
          .gap(6)
          .items_center()
          .rounded(6)
          .bg(t.background)
          .border_1()
          .border_color(t.border)
          .font_family("Geist Mono")
          .text_size(10.5)
          .text_color(t.foreground)
          .tooltip(target ? `Sessions start on ${target}: click to change` : "Sessions start on this computer: click to change")
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => openOverlay({ mod: "midnight-machines", kind: "popup", width: 232, height: 220 }))
          .child(svg(I(target ? "server" : "monitor")).size(12).flex_none().text_color(t.dim))
          .child(div().max_w(160).truncate().child(target || "Local"))
          .child(svg(I("chevron-down")).size(10).flex_none().text_color(t.dim)))
        .when(Boolean(space && (space.machine ?? "") === target), (el) => el.child(h_flex()
          .h(24)
          .px(8)
          .gap(6)
          .items_center()
          .rounded(6)
          .bg(t.background)
          .border_1()
          .border_color(t.border)
          .font_family("Geist Mono")
          .text_size(10.5)
          .text_color(t.foreground)
          .tooltip(space?.folder ?? "This workspace")
          .child(svg(I("folder")).size(12).flex_none().text_color(t.dim))
          .child(div().max_w(180).truncate().child(space.name))))));
  }
}
