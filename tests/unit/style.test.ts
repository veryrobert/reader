import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { plainError } from "@/lib/plain";

// The app's small rules, checked across every component so they don't drift.
const dir = path.join(__dirname, "../../components");
const files = readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => [f, readFileSync(path.join(dir, f), "utf8")] as const);
const hits = (re: RegExp) => files.flatMap(([f, s]) => [...s.matchAll(re)].map((m) => `${f}: ${m[0]}`));

describe("style rules", () => {
  it("uses whole-pixel text sizes", () => expect(hits(/text-\[\d+\.\d+px\]/g)).toEqual([]));
  it("sizes icons from the scale", () =>
    expect(hits(/size=\{(\d+)\}/g).filter((h) => ![12, 14, 16, 17, 18, 20, 22, 23, 24, 26].includes(Number(h.match(/\d+/)![0])))).toEqual([]));
  it("uses curly apostrophes in visible text", () => expect(hits(/"[A-Z][^"\n]*\w'(t|s|re|ll|ve)\b[^"\n]*"/g)).toEqual([]));
  it("doesn’t use bold type outside cover art", () => expect(hits(/font-(bold|extrabold|black)\b/g).filter((h) => !h.startsWith("BookCover"))).toEqual([]));
});

describe("plain errors", () => {
  it("keep our own messages", () => expect(plainError("Couldn’t open that page.")).toBe("Couldn’t open that page."));
  it("hide technical ones", () => {
    expect(plainError("Google TTS returned no audio")).toMatch(/^Couldn’t/);
    expect(plainError("No Google sign-in found. Run `gcloud auth`")).toMatch(/^Couldn’t make/);
    expect(plainError(undefined)).toMatch(/^Couldn’t/);
  });
});

describe("motion", () => {
  it("one-off transitions are 0.4 s or shorter", () =>
    expect(hits(/duration: (0\.[5-9]\d*|[1-9](\.\d+)?)\b(?![^}]*repeat)/g).filter((h) => !h.startsWith("Loader") && !h.startsWith("VoiceCarousel"))).toEqual([]));
});
