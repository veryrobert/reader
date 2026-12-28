// Sketches for the native app: phone-sized stills and short videos of the main interactions.
// Each flow is one page whose every moving part is a function of time, so a frame can be drawn at
// any moment: stills are single frames, videos are 30 frames a second joined by ffmpeg.
// Run from the repository root: node docs/sketches/build.mjs   (needs ffmpeg for the videos)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, "../..");
const I = JSON.parse(readFileSync(path.join(here, "icons.json"), "utf8"));
const ic = (name, size = 20, style = "") => `<span class="ic" style="width:${size}px;height:${size}px;${style}">${I[name]}</span>`;
const font = (p) => `file://${root}/node_modules/@fontsource-variable/${p}`;

// ——— The grid: 4 columns, 24pt margins, 14pt gutters. ———
const M = 24, G = 14, W = 78;
const col = (c) => M + c * (W + G); // left edge of column c (0–3)
const span = (n) => n * W + (n - 1) * G; // width of n columns

const css = `
@font-face { font-family: Geist; src: url(${font("geist/files/geist-latin-wght-normal.woff2")}); font-weight: 100 900; }
@font-face { font-family: Newsreader; src: url(${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}); font-weight: 200 800; }
:root { --bg:#f7f6f3; --ink:#1b1a18; --ink-2:#85817a; --ink-3:#c4c0b8; --wash:rgb(27 26 24/.05); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 402px; height: 874px; overflow: hidden; }
body { background: var(--bg); color: var(--ink); font: 13px/1.4 Geist, system-ui; -webkit-font-smoothing: antialiased; position: relative; }
.abs { position: absolute; }
.ic { display: inline-flex; flex: none; }
.ic svg { display: block; }
/* Three type styles, and the reading text. */
.label { font: 500 10.5px/1.3 Geist; letter-spacing: .09em; text-transform: uppercase; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.title { font: 400 18px/1.28 Newsreader; letter-spacing: -.005em; font-optical-sizing: auto; }
.display { font: 350 31px/1.12 Newsreader; letter-spacing: -.018em; font-optical-sizing: auto; }
.body { font: 400 19px/1.62 Newsreader; font-optical-sizing: auto; }
/* Glass: only on controls that float. */
.glass { border-radius: 999px; background: rgb(250 249 246 / .72); backdrop-filter: blur(24px) saturate(140%);
  box-shadow: inset 0 0 0 .5px rgb(255 255 255 / .9), 0 0 0 .5px rgb(0 0 0 / .05); }
.screen { position: absolute; inset: 0; background: var(--bg); overflow: hidden; }
.img { position: absolute; overflow: hidden; }
.img::after { content: ""; position: absolute; inset: 0; opacity: .22; mix-blend-mode: multiply;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"); }
.finger { position: absolute; width: 38px; height: 38px; margin: -19px 0 0 -19px; border-radius: 50%; background: rgb(27 26 24 / .16); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .5); opacity: 0; z-index: 100; pointer-events: none; }
.status { position: absolute; top: 0; left: 0; right: 0; height: 54px; display: flex; align-items: center; justify-content: space-between; padding: 6px 34px 0 46px; font: 600 16px Geist; z-index: 90; }
.island { position: absolute; top: 11px; left: 50%; transform: translateX(-50%); width: 124px; height: 36px; border-radius: 20px; background: #000; z-index: 95; }
.home { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); width: 140px; height: 5px; border-radius: 3px; background: var(--ink); z-index: 95; }
`;

const statusBar = `<div class="island"></div><div class="status"><span>9:41</span><span style="display:flex;gap:6px;align-items:center">
<svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg>
<span style="display:inline-block;width:25px;height:12px;border-radius:4px;border:1px solid currentColor;position:relative;opacity:.9"><i style="position:absolute;inset:1.5px;border-radius:2px;background:currentColor"></i></span></span></div>`;

/** Muted, photograph-like stand-ins for pictures. */
const photo = (a, b, c) => `background: radial-gradient(90% 70% at 25% 20%, ${a}, transparent 70%), radial-gradient(80% 90% at 85% 85%, ${c}, transparent 75%), ${b};`;
const P = {
  river: photo("#d9d4c7", "#9aa39b", "#5f6b66"),
  form: photo("#e8e1d6", "#b9ab98", "#7d6f5f"),
  listen: photo("#d3d9dc", "#8c9aa2", "#4f5d66"),
  field: photo("#dfe0cf", "#a7ab8c", "#6b6f52"),
  clay: photo("#ead7c8", "#b58f78", "#7a5646"),
  dusk: photo("#d8d2dc", "#968ea3", "#5b5468"),
  stone: photo("#e4e2dd", "#b3afa7", "#76726b"),
  sea: photo("#d6dfe0", "#8fa5a8", "#536b6f"),
};

