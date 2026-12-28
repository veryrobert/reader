import { describe, expect, it } from "vitest";
import { sameImage } from "@/lib/urls";

describe("sameImage", () => {
  it("matches one photo served at two sizes and crops (BBC)", () => {
    expect(
      sameImage(
        "https://ichef.bbci.co.uk/news/1024/branded_news/2a6e/live/53e1c030-e2e1-11f0-a1b2-0f4c3d2e1a00.jpg",
        "https://ichef.bbci.co.uk/news/480/cpsprodpb/2a6e/live/53e1c030-e2e1-11f0-a1b2-0f4c3d2e1a00.jpg.webp",
      ),
    ).toBe(true);
  });
  it("matches WordPress copies and size endings", () => {
    expect(sameImage("https://www.quantamagazine.org/wp-content/uploads/2026/12/Prime-Gaps-1.webp", "https://www.quantamagazine.org/wp-content/uploads/2026/12/Prime-Gaps.jpg")).toBe(true);
    expect(sameImage("https://site.com/img/photo-800x450.jpg", "https://site.com/img/photo.jpg?w=1200")).toBe(true);
  });
  it("keeps different photos apart", () => {
    expect(sameImage("https://ichef.bbci.co.uk/news/480/a/live/53e1c030-e2e1-11f0-a1b2-0f4c3d2e1a00.jpg", "https://ichef.bbci.co.uk/news/480/a/live/99e1c030-e2e1-11f0-a1b2-0f4c3d2e1a00.jpg")).toBe(false);
    expect(sameImage("https://a.com/x/photo.jpg", "https://a.com/y/photo.jpg")).toBe(false);
    expect(sameImage("https://a.com/x/53e1c030-e2e1-11f0-a1b2.jpg", "https://b.com/x/53e1c030-e2e1-11f0-a1b2.jpg")).toBe(false);
    expect(sameImage(undefined, "https://a.com/x.jpg")).toBe(false);
  });
});

import { summaryOf } from "@/lib/feeds";
describe("feed summaries", () => {
  it("drop a headline repeated at the start", () => {
    expect(summaryOf("Search open data portals", "Search open data portals Two new plugins")).toBe("Two new plugins");
    expect(summaryOf("A title", "Something else")).toBe("Something else");
    expect(summaryOf("Same", "Same")).toBeUndefined();
  });
});
