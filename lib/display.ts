// How articles look on this device: theme, text size and typeface. Kept in local storage.

export type Theme = "system" | "light" | "sepia" | "dark";
export type Typeface = "serif" | "sans";
export type FeedSort = "manual" | "az" | "latest";
export type Display = { theme: Theme; size: number; font: Typeface; feedSort: FeedSort };

export const SIZES = [16, 17, 18, 19, 20, 22, 24, 26];
export const DEFAULT_DISPLAY: Display = { theme: "system", size: 3, font: "serif", feedSort: "manual" };
const KEY = "reader:display";

const FONTS: Record<Typeface, string> = {
  serif: `"Newsreader Variable", ui-serif, Georgia, serif`,
  sans: `"Geist Variable", ui-sans-serif, system-ui, sans-serif`,
};

const BG: Record<Exclude<Theme, "system">, string> = { light: "#f6f5f1", sepia: "#f3ebdb", dark: "#0f0f0e" };

export function loadDisplay(): Display {
  try {
    return { ...DEFAULT_DISPLAY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT_DISPLAY;
  }
}

export function saveDisplay(d: Display) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {}
  applyDisplay(d);
}

export function applyDisplay(d: Display) {
  const root = document.documentElement;
  if (d.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = d.theme;
  root.style.setProperty("--read-size", `${SIZES[d.size] ?? 19}px`);
  root.style.setProperty("--read-font", FONTS[d.font] ?? FONTS.serif);
  // The status bar colour on iPhone.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const media = m.getAttribute("media") ?? "";
    const system = media.includes("dark") ? "#0f0f0e" : "#f6f5f1";
    m.setAttribute("content", d.theme === "system" ? system : BG[d.theme]);
  });
}

/** Runs before the page paints, so a chosen theme doesn't flash. */
export const DISPLAY_SCRIPT = `try{var d=JSON.parse(localStorage.getItem("${KEY}")||"{}");var r=document.documentElement;if(d.theme&&d.theme!=="system")r.dataset.theme=d.theme;var s=${JSON.stringify(SIZES)}[d.size];if(s)r.style.setProperty("--read-size",s+"px");if(d.font==="sans")r.style.setProperty("--read-font",${JSON.stringify(FONTS.sans)});}catch(e){}`;
