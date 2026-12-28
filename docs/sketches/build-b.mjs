// Sketches, direction B: the same grid, type and interactions as build.mjs, with colour.
// Every piece and source has its own solid colour, like a book cover, on a light neutral page.
// Run from the repository root: node docs/sketches/build-b.mjs   (needs ffmpeg for the videos)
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

// The grid: 4 columns, 20pt margins, 12pt gutters.
const M = 20, G = 12, W = 81.5;
const col = (c) => M + c * (W + G); // left edge of column c (0–3)
const span = (n) => n * W + (n - 1) * G; // width of n columns

const css = `
@font-face { font-family: Geist; src: url(${font("geist/files/geist-latin-wght-normal.woff2")}); font-weight: 100 900; }
@font-face { font-family: Newsreader; src: url(${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}); font-weight: 200 800; }
/* Traditional Japanese colours: shironeri (white silk), sumi (ink), nibi (dull grey), shironezumi (white mouse). */
:root { --bg:#fcfaf2; --ink:#1c1c1c; --ink-2:#828279; --ink-3:#c9c7bd; --wash:rgb(28 28 28/.05); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 402px; height: 874px; overflow: hidden; }
body { background: var(--bg); color: var(--ink); font: 13px/1.4 Geist, system-ui; -webkit-font-smoothing: antialiased; position: relative; }
.abs { position: absolute; }
.ic { display: inline-flex; flex: none; }
.ic svg { display: block; }
/* Three type styles, and the reading text. */
.label { font: 400 12px/1.3 Geist; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.title { font: 400 18px/1.28 Newsreader; letter-spacing: -.005em; font-optical-sizing: auto; }
.display { font: 350 31px/1.12 Newsreader; letter-spacing: -.018em; font-optical-sizing: auto; }
.body { font: 400 19px/1.62 Newsreader; font-optical-sizing: auto; }
/* Glass: only on controls that float. */
.glass { border-radius: 999px; background: rgb(250 249 246 / .72); backdrop-filter: blur(24px) saturate(140%);
  box-shadow: inset 0 0 0 .5px rgb(255 255 255 / .9), 0 0 0 .5px rgb(0 0 0 / .05); }
.screen { position: absolute; inset: 0; background: var(--bg); overflow: hidden; }
.img { position: absolute; overflow: hidden; }
.finger { position: absolute; width: 38px; height: 38px; margin: -19px 0 0 -19px; border-radius: 50%; background: rgb(27 26 24 / .16); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .5); opacity: 0; z-index: 100; pointer-events: none; }
.status { position: absolute; top: 0; left: 0; right: 0; height: 54px; display: flex; align-items: center; justify-content: space-between; padding: 6px 34px 0 46px; font: 600 16px Geist; z-index: 90; }
.island { position: absolute; top: 11px; left: 50%; transform: translateX(-50%); width: 124px; height: 36px; border-radius: 20px; background: #000; z-index: 95; }
.home { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); width: 140px; height: 5px; border-radius: 3px; background: var(--ink); z-index: 95; }
`;

const statusBar = `<div class="island"></div><div class="status"><span>9:41</span><span style="display:flex;gap:6px;align-items:center">
<svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg>
<span style="display:inline-block;width:25px;height:12px;border-radius:4px;border:1px solid currentColor;position:relative;opacity:.9"><i style="position:absolute;inset:1.5px;border-radius:2px;background:currentColor"></i></span></span></div>`;

/** Flat, muted stand-ins for pictures. */
const photo = (a, b) => `background: ${b};`;
const P = {
  river: photo(0, "#888e7e"), // rikyū-nezumi
  form: photo(0, "#c1a57e"), // kōiro
  listen: photo(0, "#6c848d"), // ai-nezumi
  field: photo(0, "#9ba88d"), // ao-shirotsurubami
  clay: photo(0, "#a35e47"), // kakishibu
  dusk: photo(0, "#9e8b8e"), // hatoba-nezumi
  stone: photo(0, "#bdc0ba"), // shiro-nezumi
  sea: photo(0, "#86a697"), // sabi-seiji
};