// ——— Timeline, evaluated in the page ———
const runtime = `
const tracks = [];
function bez(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => { let t = x; for (let i = 0; i < 8; i++) { const d = X(t) - x; if (Math.abs(d) < 1e-5) break; t -= d / (dX(t) || 1e-6); } return Y(Math.min(1, Math.max(0, t))); };
}
const EASE = { s: bez(.32, .72, 0, 1), io: bez(.45, 0, .2, 1), lin: (x) => x, out: bez(.2, .8, .2, 1) };
/** K(selector, channel, [[ms, value, ease?], ...]) */
function K(sel, ch, keys) { document.querySelectorAll(sel).forEach((el) => tracks.push({ el, ch, keys })); }
function val(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i], [t0, v0] = keys[i - 1];
    if (t <= t1) { const p = (EASE[e || "s"])((t - t0) / (t1 - t0 || 1)); return v0 + (v1 - v0) * p; }
  }
  return keys[keys.length - 1][1];
}
const PX = ["left", "top", "width", "height", "bottom", "right", "borderRadius"];
window.seek = (t) => {
  const st = new Map();
  for (const tr of tracks) { if (!st.has(tr.el)) st.set(tr.el, {}); st.get(tr.el)[tr.ch] = val(tr.keys, t); }
  for (const [el, s] of st) {
    if ("x" in s || "y" in s || "s" in s) el.style.transform = "translate(" + (s.x || 0) + "px," + (s.y || 0) + "px) scale(" + (s.s ?? 1) + ")";
    if ("o" in s) el.style.opacity = s.o;
    for (const p of PX) if (p in s) el.style[p] = s[p] + "px";
  }
};
/** A tap: the finger arrives, presses and lifts. */
function tap(t, x, y) {
  const f = document.createElement("div"); f.className = "finger"; f.style.left = x + "px"; f.style.top = y + "px"; document.body.appendChild(f);
  tracks.push({ el: f, ch: "o", keys: [[t - 220, 0], [t - 80, 1], [t + 120, 1], [t + 320, 0]] });
  tracks.push({ el: f, ch: "s", keys: [[t - 220, 1.15], [t - 40, .9], [t + 140, .9], [t + 320, 1.2]] });
}
/** A drag from one point to another. */
function drag(t0, t1, x0, y0, x1, y1) {
  const f = document.createElement("div"); f.className = "finger"; document.body.appendChild(f); f.style.left = "0px"; f.style.top = "0px";
  tracks.push({ el: f, ch: "o", keys: [[t0 - 200, 0], [t0, 1], [t1, 1], [t1 + 200, 0]] });
  tracks.push({ el: f, ch: "x", keys: [[t0, x0], [t1, x1, "io"]] });
  tracks.push({ el: f, ch: "y", keys: [[t0, y0], [t1, y1, "io"]] });
}
`;

function page(body, script) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${statusBar}${body}<div class="home"></div>
<script>${runtime}\n${script}\nseek(0);</script></body></html>`;
}

// ——— Shared parts ———
const TAB_ICONS = ["tray", "queue", "books", "compass"];
function tabBar(active) {
  // The bar shrinks to a circle holding the current tab when the list scrolls (#tabs, #tabrest).
  return `
<div id="tabs" class="glass abs" style="left:16px;bottom:24px;width:286px;height:56px;z-index:40;overflow:hidden">
  ${TAB_ICONS.map((n, i) => `<span class="${i === active ? "tab-on" : "tab-rest"}" style="position:absolute;top:16px;left:${i === active ? 0 : 0}px;${i === active ? "" : ""}">${ic(n, 23, `color:${i === active ? "var(--ink)" : "var(--ink-3)"}`)}</span>`).join("")}
