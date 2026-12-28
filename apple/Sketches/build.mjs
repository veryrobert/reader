// Draws the native app's sketches as phone-sized PNGs (iPhone 17 Pro, 402 × 874 points, at 2×).
// Glass is imitated with backdrop blur, so these show layout and hierarchy, not Apple's exact material.
// Run from the repository root: node apple/Sketches/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, "../..");
const I = JSON.parse(readFileSync(path.join(here, "icons.json"), "utf8"));
const icon = (name, size = 20, cls = "") => `<span class="ic ${cls}" style="width:${size}px;height:${size}px">${I[name]}</span>`;
const font = (p) => `file://${root}/node_modules/@fontsource-variable/${p}`;

const css = `
@font-face { font-family: Geist; src: url(${font("geist/files/geist-latin-wght-normal.woff2")}); font-weight: 100 900; }
@font-face { font-family: Newsreader; src: url(${font("newsreader/files/newsreader-latin-opsz-normal.woff2")}); font-weight: 200 800; }
@font-face { font-family: Newsreader; font-style: italic; src: url(${font("newsreader/files/newsreader-latin-opsz-italic.woff2")}); font-weight: 200 800; }
:root { --bg:#ffffff; --surface:#fff; --sunk:#f0f0f2; --ink:#1d1d1f; --ink-2:#6e6e73; --ink-3:#8e8e93; --line:rgb(60 60 67/.12); --tint:#2f6fdf; --tint-bg:rgb(47 111 223/.1); }
.dark { --bg:#000; --surface:#1c1c1e; --sunk:#2c2c2e; --ink:#f5f5f7; --ink-2:#98989d; --ink-3:#6e6e73; --line:rgb(84 84 88/.4); --tint:#5b9bff; --tint-bg:rgb(91 155 255/.16); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 402px; height: 874px; overflow: hidden; }
body { background: var(--bg); color: var(--ink); font: 15px/1.4 Geist, system-ui; -webkit-font-smoothing: antialiased; position: relative; }
.serif { font-family: inherit; }
.read { font-family: Newsreader, Georgia, serif; font-optical-sizing: auto; }
.ic { display: inline-flex; flex: none; }
.ic svg { display: block; }
.status { position: absolute; top: 0; left: 0; right: 0; height: 54px; display: flex; align-items: center; justify-content: space-between; padding: 6px 34px 0 46px; font-weight: 600; font-size: 16px; z-index: 50; }
.island { position: absolute; top: 11px; left: 50%; transform: translateX(-50%); width: 124px; height: 36px; border-radius: 20px; background: #000; z-index: 60; }
.bars { display: flex; gap: 6px; align-items: center; }
.bars i { display: block; background: currentColor; border-radius: 2px; }
.home { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); width: 140px; height: 5px; border-radius: 3px; background: var(--ink); z-index: 60; }
.glass { position: absolute; border-radius: 999px; background: rgb(255 255 255 / .55);
  backdrop-filter: blur(16px) saturate(160%);
  box-shadow: inset 0 0 0 .5px rgb(0 0 0 / .08), inset 0 1px 0 rgb(255 255 255 / .8), 0 2px 12px rgb(0 0 0 / .06); }
.dark .glass { background: rgb(60 60 58 / .38); box-shadow: inset 0 1px 1px rgb(255 255 255 / .22), inset 0 -1px 1px rgb(255 255 255 / .06), inset 0 0 0 .5px rgb(255 255 255 / .10), 0 8px 28px rgb(0 0 0 / .45); }
.round { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; }
.pill { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; height: 36px; padding: 0 14px; font-size: 15px; font-weight: 500; }
.out { background: var(--sunk); color: var(--ink); }
.inv { background: var(--tint-bg); color: var(--tint); }
.cta { background: var(--tint); color: #fff; }
.t26 { font-size: 28px; line-height: 1.15; letter-spacing: -.02em; font-weight: 650; }
.t23 { font-size: 23px; line-height: 1.2; font-weight: 500; }
.t19 { font-size: 16px; line-height: 1.3; font-weight: 600; letter-spacing: -.01em; }
.m13 { font-size: 13px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.s14 { font-size: 14px; color: var(--ink-2); }
.tabbar { left: 16px; right: 86px; bottom: 21px; height: 62px; display: flex; align-items: center; justify-content: space-around; padding: 0 6px; }
.tab { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 10px; font-weight: 500; color: var(--ink); height: 52px; justify-content: center; border-radius: 999px; }
.tab.on { color: var(--tint); }
.dark .tab.on { color: var(--tint); }
.searchtab { right: 16px; bottom: 21px; width: 62px; height: 62px; display: flex; align-items: center; justify-content: center; }
.art { border-radius: 12px; flex: none; }
.row { display: flex; gap: 14px; padding: 16px 20px; border-bottom: 1px solid var(--line); }
.clamp2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
`;

