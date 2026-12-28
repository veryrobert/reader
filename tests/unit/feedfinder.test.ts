import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { feedsInHtml, findFeed, isFeed, normalise, platformOf, youTubeChannelIn, type Fetched } from "@/lib/feedfinder";

// The cases live in a JSON file so the Swift tests can run the same ones.
const DIR = path.resolve(__dirname, "../fixtures/feed-finder");
type Page = { file?: string; status?: number; type?: string; redirect?: string };
type Case = {
  name: string;
  input: string;
  pages?: Record<string, Page>;
  expect?: { feed: string; kind: string; via?: string; title?: string };
  error?: string;
};
const { cases } = JSON.parse(readFileSync(path.join(DIR, "cases.json"), "utf8")) as { cases: Case[] };
const fixture = (file: string) => readFileSync(path.join(DIR, file), "utf8");

function fakeGet(pages: Record<string, Page> = {}) {
  const asked: string[] = [];
  const get = async (url: string): Promise<Fetched> => {
    asked.push(url);
    const page = pages[url];
    if (!page) return { url, status: 404, body: "" };
    return { url: page.redirect ?? url, status: page.status ?? 200, body: page.file ? fixture(page.file) : "", type: page.type };
  };
  return { get, asked };
}

describe("feed finder", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", async (_, c) => {
    const { get } = fakeGet(c.pages);
    if (c.error) {
      await expect(findFeed(c.input, get)).rejects.toThrow(c.error);
      return;
    }
    const found = await findFeed(c.input, get);
    expect(found.feed).toBe(c.expect!.feed);
    expect(found.kind).toBe(c.expect!.kind);
    if (c.expect!.via) expect(found.via).toBe(c.expect!.via);
    if (c.expect!.title) expect(found.title).toBe(c.expect!.title);
  });

  it("doesn't fetch anything when the address says the feed", async () => {
    const { get, asked } = fakeGet();
    await findFeed("https://www.reddit.com/r/AskHistorians/", get);
    await findFeed("https://noahpinion.substack.com/", get);
    await findFeed("https://bsky.app/profile/pfrazee.com", get);
    expect(asked).toEqual([]);
  });

  it("every saved page is used by a case", () => {
    const used = new Set(cases.flatMap((c) => Object.values(c.pages ?? {}).map((p) => p.file)));
    // youtube-feed.xml is only read by the test below.
    const unused = readdirSync(DIR).filter((f) => f !== "cases.json" && f !== "youtube-feed.xml" && !used.has(f));
    expect(unused).toEqual([]);
  });
});

describe("feed finder parts", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["  https://example.com/a  ", "https://example.com/a"],
    ["@jane@Hachyderm.io", "https://hachyderm.io/@jane"],
    ["r/soccer", "https://www.reddit.com/r/soccer"],
    ["feed:https://example.com/rss", "https://example.com/rss"],
  ])("normalises %j", (input, out) => expect(normalise(input)).toBe(out));

  it("tells a feed from a page", () => {
    expect(isFeed(fixture("quanta-feed.xml"))).toBe(true);
    expect(isFeed(fixture("youtube-feed.xml"))).toBe(true);
    expect(isFeed(fixture("json-feed.json"))).toBe(true);
    expect(isFeed(fixture("quanta-wordpress.html"), "text/html")).toBe(false);
    expect(isFeed('{"name":"not a feed"}')).toBe(false);
  });

  it("leaves out comment and oEmbed feeds", () => {
    expect(feedsInHtml(fixture("quanta-wordpress.html"), "https://www.quantamagazine.org/")).toEqual([]);
  });

  it("puts a site's own feed before a tag's", () => {
    const html = `<link rel="alternate" type="application/rss+xml" href="/tag/ai/feed/"><link rel="alternate" type="application/rss+xml" href="/feed/">`;
    expect(feedsInHtml(html, "https://example.com/")).toEqual(["https://example.com/feed/", "https://example.com/tag/ai/feed/"]);
  });

  it("knows what built a page", () => {
    expect(platformOf(fixture("quanta-wordpress.html"))).toBe("wordpress");
    expect(platformOf(fixture("ghost.html"))).toBe("ghost");
    expect(platformOf(fixture("substack-custom-domain.html"))).toBe("substack");
    expect(platformOf(fixture("plain-site.html"))).toBe(null);
  });

  it("finds the channel on a YouTube page", () => {
    expect(youTubeChannelIn(fixture("youtube-handle.html"))).toBe("UCHnyfMqiRRG1u-2MsSQLbXA");
    expect(youTubeChannelIn(fixture("youtube-video.html"))).toBe("UCHnyfMqiRRG1u-2MsSQLbXA");
  });
});