</div>
<div id="search" class="glass abs" style="right:16px;bottom:24px;width:56px;height:56px;z-index:40;display:flex;align-items:center;justify-content:center">${ic("search", 23)}</div>`;
}
const tabScript = (active) => `
// Place the tab icons evenly; the active one also has a channel so it can move when the bar shrinks.
document.querySelectorAll('#tabs > span').forEach((s, i) => { s.style.left = (24.25 + i * 71.5) + 'px'; s.dataset.i = i; });
`;

/** A list row: a picture in the first column, the words in the other three. */
function row({ id, img, src, meta, title, y, extra = "" }) {
  return `<div id="${id}" class="abs" style="left:0;top:${y}px;width:402px;height:96px">
  <div class="img" style="left:${col(0)}px;top:0;width:${W}px;height:${W}px;border-radius:3px;${img}"></div>
  <div class="abs" style="left:${col(1)}px;top:-1px;width:${span(3)}px">
    <div class="label">${src}${meta ? `<span style="margin-left:10px">${meta}</span>` : ""}</div>
    <div class="title" style="margin-top:7px">${title}</div>
  </div>${extra}
</div>`;
}

// ——— Flow 1: choosing interests and sources ———
const INTERESTS = ["AI", "Architecture", "Art", "Books", "Business", "Cities", "Climate", "Cooking", "Culture", "Design", "Economics", "Fiction", "Film and TV", "Football", "Health", "History", "Ireland", "Mathematics", "Music", "Nature", "News", "Philosophy", "Politics", "Programming", "Psychology", "Science", "Space", "Sport", "Technology", "Travel"];
const PICKS = [["History", 900], ["Science", 1500], ["Cities", 2050], ["Football", 2600], ["Philosophy", 3100]];
const SOURCES = [
  ["Writers", [["Adam Mastroianni", P.clay, 1], ["Erik Hoel", P.dusk, 1], ["Bartosz Ciechanowski", P.stone, 1], ["John Baez", P.field, 1]]],
  ["Sites", [["Quanta Magazine", P.sea, 0], ["The Public Domain Review", P.form, 0], ["Asterisk", P.stone, 0], ["Knowable Magazine", P.field, 0]]],
  ["Podcasts", [["In Our Time", P.dusk, 0], ["The Rest Is History", P.clay, 0], ["The Infinite Monkey Cage", P.listen, 0], ["Football Daily", P.field, 0]]],
  ["Channels", [["Fall of Civilizations", P.river, 1], ["Gresham College", P.form, 1], ["Veritasium", P.sea, 1], ["Sixty Symbols", P.stone, 1]]],
];
const FOLLOWS = [[0, 0, 5300], [1, 0, 5800], [2, 0, 6250], [3, 0, 6700], [0, 2, 7100]];
const INBOX = [
  { img: P.river, src: "The Long Field", meta: "2 min", title: "The slow return of the river town" },
  { img: P.dusk, src: "In Our Time", meta: "52 min", title: "The fall of Rome" },
  { img: P.form, src: "Field Notes", meta: "1 min", title: "Why good forms feel like nothing at all" },
  { img: P.sea, src: "Quanta Magazine", meta: "14 min", title: "Counting every knot up to nineteen crossings" },
  { img: P.clay, src: "Fall of Civilizations", meta: "1 hr", title: "The Bronze Age collapse" },
  { img: P.listen, src: "Quiet Hours", meta: "1 min", title: "Notes on listening to long-form writing" },
];
const ROW0 = 112, PITCH = 112;

const onboarding = page(
  `
<div id="s1" class="screen">
  <div class="label abs" style="left:${col(0)}px;top:96px">01 — Interests</div>
  ${INTERESTS.map((t, i) => `<div class="abs w" data-t="${t}" style="left:${col(i % 2 ? 2 : 0)}px;top:${136 + Math.floor(i / 2) * 41}px;font:400 21px/1 Newsreader;letter-spacing:-.01em;color:var(--ink)">${t}</div>`).join("")}
</div>
<div id="s2" class="screen">
  <div class="label abs" style="left:${col(0)}px;top:96px">02 — Follow</div>
  ${SOURCES.map(([h, list], r) => `
    <div class="label abs" style="left:${col(0)}px;top:${140 + r * 158}px;color:var(--ink)">${h}</div>
    ${list.map(([n, img, round], c) => `
      <div class="img" style="left:${col(c)}px;top:${164 + r * 158}px;width:${W}px;height:${W}px;border-radius:${round ? "50%" : "3px"};${img}"></div>
      <div class="abs chk" id="chk-${c}-${r}" style="left:${col(c) + W - 22}px;top:${164 + r * 158 + W - 22}px;width:22px;height:22px;border-radius:50%;background:var(--ink);color:var(--bg);display:flex;align-items:center;justify-content:center;z-index:3">${ic("check", 12)}</div>
      <div class="abs" style="left:${col(c)}px;top:${252 + r * 158}px;width:${W}px;font:400 11.5px/1.3 Geist;color:var(--ink)">${n}</div>`).join("")}`).join("")}