function statusBar(dark) {
  return `<div class="island"></div><div class="status"><span>9:41</span><span class="bars">
  <i style="width:3px;height:5px"></i><i style="width:3px;height:7px;margin-left:-3px"></i><i style="width:3px;height:9px;margin-left:-3px"></i><i style="width:3px;height:11px;margin-left:-3px"></i>
  <svg width="17" height="12" viewBox="0 0 17 12"><path d="M8.5 2.5c2.4 0 4.6.9 6.2 2.5l1.2-1.2C14 1.9 11.4.8 8.5.8S3 1.9 1.1 3.8L2.3 5c1.6-1.6 3.8-2.5 6.2-2.5zm0 3.4c1.5 0 2.8.6 3.8 1.5l1.2-1.2c-1.3-1.3-3.1-2-5-2s-3.7.7-5 2l1.2 1.2c1-.9 2.3-1.5 3.8-1.5zm0 3.4c.6 0 1.1.2 1.5.6L8.5 11.4 7 9.9c.4-.4.9-.6 1.5-.6z" fill="currentColor"/></svg>
  <span style="display:inline-block;width:25px;height:12px;border-radius:4px;border:1px solid currentColor;opacity:.9;position:relative"><i style="position:absolute;inset:1.5px;width:auto;border-radius:2px"></i></span></span></div>`;
}

