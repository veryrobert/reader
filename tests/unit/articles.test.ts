import { describe, expect, it } from "vitest";
import { extract } from "@/lib/extract";

const html = (body: string) => `<!doctype html><html><head><title>A test article</title>
  <meta property="og:image" content="https://cdn.example.com/news/1024/branded/live/53e1c030-e2e1-11f0-a1b2-0f4c3d2e1a00.jpg"></head>
  <body><article><h1>A test article</h1>${body}</article></body></html>`;
const prose = Array.from({ length: 6 }, (_, i) => `<p>Paragraph ${i + 1} has enough words in it to count as the body of an article that someone wrote.</p>`).join("");

describe("extract", () => {
  it("keeps list numbers, nesting, code lines and tables", async () => {
    const a = await extract("https://example.com/post", html(`${prose}
      <ol start="3"><li>Third<ul><li>Nested</li></ul></li><li>Fourth</li></ol>
      <pre><code>line one
  line two</code></pre>
      <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>${prose}`));
    const li = a.blocks.filter((b) => b.type === "li");
    expect(li.map((b) => b.n).filter(Boolean)).toEqual([3, 4]);
    expect(li.some((b) => (b.depth ?? 0) > 0)).toBe(true);
    expect(a.blocks.find((b) => b.type === "pre")?.text).toContain("\n  line two");
    expect(a.blocks.find((b) => b.type === "table")?.rows).toEqual([["A", "B"], ["1", "2"]]);
  });

  it("shows the lead photo once when the body repeats it at another size", async () => {
    const a = await extract("https://example.com/post", html(`<figure><img src="https://cdn.example.com/news/480/cps/live/53e1c030-e2e1-11f0-a1b2-0f4c3d2e1a00.jpg.webp" alt="x"></figure>${prose}`));
    expect(a.blocks.filter((b) => b.type === "img")).toHaveLength(0);
  });

  it("refuses a Cloudflare block page", async () => {
    await expect(
      extract("https://example.com/post", `<html><head><title>Attention Required! | Cloudflare</title></head><body><h1>Sorry, you have been blocked</h1><p>You are unable to access example.com</p><p>Cloudflare Ray ID: 123</p></body></html>`),
    ).rejects.toThrow();
  });
});