</div>
<div id="s3" class="screen">
  ${INBOX.map((it, i) => row({ id: `in${i}`, ...it, y: ROW0 + i * PITCH })).join("")}
</div>
<div id="next" class="glass abs" style="right:24px;bottom:40px;width:56px;height:56px;display:flex;align-items:center;justify-content:center;z-index:50">${ic("arrowRight", 20)}</div>
${tabBar(0)}`,
  `
${tabScript(0)}
const picks = ${JSON.stringify(PICKS)};
document.querySelectorAll('.w').forEach((w) => { const p = picks.find(([t]) => t === w.dataset.t); K('.w[data-t="' + w.dataset.t + '"]', 'o', p ? [[0, .28], [p[1], .28], [p[1] + 260, 1, 'out']] : [[0, .28]]); });
for (const [t, at] of picks) { const w = document.querySelector('.w[data-t="' + t + '"]'); const r = w.getBoundingClientRect(); tap(at, r.left + 30, r.top + 10); }
// Continue appears with the first choice.
K('#next', 'o', [[0, 0], [1000, 0], [1350, 1]]); K('#next', 's', [[0, .7], [1000, .7], [1350, 1]]);
tap(3900, 402 - 24 - 28, 874 - 40 - 28);
// Push to sources.
K('#s1', 'x', [[4000, 0], [4550, -120]]); K('#s1', 'o', [[4000, 1], [4450, 0, 'out']]);
K('#s2', 'x', [[4000, 402], [4550, 0]]);
const follows = ${JSON.stringify(FOLLOWS)};
document.querySelectorAll('.chk').forEach((c) => { const [, cc, rr] = c.id.split('-').map(Number); const f = follows.find(([a, b]) => a === cc && b === rr);
  K('#' + c.id, 'o', f ? [[0, 0], [f[2], 0], [f[2] + 120, 1]] : [[0, 0]]); K('#' + c.id, 's', f ? [[0, .4], [f[2], .4], [f[2] + 320, 1]] : [[0, .4]]);
  if (f) tap(f[2], ${col(0)} + cc * ${W + G} + ${W / 2}, 164 + rr * 158 + ${W / 2}); });
tap(7900, 402 - 24 - 28, 874 - 40 - 28);
// Into the Inbox: the sources fade, the first pieces rise in one after another.
K('#s2', 'o', [[8000, 1], [8400, 0, 'out']]); K('#next', 'o', [[1350, 1], [8000, 1], [8300, 0]]);
K('#s3', 'o', [[0, 0], [8150, 0], [8160, 1]]);
document.querySelectorAll('#s3 > div').forEach((r, i) => { K('#' + r.id, 'o', [[0, 0], [8250 + i * 90, 0], [8800 + i * 90, 1, 'out']]); K('#' + r.id, 'y', [[0, 14], [8250 + i * 90, 14], [8900 + i * 90, 0]]); });
K('#tabs', 'o', [[0, 0], [8500, 0], [9000, 1]]); K('#search', 'o', [[0, 0], [8500, 0], [9000, 1]]);
K('#tabs', 'y', [[0, 20], [8500, 20], [9100, 0]]); K('#search', 'y', [[0, 20], [8500, 20], [9100, 0]]);
`,
);

// ——— Flow 2: the Inbox. Swipe right to keep, left to let go. ———
const inbox = page(
  `
<div id="s" class="screen">
  ${INBOX.map((it, i) => `
  <div id="under${i}" class="abs" style="left:0;top:${ROW0 + i * PITCH - 8}px;width:402px;height:${W + 16}px;opacity:0">
    <div class="label abs lq" style="left:${col(0)}px;top:${W / 2}px;color:var(--ink)">Queue</div>
    <div class="label abs ln" style="right:${M}px;top:${W / 2}px;color:var(--ink)">Not for me</div>
  </div>
  ${row({ id: `r${i}`, ...it, y: ROW0 + i * PITCH })}`).join("")}