// Timeline, evaluated in the page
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
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}${cssB}</style></head><body>${statusBar}${body}<div class="home"></div>
<script>${runtime}\n${script}\nseek(0);</script></body></html>`;
}

// Shared parts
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

// Direction B: a light neutral page, and colour that belongs to each piece and source.
const cssB = `
:root { --bg:#f2f1ed; --ink:#161616; --ink-2:#7d7b76; --ink-3:#c7c5bf; --tile:#e5e3de; --wash:rgb(22 22 22/.06); }
.glass { background: rgb(246 245 242 / .74); }
.num { font: 400 11px/1 Geist; font-variant-numeric: tabular-nums; opacity: .7; }
`;

// Japanese colours with some life in them, each with the ink that reads on it.
const C = {
  shu: ["#e8452c", "#fff"], // vermilion
  yamabuki: ["#f5b400", "#161616"], // kerria yellow
  ruri: ["#2149a8", "#fff"], // lapis
  sakura: ["#f3b6c4", "#161616"], // cherry blossom
  moegi: ["#9cc54a", "#161616"], // young leaf
  fuji: ["#9b8bd4", "#161616"], // wisteria
  mizu: ["#87c6e3", "#161616"], // water
  kogecha: ["#5b3a2b", "#fff"], // scorched tea
  matsuba: ["#2d6e4f", "#fff"], // pine needle
  kaki: ["#f08a4b", "#161616"], // persimmon
};
const CS = Object.values(C);
const fill = ([bg, fg]) => `background:${bg};color:${fg};`;

/** A list row: a block of the piece's colour in the first column, the words in the other three. */
const R_H = 64, ROW0 = 108, PITCH = 84;
function row({ id, c, n, src, meta, title, y }) {
  return `<div id="${id}" class="abs" style="left:0;top:${y}px;width:402px;height:${R_H}px">
  <div class="abs" style="left:${col(0)}px;top:0;width:${W}px;height:${R_H}px;border-radius:3px;${fill(c)}"><span class="num abs" style="left:8px;top:8px">${n}</span></div>
  <div class="abs" style="left:${col(1)}px;top:0;width:${span(3)}px">
    <div class="label">${src}${meta ? `<span style="margin-left:10px">${meta}</span>` : ""}</div>
    <div class="title" style="margin-top:5px">${title}</div>
  </div>
</div>`;
}

// Flow 1: choosing interests and sources
const INTERESTS = ["AI", "Architecture", "Art", "Books", "Business", "Cities", "Climate", "Cooking", "Culture", "Design", "Economics", "Fiction", "Film and TV", "Football", "Health", "History", "Ireland", "Mathematics", "Music", "Nature", "News", "Philosophy", "Politics", "Programming", "Psychology", "Science", "Space", "Sport", "Technology", "Travel"];
const PICKS = [["History", 900], ["Science", 1450], ["Cities", 1950], ["Football", 2450], ["Philosophy", 2950], ["Design", 3350]];
const TW = (402 - 2 * M - 2 * 8) / 3, TH = 50, TP = 58, T0 = 124; // three tiles to a row
const SOURCES = [
  ["Writers", [["Adam Mastroianni", C.kaki, 1], ["Erik Hoel", C.fuji, 1], ["Bartosz Ciechanowski", C.mizu, 1], ["John Baez", C.moegi, 1]]],
  ["Sites", [["Quanta Magazine", C.ruri, 0], ["The Public Domain Review", C.yamabuki, 0], ["Asterisk", C.shu, 0], ["Knowable Magazine", C.matsuba, 0]]],
  ["Podcasts", [["In Our Time", C.kogecha, 0], ["The Rest Is History", C.sakura, 0], ["The Infinite Monkey Cage", C.moegi, 0], ["Football Daily", C.shu, 0]]],
  ["Channels", [["Fall of Civilizations", C.fuji, 1], ["Gresham College", C.matsuba, 1], ["Veritasium", C.yamabuki, 1], ["Sixty Symbols", C.mizu, 1]]],
];
const S0 = 128, SP = 146;
const FOLLOWS = [[0, 0, 5300], [1, 0, 5750], [2, 0, 6150], [0, 1, 6550], [0, 2, 6950]];
const INBOX = [
  { c: C.shu, src: "The Long Field", meta: "2 min", title: "The slow return of the river town" },
  { c: C.kogecha, src: "In Our Time", meta: "52 min", title: "The fall of Rome" },
  { c: C.yamabuki, src: "Field Notes", meta: "1 min", title: "Why good forms feel like nothing at all" },
  { c: C.ruri, src: "Quanta Magazine", meta: "14 min", title: "Counting every knot up to nineteen crossings" },
  { c: C.fuji, src: "Fall of Civilizations", meta: "1 hr", title: "The Bronze Age collapse" },
  { c: C.moegi, src: "Quiet Hours", meta: "1 min", title: "Notes on listening to long-form writing" },
  { c: C.sakura, src: "Asterisk", meta: "18 min", title: "What a city remembers" },
  { c: C.matsuba, src: "Gresham College", meta: "58 min", title: "A short history of the map" },
].map((it, i) => ({ ...it, n: String(i + 1).padStart(2, "0") }));

const onboarding = page(
  `
<div id="s1" class="screen">
  <div class="label abs" style="left:${M}px;top:94px">Interests</div>
  ${INTERESTS.map((t, i) => {
    const x = M + (i % 3) * (TW + 8), y = T0 + Math.floor(i / 3) * TP, c = CS[i % CS.length];
    return `<div class="abs tile" data-t="${t}" style="left:${x}px;top:${y}px;width:${TW}px;height:${TH}px;border-radius:3px;background:var(--tile);overflow:hidden">
      <div class="abs on" style="inset:0;${fill(c)}"></div>
      <div class="abs" style="left:10px;top:9px;font:400 13px/1 Geist;color:var(--ink)">${t}</div>
      <div class="abs on" style="left:10px;top:9px;font:400 13px/1 Geist;color:${c[1]}">${t}</div>
      <span class="num abs" style="right:9px;bottom:8px;color:var(--ink-2)">${String(i + 1).padStart(2, "0")}</span>
    </div>`;
  }).join("")}
</div>
<div id="s2" class="screen">
  <div class="label abs" style="left:${M}px;top:94px">Follow</div>
  ${SOURCES.map(([h, list], r) => `
    <div class="label abs" style="left:${col(0)}px;top:${S0 - 6 + r * SP}px;color:var(--ink)">${h}</div>
    ${list.map(([n, c, round], k) => `
      <div class="abs" style="left:${col(k)}px;top:${S0 + 14 + r * SP}px;width:${W}px;height:${W}px;border-radius:${round ? "50%" : "3px"};${fill(c)};display:flex;align-items:center;justify-content:center;font:400 30px/1 Newsreader">${n[0]}</div>
      <div class="abs chk" id="chk-${k}-${r}" style="left:${col(k) + W - 22}px;top:${S0 + 14 + r * SP + W - 22}px;width:22px;height:22px;border-radius:50%;background:var(--ink);color:var(--bg);display:flex;align-items:center;justify-content:center;z-index:3;box-shadow:0 0 0 2px var(--bg)">${ic("check", 12)}</div>
      <div class="abs" style="left:${col(k)}px;top:${S0 + 14 + W + 6 + r * SP}px;width:${W}px;font:400 11.5px/1.3 Geist;color:var(--ink)">${n}</div>`).join("")}`).join("")}
</div>
<div id="s3" class="screen">
  ${INBOX.map((it, i) => row({ id: `in${i}`, ...it, y: ROW0 + i * PITCH })).join("")}
</div>
<div id="next" class="abs" style="right:${M}px;bottom:40px;width:56px;height:56px;border-radius:50%;background:var(--ink);color:var(--bg);display:flex;align-items:center;justify-content:center;z-index:50">${ic("arrowRight", 20)}</div>
${tabBar(0)}`,
  `
${tabScript(0)}
const picks = ${JSON.stringify(PICKS)};
document.querySelectorAll('.tile').forEach((w) => { const p = picks.find(([t]) => t === w.dataset.t); const sel = '.tile[data-t="' + w.dataset.t + '"]';
  K(sel + ' .on', 'o', p ? [[0, 0], [p[1], 0], [p[1] + 220, 1, 'out']] : [[0, 0]]);
  if (p) { K(sel, 's', [[0, 1], [p[1] - 60, 1], [p[1] + 60, .95], [p[1] + 380, 1]]); const r = w.getBoundingClientRect(); tap(p[1], r.left + r.width / 2, r.top + r.height / 2); } });
K('#next', 'o', [[0, 0], [1000, 0], [1300, 1]]); K('#next', 's', [[0, .6], [1000, .6], [1350, 1]]);
tap(3900, 402 - ${M} - 28, 874 - 40 - 28);
K('#s1', 'x', [[4000, 0], [4550, -120]]); K('#s1', 'o', [[4000, 1], [4450, 0, 'out']]);
K('#s2', 'x', [[4000, 402], [4550, 0]]);
const follows = ${JSON.stringify(FOLLOWS)};
document.querySelectorAll('.chk').forEach((c) => { const [, cc, rr] = c.id.split('-').map(Number); const f = follows.find(([a, b]) => a === cc && b === rr);
  K('#' + c.id, 'o', f ? [[0, 0], [f[2], 0], [f[2] + 120, 1]] : [[0, 0]]); K('#' + c.id, 's', f ? [[0, .4], [f[2], .4], [f[2] + 320, 1]] : [[0, .4]]);
  if (f) tap(f[2], ${col(0)} + cc * ${W + G} + ${W / 2}, ${S0 + 14} + rr * ${SP} + ${W / 2}); });
tap(7700, 402 - ${M} - 28, 874 - 40 - 28);
K('#s2', 'o', [[7800, 1], [8200, 0, 'out']]); K('#next', 'o', [[1300, 1], [7800, 1], [8100, 0]]);
K('#s3', 'o', [[0, 0], [7950, 0], [7960, 1]]);
document.querySelectorAll('#s3 > div').forEach((r, i) => { K('#' + r.id, 'o', [[0, 0], [8050 + i * 70, 0], [8550 + i * 70, 1, 'out']]); K('#' + r.id, 'y', [[0, 12], [8050 + i * 70, 12], [8650 + i * 70, 0]]); });
for (const s of ['#tabs', '#search']) { K(s, 'o', [[0, 0], [8400, 0], [8900, 1]]); K(s, 'y', [[0, 20], [8400, 20], [9000, 0]]); }
`,
);

// Flow 2: the Inbox. Swipe right to keep, left to let go; the colour of the piece comes through.
const inbox = page(
  `
<div id="s" class="screen">
  ${INBOX.map((it, i) => `
  <div id="uq${i}" class="abs" style="left:0;top:${ROW0 + i * PITCH - 10}px;width:402px;height:${R_H + 20}px;${fill(it.c)};opacity:0"><div class="abs" style="left:${M}px;top:${R_H / 2 + 2}px;font:400 13px Geist">Queue</div></div>
  <div id="un${i}" class="abs" style="left:0;top:${ROW0 + i * PITCH - 10}px;width:402px;height:${R_H + 20}px;background:var(--ink);color:var(--bg);opacity:0"><div class="abs" style="right:${M}px;top:${R_H / 2 + 2}px;font:400 13px Geist">Not for me</div></div>
  ${row({ id: `r${i}`, ...it, y: ROW0 + i * PITCH })}`).join("")}
</div>
<div id="toast" class="glass abs" style="left:50%;margin-left:-92px;width:184px;bottom:96px;height:40px;display:flex;align-items:center;justify-content:center;gap:14px;z-index:45;font:400 13px Geist">Not for me.<span style="color:var(--ink-2)">Undo</span></div>
${tabBar(0)}`,
  `
${tabScript(0)}
document.querySelectorAll('#s > div[id^="r"]').forEach((r) => (r.style.background = 'var(--bg)'));
const y = (i) => ${ROW0} + i * ${PITCH} + 30, P = ${PITCH};
drag(700, 1400, 120, y(1), 330, y(1));
K('#r1', 'x', [[700, 0], [1400, 210, 'io'], [1700, 420, 'out']]);
K('#uq1', 'o', [[700, 0], [950, 1], [1700, 1], [1850, 0]]);
for (let i = 2; i < 8; i++) for (const p of ['#r', '#uq', '#un']) K(p + i, 'y', [[1700, 0], [2150, -P]]);
drag(3000, 3600, 330, y(1), 140, y(1));
K('#r2', 'x', [[3000, 0], [3600, -190, 'io'], [3900, -420, 'out']]);
K('#un2', 'o', [[3000, 0], [3250, 1], [3900, 1], [4050, 0]]);
for (let i = 3; i < 8; i++) for (const p of ['#r', '#uq', '#un']) K(p + i, 'y', [[1700, 0], [2150, -P], [3900, -P], [4350, -2 * P], [6400, -2 * P], [7100, -2 * P - 120]]);
K('#r0', 'y', [[6400, 0], [7100, -120]]);
K('#toast', 'o', [[0, 0], [3900, 0], [4150, 1], [6000, 1], [6300, 0]]); K('#toast', 'y', [[0, 12], [3900, 12], [4250, 0]]);
drag(6400, 7000, 200, 600, 200, 380);
K('#tabs', 'width', [[6500, 286], [7000, 56]]);
document.querySelectorAll('#tabs > span').forEach((s, i) => { if (i) K('#tabs > span:nth-child(' + (i + 1) + ')', 'o', [[6500, 1], [6750, 0]]); else K('#tabs > span:nth-child(1)', 'left', [[6500, 24.25], [7000, 16.5]]); });
`,
);

// Flow 3: the Queue as covers; a cover opens into the page, and listening.
const QUEUE = [
  { c: C.shu, src: "The Long Field", meta: "8 min left", title: "The slow return of the river town" },
  { c: C.ruri, src: "Quanta Magazine", meta: "14 min", title: "Counting every knot" },
  { c: C.yamabuki, src: "George Eliot", meta: "Chapter 12", title: "Middlemarch" },
  { c: C.kogecha, src: "In Our Time", meta: "52 min", title: "The fall of Rome" },
  { c: C.sakura, src: "Field Notes", meta: "1 min", title: "Why good forms feel like nothing at all" },
  { c: C.matsuba, src: "Quiet Hours", meta: "1 min", title: "Notes on listening" },
];
const CW = span(2), CH = 206, CP = CH + G, C0 = 104;
const cover = (it, i) => {
  const x = i % 2 ? col(2) : col(0), y = C0 + Math.floor(i / 2) * CP;
  return `<div id="c${i}" class="abs" style="left:${x}px;top:${y}px;width:${CW}px;height:${CH}px;border-radius:3px;${fill(it.c)};overflow:hidden">
    <div id="ct${i}" class="abs" style="left:12px;top:12px;width:140px;font:400 20px/1.15 Newsreader;letter-spacing:-.01em;transform-origin:0 0">${it.title}</div>
    <div id="cs${i}" class="abs" style="left:12px;top:${CH - 26}px;font:400 12px/1 Geist">${it.src}</div>
    <div id="cm${i}" class="abs" style="right:12px;top:${CH - 26}px;font:400 12px/1 Geist;opacity:.75">${it.meta}</div>
  </div>`;
};
const TEXT = [
  "Nobody planned this as a revival. The council’s own documents from a decade ago describe the place in the language of managed decline, with services consolidated elsewhere and the main street left to find its own level.",
  "The first sign was the bakery. It opened in a unit that had been empty for six years, and for the first winter it sold out by eleven most mornings. The owner had moved back from Manchester with two children and a plan that fitted on a single page.",
  "Others followed, slowly and without much fuss. A framer, a bike repair shop, a room above the pub that became a place to work. None of it was remarkable on its own.",
  "What changed was the river. For years the town had turned its back on it, the houses facing the road and the water out of sight behind car parks and sheds.",
];
const HERO = 340;
const reading = page(
  `
<div id="q" class="screen">${QUEUE.map(cover).join("")}</div>
<div id="read" class="screen" style="background:transparent">
  <div class="abs" style="inset:0;background:var(--bg)"></div>
  <div id="rtext" class="abs" style="left:0;top:0;width:402px">
    <div class="label abs" style="left:${M}px;top:${HERO + 22}px">Aoife Brennan<span style="margin-left:10px">8 min left</span></div>
    <div class="body abs" style="left:${M}px;top:${HERO + 52}px;width:${402 - 2 * M}px">${TEXT.map((p) => `<p style="margin-bottom:16px">${p}</p>`).join("")}</div>
  </div>
</div>
<div id="back" class="glass abs" style="left:16px;top:56px;width:40px;height:40px;display:flex;align-items:center;justify-content:center;z-index:30">${ic("caretLeft", 16)}</div>
<div id="more" class="glass abs" style="right:16px;top:56px;width:40px;height:40px;display:flex;align-items:center;justify-content:center;z-index:30">${ic("dots", 18)}</div>
<div id="bar" class="glass abs" style="left:107px;bottom:34px;width:188px;height:56px;z-index:45;overflow:hidden">
  <div id="fill" class="abs" style="left:0;top:0;bottom:0;width:0;background:${C.shu[0]};opacity:.16"></div>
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
    <div class="abs" style="left:8px;top:8px;width:36px;height:36px;border-radius:3px;background:${C.shu[0]}"></div>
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
document.getElementById('c0').style.zIndex = 20;
tap(500, ${col(0) + CW / 2}, ${C0 + CH / 2});
// The cover grows into the top of the page; its title grows with it.
const T = (a, b) => [[600, a], [1150, b], [5000, b], [5900, b, 'io'], [7000, b], [7550, a]];
K('#c0', 'left', T(${col(0)}, 0)); K('#c0', 'width', T(${CW}, 402)); K('#c0', 'borderRadius', T(3, 0));
K('#c0', 'top', [[600, ${C0}], [1150, 0], [5000, 0], [5900, -260, 'io'], [7000, -260], [7550, ${C0}]]);
K('#c0', 'height', T(${CH}, ${HERO}));
K('#ct0', 'left', T(12, ${M})); K('#ct0', 'top', T(12, 128)); K('#ct0', 's', T(1, 1.62));
K('#cs0', 'left', T(12, ${M})); K('#cs0', 'top', T(${CH - 26}, ${HERO - 34}));
K('#cm0', 'o', T(.75, 0));
K('#read', 'o', [[0, 0], [650, 0], [1050, 1], [7000, 1], [7250, 0, 'out']]);
K('#rtext', 'y', [[0, 24], [700, 24], [1250, 0], [5000, 0], [5900, -260, 'io'], [7000, -260]]);
for (const s of ['#back', '#more']) K(s, 'o', [[0, 0], [900, 0], [1300, 1], [7000, 1], [7200, 0]]);
for (const s of ['#tabs', '#search']) K(s, 'y', [[600, 0], [1000, 110], [7200, 110], [7800, 0]]);
tap(2300, 201, 640);
K('#bar', 'o', [[0, 0], [2400, 0], [2750, 1]]); K('#bar', 'y', [[0, 14], [2400, 14], [2850, 0]]);
tap(3500, 201, 874 - 34 - 28);
K('#bar', 'width', [[3600, 188], [4100, 268], [5100, 268], [5800, 116], [7000, 116], [7650, 370], [8600, 370], [9200, 226]]);
K('#bar', 'left', [[3600, 107], [4100, 67], [5100, 67], [5800, 143], [7000, 143], [7650, 16], [8600, 16], [9200, 88]]);
K('#bar', 'height', [[5100, 56], [5800, 44], [7000, 44], [7650, 52]]);
K('#bar', 'bottom', [[5100, 34], [5800, 34], [7000, 34], [7650, 92], [8600, 92], [9200, 26]]);
K('#idle', 'o', [[3600, 1], [3800, 0]]);
K('#ctl', 'o', [[0, 0], [3750, 0], [4050, 1], [7000, 1], [7200, 0]]);
drag(5000, 5800, 220, 660, 220, 400);
K('#cb', 'o', [[5100, 1], [5400, 0]]); K('#cf', 'o', [[5100, 1], [5400, 0]]);
K('#cp', 'left', [[5100, 118], [5800, 46]]); K('#cp', 'top', [[5100, 16], [5800, 10]]);
K('#fill', 'width', [[3700, 0], [9500, 150, 'lin']]);
tap(6800, 36, 76);
K('#mini', 'o', [[0, 0], [7150, 0], [7500, 1]]);
drag(8500, 9100, 220, 620, 220, 400);
for (let i = 0; i < 6; i++) K('#c' + i, 'y', [[8500, 0], [9200, -150]]);
K('#tabs', 'width', [[8600, 286], [9200, 56]]);
document.querySelectorAll('#tabs > span').forEach((s, i) => { if (i !== 1) K('#tabs > span:nth-child(' + (i + 1) + ')', 'o', [[8600, 1], [8850, 0]]); else K('#tabs > span:nth-child(2)', 'left', [[8600, 95.75], [9200, 16.5]]); });
`,
);

const FLOWS = [
  { name: "b-onboarding", html: onboarding, ms: 9800, stills: { "b1-interests": 3700, "b2-follow": 7400, "b3-inbox": 9700 } },
  { name: "b-inbox", html: inbox, ms: 7800, stills: { "b3b-inbox-swipe": 1250 } },
  { name: "b-reading", html: reading, ms: 10200, stills: { "b4-queue": 0, "b5-reading": 3100, "b6-listening": 4600, "b7-player": 8150 } },
];

const only = process.argv.includes("--stills");
const frames = path.join(here, "frames-b");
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
  const dir = path.join(frames, flow.name);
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
rmSync(frames, { recursive: true, force: true });
await browser.close();
