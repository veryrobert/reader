import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The native app's source directory, bundled in the app. scripts/check-directory.mts re-checks its feeds.
const dir = JSON.parse(readFileSync(path.resolve(__dirname, "../../apple/Directory/sources.json"), "utf8")) as {
  interests: { id: string; label: string }[];
  sources: { id: string; name: string; kind: string; feed: string; site?: string; interests: string[]; description: string; check: string }[];
};

describe("source directory", () => {
  it("has about 30 interests", () => {
    expect(dir.interests.length).toBeGreaterThanOrEqual(28);
    expect(dir.interests.length).toBeLessThanOrEqual(32);
  });

  it("has about 1,000 sources, with every interest and kind represented", () => {
    expect(dir.sources.length).toBeGreaterThanOrEqual(900);
    const ids = new Set(dir.interests.map((i) => i.id));
    for (const s of dir.sources) for (const i of s.interests) expect(ids, `${s.name}: ${i}`).toContain(i);
    for (const id of ids) expect(dir.sources.filter((s) => s.interests.includes(id)).length, id).toBeGreaterThanOrEqual(10);
    expect(new Set(dir.sources.map((s) => s.kind))).toEqual(new Set(["writer", "site", "podcast", "channel"]));
  });

  it("names each source and feed once", () => {
    const ids = dir.sources.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const feeds = dir.sources.map((s) => s.feed.toLowerCase().replace("://www.", "://").replace(/\/$/, ""));
    expect(feeds.filter((f, i) => feeds.indexOf(f) !== i)).toEqual([]);
  });

  it("gives each source a feed address and a one-line description", () => {
    for (const s of dir.sources) {
      expect(s.feed, s.name).toMatch(/^https?:\/\/[^\s]+$/);
      expect(s.interests.length, s.name).toBeGreaterThanOrEqual(1);
      expect(s.interests.length, s.name).toBeLessThanOrEqual(3);
      expect(s.description, s.name).toMatch(/^[A-Z0-9“‘"].*\.$/);
      expect(s.description, s.name).not.toMatch(/'/);
      expect(s.description.length, s.name).toBeLessThanOrEqual(100);
      expect(["ok", "unchecked"]).toContain(s.check);
      if (s.kind === "channel") expect(s.feed, s.name).toMatch(/^https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=UC[\w-]{22}$/);
    }
  });
});