</div>
<div id="toast" class="glass abs" style="left:50%;margin-left:-92px;width:184px;bottom:96px;height:40px;display:flex;align-items:center;justify-content:center;gap:14px;z-index:45;font:500 13px Geist">Not for me.<span style="color:var(--ink-2)">Undo</span></div>
${tabBar(0)}`,
  `
${tabScript(0)}
// Row 1 slides right and is kept: it leaves, and the rows below close up.
const y = (i) => ${ROW0} + i * ${PITCH} + 40;
drag(700, 1400, 120, y(1), 330, y(1));
K('#under1 .ln', 'o', [[0, 0]]); K('#under2 .lq', 'o', [[0, 0]]);
K('#r1', 'x', [[700, 0], [1400, 210, 'io'], [1700, 420, 'out']]);
K('#under1', 'o', [[700, 0], [1000, 1], [1700, 1], [1800, 0]]);
K('#r1', 'o', [[1500, 1], [1700, 0]]);
for (let i = 2; i < 6; i++) K('#r' + i, 'y', [[1700, 0], [2200, -${PITCH}]]);
for (let i = 2; i < 6; i++) K('#under' + i, 'y', [[1700, 0], [2200, -${PITCH}]]);
// The next one slides left: not for me, with a way back.
drag(3000, 3600, 330, y(1), 140, y(1));
K('#r2', 'x', [[3000, 0], [3600, -190, 'io'], [3900, -420, 'out']]);
K('#under2', 'o', [[3000, 0], [3300, 1], [3900, 1], [4000, 0]]);
K('#r2', 'o', [[3700, 1], [3900, 0]]);
for (let i = 3; i < 6; i++) K('#r' + i, 'y', [[1700, 0], [2200, -${PITCH}], [3900, -${PITCH}], [4400, -${PITCH * 2}]]);
K('#toast', 'o', [[0, 0], [3900, 0], [4150, 1], [6000, 1], [6300, 0]]);
K('#toast', 'y', [[0, 12], [3900, 12], [4250, 0]]);
// Scrolling down: the tab bar draws in to a circle.
drag(6400, 7000, 200, 600, 200, 380);
for (let i = 0; i < 6; i++) K('#r' + i, 'y', i < 2 ? [[6400, 0], [7100, -120]] : i === 2 ? [[1700, 0], [2200, -${PITCH}]] : [[1700, 0], [2200, -${PITCH}], [3900, -${PITCH}], [4400, -${PITCH * 2}], [6400, -${PITCH * 2}], [7100, -${PITCH * 2} - 120]]);
K('#tabs', 'width', [[6500, 286], [7000, 56]]);
document.querySelectorAll('#tabs > span').forEach((s, i) => { if (i) K('#tabs > span:nth-child(' + (i + 1) + ')', 'o', [[6500, 1], [6750, 0]]); else K('#tabs > span:nth-child(1)', 'left', [[6500, 24.25], [7000, 16.5]]); });
`,
);

// ——— Flow 3: reading, listening, and the player ———
const QUEUE = [
  { img: P.river, src: "The Long Field", meta: "8 min left", title: "The slow return of the river town" },
  { img: P.sea, src: "Quanta Magazine", meta: "14 min", title: "Counting every knot up to nineteen crossings" },
  { img: P.dusk, src: "In Our Time", meta: "52 min", title: "The fall of Rome" },
  { img: P.form, src: "Field Notes", meta: "1 min", title: "Why good forms feel like nothing at all" },
  { img: P.stone, src: "George Eliot", meta: "Chapter 12", title: "Middlemarch" },
  { img: P.listen, src: "Quiet Hours", meta: "1 min", title: "Notes on listening to long-form writing" },
];
const TEXT = [
  "Nobody planned this as a revival. The council’s own documents from a decade ago describe the place in the language of managed decline, with services consolidated elsewhere and the main street left to find its own level.",
  "The first sign was the bakery. It opened in a unit that had been empty for six years, and for the first winter it sold out by eleven most mornings. The owner had moved back from Manchester with two children and a plan that fitted on a single page.",
  "Others followed, slowly and without much fuss. A framer, a bike repair shop, a room above the pub that became a place to work. None of it was remarkable on its own.",
  "What changed was the river. For years the town had turned its back on it, the houses facing the road and the water out of sight behind car parks and sheds.",
];
const reading = page(
  `