function page(body, { dark = false } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body class="${dark ? "dark" : ""}">${statusBar(dark)}${body}<div class="home"></div></body></html>`;
}

function tabBar(active) {
  const tabs = [
    ["Inbox", "tray"],
    ["Queue", "queue"],
    ["Library", "books"],
    ["Discover", "compass"],
  ];
  return `<div class="glass tabbar">${tabs
    .map(([label, ic]) => `<div class="tab ${label === active ? "on" : ""}">${icon(ic, 23)}<span>${label}</span></div>`)
    .join("")}</div><div class="glass searchtab">${icon("search", 23)}</div>`;
}

/** A soft stand-in for a picture or artwork. */
const g0 = (a, b, c = a) => `background: radial-gradient(120% 90% at 20% 15%, ${a}, transparent 60%), radial-gradient(100% 100% at 90% 90%, ${c}, transparent 70%), ${b};`;
const g = (a, b, c) => g0(a, b, c) + 'filter:saturate(.75) brightness(1.08);';
const ART = {
  rome: g("#e6b17e", "#7b3b26", "#3d1c12"),
  sea: g("#9fd3e6", "#245f86", "#0f2f4a"),
  forest: g("#c4d99a", "#3e6b3a", "#1e3a22"),
  paper: g("#f2e6c9", "#c9a96b", "#8a6a3b"),
  violet: g("#d7c4f2", "#5a3f8c", "#2a1d47"),
  pitch: g("#a5e0a0", "#2f7d3a", "#174a20"),
  night: g("#ffd48a", "#1d2b4f", "#0b1226"),
  rose: g("#f4c2c2", "#a2475a", "#4d1f2a"),
};

// ——— Onboarding: interests ———
const INTERESTS = [
  ["AI", 0], ["Technology", 0], ["Programming", 0], ["Science", 1], ["Space", 0], ["Mathematics", 0],
  ["Health", 0], ["Psychology", 0], ["Philosophy", 1], ["History", 1], ["Politics", 0], ["News", 0],
  ["Economics", 0], ["Business", 0], ["Climate", 0], ["Cities", 1], ["Design", 0], ["Architecture", 0],
  ["Art", 0], ["Books", 0], ["Fiction", 0], ["Film and TV", 0], ["Music", 0], ["Cooking", 0],
  ["Travel", 0], ["Football", 1], ["Sport", 0], ["Culture", 0], ["Ireland", 0], ["Nature", 0],
];
const onboardingInterests = page(`
<div style="position:absolute;top:62px;left:20px;right:20px">
  <div style="display:flex;justify-content:space-between;align-items:center;height:44px">
    <div style="display:flex;gap:6px">${[1, 0, 0, 0].map((on) => `<i style="display:block;width:${on ? 22 : 8}px;height:8px;border-radius:4px;background:var(--ink);opacity:${on ? 1 : 0.18}"></i>`).join("")}</div>
    <span class="m13">1 of 4</span>
  </div>
  <h1 class="serif t26" style="margin-top:18px">What do you like to read and listen to?</h1>
  <p class="s14" style="margin-top:8px;font-size:15px">Pick a few. They decide which sources you’re shown next, and nothing else.</p>
  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:22px">
    ${INTERESTS.map(([t, on]) => `<span class="pill ${on ? "inv" : "out"}">${on ? icon("check", 14) : ""}${t}</span>`).join("")}
    <span class="pill out" style="color:var(--ink-2)">${icon("plus", 14)}Your own</span>
  </div>
</div>
<div style="position:absolute;left:20px;right:20px;bottom:44px;display:flex;flex-direction:column;gap:12px;align-items:center">
  <span class="m13">5 chosen</span>
  <div class="pill cta" style="width:100%;height:50px;justify-content:center;font-size:15px;font-weight:600">Continue</div>
</div>`);

// ——— Onboarding: sources ———
const SOURCES = [
  ["Writers and newsletters", [
    ["A Collection of Unmitigated Pedantry", "Ancient and military history, from a historian.", "Latest: Why armies march on their stomachs", "C", ART.rome, true, "round"],
    ["Ed Yong", "Animals, senses and the science of other minds.", "Latest: What a bat hears in the dark", "E", ART.forest, false, "round"],
  ]],
  ["Sites", [
    ["Quanta Magazine", "Maths, physics, biology and computer science, explained.", "Latest: A new proof about prime gaps", "Q", ART.sea, true, "sq"],
    ["The Public Domain Review", "Essays on old, odd and beautiful things out of copyright.", "Latest: The maps of imaginary islands", "P", ART.paper, false, "sq"],
  ]],
  ["Podcasts", [
    ["In Our Time", "Melvyn Bragg and three academics on one idea from history.", "Latest: The Fall of Rome · 52 min", "I", ART.violet, true, "sq"],
    ["The Rest Is History", "Tom Holland and Dominic Sandbrook on any period.", "Latest: The Congress of Vienna · 1 hr 4 min", "R", ART.night, false, "sq"],
  ]],
  ["YouTube channels", [
    ["Tifo Football", "Tactics and stories from football, drawn and explained.", "Latest: How the high press changed", "T", ART.pitch, false, "round"],
  ]],
];
const sourceRow = ([name, desc, sample, init, art, on, shape]) => `
<div style="display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px solid var(--line)">
  <div style="width:48px;height:48px;border-radius:${shape === "round" ? "50%" : "12px"};${art};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:600;font-size:18px;flex:none">${init}</div>
  <div style="flex:1;min-width:0">
    <div style="font-size:15px;font-weight:600;line-height:1.25">${name}</div>
    <div class="s14" style="font-size:13px;margin-top:2px">${desc}</div>
    <div class="m13" style="margin-top:4px">${sample}</div>
  </div>
  <span class="pill ${on ? "inv" : "out"}" style="height:32px;padding:0 12px;font-size:14px;margin-top:6px">${on ? icon("check", 14) + "Following" : "Follow"}</span>
</div>`;
const onboardingSources = page(`
<div style="position:absolute;top:54px;left:0;right:0;bottom:0;overflow:hidden;padding:8px 20px 0">
  <div style="display:flex;justify-content:space-between;align-items:center;height:44px">
    <span style="display:flex;align-items:center;gap:2px;font-size:15px;font-weight:500">${icon("caretLeft", 16)}Interests</span>
    <span class="m13">2 of 4</span>
  </div>
  <h1 class="serif t26" style="margin-top:10px">Sources to follow</h1>
  <p class="s14" style="margin-top:6px;font-size:15px">For Science, History, Philosophy, Cities and Football. Nothing is followed until you tap it.</p>
  ${SOURCES.map(([h, rows]) => `<div style="margin-top:20px"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="font-size:13px;font-weight:600;color:var(--ink-2)">${h}</h2><span class="m13">See all</span></div>${rows.map(sourceRow).join("")}</div>`).join("")}
</div>
<div style="position:absolute;left:0;right:0;bottom:0;height:150px;background:linear-gradient(transparent, var(--bg) 45%)"></div>
<div style="position:absolute;left:20px;right:20px;bottom:44px">
  <div class="pill cta" style="width:100%;height:50px;justify-content:center;font-size:15px;font-weight:600">Continue with 2 sources</div>
</div>`);

// ——— Inbox ———
const INBOX = [
  { src: "Quanta Magazine", when: "2h", title: "The mathematician who counted every knot up to nineteen crossings", sum: "A decades-old table is finished, and it holds a few surprises about which knots can be undone.", art: ART.sea, min: "14 min read" },
  { src: "In Our Time", when: "6h", title: "The Fall of Rome", sum: "Melvyn Bragg and guests on why the western empire ended, and whether “fell” is the right word.", art: ART.violet, min: "52 min", audio: true },
  { src: "A Collection of Unmitigated Pedantry", when: "Yesterday", title: "Why armies march on their stomachs", sum: "Supply, not battle, decided most pre-modern campaigns. A look at how far an army could walk on what it carried.", art: ART.rome, min: "31 min read" },
  { src: "Tifo Football", when: "Yesterday", title: "How the high press changed", sum: "", art: ART.pitch, min: "18 min", video: true },
  { src: "The Public Domain Review", when: "2 days", title: "The maps of imaginary islands", sum: "Cartographers once drew islands nobody had seen, and some stayed on charts for centuries.", art: ART.paper, min: "11 min read" },
];
const inboxRow = (it) =>
  it.video
    ? `<div style="padding:16px 20px;border-bottom:1px solid var(--line)">
  <div class="m13" style="display:flex;gap:6px;align-items:center">${icon("video", 14)}<span style="color:var(--ink-2)">${it.src}</span>· ${it.when}</div>
  <div style="margin-top:10px;height:186px;border-radius:16px;${it.art};position:relative"><span class="glass round" style="left:50%;top:50%;transform:translate(-50%,-50%);color:#fff;background:rgb(0 0 0/.25)">${icon("play", 20)}</span></div>
  <div style="display:flex;gap:12px;margin-top:10px;align-items:flex-start"><div style="flex:1"><div class="serif t19">${it.title}</div><div class="m13" style="margin-top:4px">${it.min}</div></div><span class="pill out round" style="width:36px;height:36px;padding:0;justify-content:center">${icon("plus", 16)}</span></div>
</div>`
    : `<div class="row">
  <div style="flex:1;min-width:0">
    <div class="m13" style="display:flex;gap:6px;align-items:center;white-space:nowrap">${it.audio ? icon("mic", 14) : ""}<span style="color:var(--ink-2);overflow:hidden;text-overflow:ellipsis">${it.src}</span><span style="flex:none">· ${it.when}</span></div>
    <div class="serif t19" style="margin-top:6px">${it.title}</div>
    ${it.sum ? `<div class="s14 clamp2" style="margin-top:4px">${it.sum}</div>` : ""}
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px"><span class="m13">${it.min}</span></div>
  </div>
  <div style="display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between;gap:10px">
    <div class="art" style="width:76px;height:76px;${it.art}"></div>
    <span class="pill out" style="width:36px;height:36px;padding:0;justify-content:center">${icon("plus", 16)}</span>
  </div>
</div>`;
const inbox = page(`
<div style="position:absolute;top:54px;left:0;right:0">
  <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 16px 0 20px;height:48px">
    <span></span><span class="glass round" style="position:relative">${icon("sliders", 20)}</span>
  </div>
  <div style="padding:0 20px 8px"><h1 class="serif t26">Inbox</h1><div class="m13" style="margin-top:4px">9 new from 5 sources. Add what you want to keep.</div></div>
  ${INBOX.map(inboxRow).join("")}
</div>
${tabBar("Inbox")}`);

// ——— Queue ———
const QUEUE = [
  { title: "The mathematician who counted every knot up to nineteen crossings", meta: "Quanta Magazine · 14 min", art: ART.sea, prog: 0.35 },
  { title: "Middlemarch", meta: "George Eliot · Chapter 12 of 86", art: ART.rose, prog: 0.14, book: true },
  { title: "Why armies march on their stomachs", meta: "A Collection of Unmitigated Pedantry · 31 min", art: ART.rome, prog: 0 },
  { title: "The Fall of Rome", meta: "In Our Time · 52 min · 18 min left", art: ART.violet, prog: 0.65, audio: true },
  { title: "The maps of imaginary islands", meta: "The Public Domain Review · 11 min", art: ART.paper, prog: 0 },
  { title: "Cities that were planned for the car, and how they’re changing", meta: "Works in Progress · 22 min", art: ART.forest, prog: 0 },
];
const queueRow = (it) => `<div class="row" style="align-items:center">
  <div class="art" style="width:${it.book ? 48 : 64}px;height:${it.book ? 72 : 64}px;border-radius:${it.book ? 4 : 12}px;${it.art};${it.book ? "margin:0 8px;box-shadow:0 2px 6px rgb(0 0 0/.18)" : ""}"></div>
  <div style="flex:1;min-width:0">
    <div class="serif t19 clamp2">${it.title}</div>
    <div class="m13" style="margin-top:4px;display:flex;gap:6px;align-items:center">${it.audio ? icon("mic", 14) : ""}${it.meta}</div>
    ${it.prog ? `<div style="margin-top:8px;height:3px;border-radius:2px;background:var(--sunk)"><div style="height:3px;border-radius:2px;width:${it.prog * 100}%;background:var(--ink)"></div></div>` : ""}
  </div>
</div>`;
const queueBody = (withPlayer) => `
<div style="position:absolute;top:54px;left:0;right:0">
  <div style="display:flex;justify-content:flex-end;align-items:center;padding:4px 16px 0 20px;height:48px">
    <span class="glass round" style="position:relative">${icon("sliders", 20)}</span>
  </div>
  <div style="padding:0 20px 8px"><h1 class="serif t26">Queue</h1><div class="m13" style="margin-top:4px">4 to read · 1 to listen to · 1 book</div></div>
  ${QUEUE.map(queueRow).join("")}
</div>
${withPlayer ? miniPlayer() : ""}
${tabBar("Queue")}`;
const queue = page(queueBody(false));

// ——— Player: the glass mini player above the glass tab bar ———
function miniPlayer() {
  return `<div class="glass" style="left:16px;right:16px;bottom:91px;height:56px;display:flex;align-items:center;gap:10px;padding:0 8px 0 8px">
    <div style="width:40px;height:40px;border-radius:10px;${ART.violet};flex:none"></div>
    <div style="flex:1;min-width:0">
      <div style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">The Fall of Rome</div>
      <div style="font-size:12px;color:var(--ink-2)">In Our Time · 18 min left</div>
    </div>
    <span class="round" style="width:40px;height:40px">${icon("pause", 20)}</span>
    <span class="round" style="width:40px;height:40px">${icon("skipF", 20)}</span>
  </div>`;
}
const player = page(queueBody(true), { dark: true });

// ——— Reading view with the floating reading bar ———
const readingText = [
  "In 1899 a Nebraska schoolteacher named Charles Little sat down with a ruler and a stack of paper and tried to draw every knot that could be made with ten crossings. It took him six years. He found 166 of them, and for most of the next century nobody was sure he’d got them all.",
  "Knot tables are a strange kind of object. A knot is a closed loop in space, and two knots are the same if one can be pushed and pulled into the other without cutting. Drawn flat, each knot has a smallest number of places where the string crosses itself, and the tables list knots by that number.",
  "The trouble is that the same knot can be drawn in a great many ways. Two pictures that look nothing alike can be the same knot, and two that look nearly identical can be different. For Little, the only way to tell was to try, by hand, to turn one into the other.",
  "That is what changed. In the last few years, a small group of mathematicians finished a census of every prime knot up to nineteen crossings, nearly 350 million of them, checked by computer and by a set of invariants that can tell knots apart without ever moving the string.",
  "“It’s a bit like having the whole periodic table at once,” one of them said. “You start to see patterns that you’d never notice one element at a time.”",
];
const reading = page(`
<div style="position:absolute;top:0;left:0;right:0;height:300px;${ART.sea}"></div>
<div style="position:absolute;top:300px;left:0;right:0;padding:24px 24px 0">
  <div class="m13">Quanta Magazine · 14 min</div>
  <h1 class="read" style="font-size:34px;line-height:1.12;letter-spacing:-.015em;font-weight:500;margin-top:8px">The mathematician who counted every knot up to nineteen crossings</h1>
  <div class="read" style="font-size:20px;line-height:1.68;margin-top:18px">
    ${readingText.map((p) => `<p style="margin-bottom:18px">${p}</p>`).join("")}
  </div>
</div>
<span class="glass pill" style="top:58px;left:16px;height:44px;padding:0 16px 0 10px;font-size:15px;font-weight:500;color:var(--ink)">${icon("caretLeft", 16)}Queue</span>
<span class="glass round" style="top:58px;right:68px">${icon("highlighter", 20)}</span>
<span class="glass round" style="top:58px;right:16px">${icon("dots", 20)}</span>
<div class="glass" style="left:50%;transform:translateX(-50%);bottom:30px;height:64px;width:300px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 9px">
  <span style="display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;font-weight:500">${icon("list", 20)}Contents</span>
  <span class="pill cta" style="height:48px;padding:0 24px;font-size:15px;font-weight:600;gap:8px">${icon("headphones", 20)}Listen</span>
  <span style="display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;font-weight:500">${icon("lightning", 20)}Speed read</span>
</div>`);

const SCREENS = {
  "1-onboarding-interests": onboardingInterests,
  "2-onboarding-sources": onboardingSources,
  "3-inbox": inbox,
  "4-queue": queue,
  "5-reading": reading,
  "6-player": player,
};

const browser = await chromium.launch();
const pageCtx = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 });
for (const [name, html] of Object.entries(SCREENS)) {
  const file = path.join(here, `${name}.html`);
  writeFileSync(file, html);
  await pageCtx.goto(`file://${file}`);
  await pageCtx.evaluate(() => document.fonts.ready);
  await pageCtx.screenshot({ path: path.join(here, `${name}.png`) });
  console.log(name);
}
await browser.close();