<div id="q" class="screen">
  ${QUEUE.map((it, i) => row({ id: `q${i}`, ...it, y: ROW0 + i * PITCH })).join("")}
</div>
<div id="read" class="screen" style="background:transparent">
  <div id="rbg" class="abs" style="inset:0;background:var(--bg)"></div>
  <div id="rtext" class="abs" style="left:0;top:0;width:402px">
    <div class="label abs" style="left:${col(0)}px;top:332px">The Long Field<span style="margin-left:10px">Aoife Brennan</span></div>
    <div class="display abs" style="left:${col(0)}px;top:356px;width:${span(4)}px">The slow return of the river town</div>
    <div class="body abs" style="left:${col(0)}px;top:470px;width:${span(4)}px">${TEXT.map((p) => `<p style="margin-bottom:18px">${p}</p>`).join("")}</div>
  </div>
</div>
<div id="hero" class="img" style="left:${col(0)}px;top:${ROW0}px;width:${W}px;height:${W}px;border-radius:3px;${P.river};z-index:20"></div>
<div id="back" class="glass abs" style="left:16px;top:56px;width:40px;height:40px;display:flex;align-items:center;justify-content:center;z-index:30">${ic("caretLeft", 16)}</div>
<div id="more" class="glass abs" style="right:16px;top:56px;width:40px;height:40px;display:flex;align-items:center;justify-content:center;z-index:30">${ic("dots", 18)}</div>

<!-- One glass shape: the reading bar, then the player controls, then a small pill, then the mini player. -->
<div id="bar" class="glass abs" style="left:107px;bottom:34px;width:188px;height:56px;z-index:45;overflow:hidden">
  <div id="fill" class="abs" style="left:0;top:0;bottom:0;width:0;background:var(--wash)"></div>
  <div id="idle" class="abs" style="inset:0">
    <span class="abs" style="left:28px;top:18px">${ic("list", 20)}</span>
    <span class="abs" style="left:82px;top:16px">${ic("play", 24)}</span>
    <span class="abs" style="right:28px;top:18px">${ic("lightning", 20)}</span>
  </div>
  <div id="ctl" class="abs" style="inset:0">
    <span id="cb" class="abs" style="left:34px;top:18px">${ic("skipB", 20)}</span>
    <span id="cp" class="abs" style="left:118px;top:16px">${ic("pause", 24)}</span>
    <span id="cf" class="abs" style="right:34px;top:18px">${ic("skipF", 20)}</span>
  </div>
  <div id="mini" class="abs" style="inset:0">
    <div class="img" style="left:8px;top:8px;width:36px;height:36px;border-radius:50%;${P.river}"></div>
    <div class="abs" style="left:56px;top:10px;right:56px">
      <div style="font:400 15px/1.2 Newsreader;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">The slow return of the river town</div>
      <div class="label" style="margin-top:3px">The Long Field<span style="margin-left:8px">7:52</span></div>
    </div>
    <span class="abs" style="right:18px;top:14px">${ic("pause", 24)}</span>
  </div>
</div>
${tabBar(1)}`,
  `
${tabScript(1)}
// Open the first piece: its picture grows into the page and the list falls away.
tap(500, 200, ${ROW0 + 30});
K('#hero', 'left', [[600, ${col(0)}], [1150, 0], [7000, 0], [7550, ${col(0)}]]);
K('#hero', 'top', [[600, ${ROW0}], [1150, 0], [5000, 0], [5900, -260, 'io'], [7000, -260], [7550, ${ROW0}]]);
K('#hero', 'width', [[600, ${W}], [1150, 402], [7000, 402], [7550, ${W}]]);
K('#hero', 'height', [[600, ${W}], [1150, 300], [7000, 300], [7550, ${W}]]);
K('#hero', 'borderRadius', [[600, 3], [1150, 0], [7000, 0], [7550, 3]]);
K('#read', 'o', [[0, 0], [650, 0], [1050, 1], [7000, 1], [7250, 0, 'out']]);
K('#rtext', 'y', [[0, 24], [700, 24], [1250, 0], [5000, 0], [5900, -260, 'io'], [7000, -260]]);
K('#back', 'o', [[0, 0], [900, 0], [1300, 1], [7000, 1], [7200, 0]]);
K('#more', 'o', [[0, 0], [900, 0], [1300, 1], [7000, 1], [7200, 0]]);
for (const s of ['#tabs', '#search']) { K(s, 'y', [[600, 0], [1000, 110], [7200, 110], [7800, 0], [8600, 0], [9200, 0]]); }
// A tap in the middle of the page shows the reading bar: contents, listen, speed read.
tap(2300, 201, 600);
K('#bar', 'o', [[0, 0], [2400, 0], [2750, 1]]);
K('#bar', 'y', [[0, 14], [2400, 14], [2850, 0]]);
// Listen: the same glass widens into the player's controls.
tap(3500, 201, 874 - 34 - 28);
K('#bar', 'width', [[3600, 188], [4100, 268], [5100, 268], [5800, 116], [7000, 116], [7650, 370], [8600, 370], [9200, 226]]);
K('#bar', 'left', [[3600, 107], [4100, 67], [5100, 67], [5800, 143], [7000, 143], [7650, 16], [8600, 16], [9200, 88]]);
K('#bar', 'height', [[5100, 56], [5800, 44], [7000, 44], [7650, 52], [8600, 52], [9200, 52]]);
K('#bar', 'bottom', [[5100, 34], [5800, 34], [7000, 34], [7650, 92], [8600, 92], [9200, 26]]);
K('#idle', 'o', [[3600, 1], [3800, 0]]);
K('#ctl', 'o', [[0, 0], [3750, 0], [4050, 1], [7000, 1], [7200, 0]]);
// Scrolling on: the controls draw in to a small pill.
drag(5000, 5800, 220, 640, 220, 380);
K('#cb', 'o', [[5100, 1], [5400, 0]]); K('#cf', 'o', [[5100, 1], [5400, 0]]);
K('#cp', 'left', [[5100, 118], [5800, 46]]); K('#cp', 'top', [[5100, 16], [5800, 10]]);
K('#fill', 'width', [[3700, 0], [9500, 150, 'lin']]);
// Back to the Queue: the pill becomes the mini player above the tab bar.
tap(6800, 36, 76);
K('#mini', 'o', [[0, 0], [7150, 0], [7500, 1]]);
// Scrolling the Queue: the tab bar draws in, and the player moves in beside it.
drag(8500, 9100, 220, 620, 220, 400);
for (let i = 0; i < 6; i++) K('#q' + i, 'y', [[8500, 0], [9200, -140]]);
K('#tabs', 'width', [[8600, 286], [9200, 56]]);
document.querySelectorAll('#tabs > span').forEach((s, i) => { if (i !== 1) K('#tabs > span:nth-child(' + (i + 1) + ')', 'o', [[8600, 1], [8850, 0]]); else K('#tabs > span:nth-child(2)', 'left', [[8600, 95.75], [9200, 16.5]]); });
`,
);

const FLOWS = [
  { name: "onboarding", html: onboarding, ms: 10000, stills: { "1-interests": 3700, "2-follow": 7500, "3-inbox": 9900 } },
  { name: "inbox", html: inbox, ms: 7800, stills: { "3b-inbox-swipe": 1250 } },
  { name: "reading", html: reading, ms: 10200, stills: { "4-queue": 0, "5-reading": 3100, "6-listening": 4600, "7-player": 8150 } },
];

const only = process.argv.includes("--stills");
mkdirSync(path.join(here, "frames"), { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 });
for (const flow of FLOWS) {
  const file = path.join(here, `${flow.name}.html`);
  writeFileSync(file, flow.html);
  await tab.goto(`file://${file}`);
  await tab.evaluate(() => document.fonts.ready);
  for (const [still, t] of Object.entries(flow.stills)) {
    await tab.evaluate((t) => window.seek(t), t);
    await tab.screenshot({ path: path.join(here, `${still}.png`) });
  }
  if (only) continue;
  const dir = path.join(here, "frames", flow.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let n = 0;
  for (let t = 0; t <= flow.ms; t += 1000 / 30) {
    await tab.evaluate((t) => window.seek(t), t);
    await tab.screenshot({ path: path.join(dir, `${String(n++).padStart(4, "0")}.jpg`), type: "jpeg", quality: 92 });
  }
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", path.join(dir, "%04d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(here, `${flow.name}.mp4`)]);
  console.log(`${flow.name}.mp4`);
}
rmSync(path.join(here, "frames"), { recursive: true, force: true });
await browser.close();
