import { describe, expect, it } from "vitest";
import { mergeHighlights } from "@/lib/highlights";
import type { Highlight } from "@/lib/types";

const text = "The most interesting development in the final quarter of 2024";
const h = (id: string, start: number, end: number, extra: Partial<Highlight> = {}): Highlight => ({
  id, block: 0, start, end, text: text.slice(start, end), color: "yellow", createdAt: `2024-12-0${id.length}`, ...extra,
});

describe("highlights", () => {
  it("highlighting the same words twice gives one highlight in the new colour", () => {
    const out = mergeHighlights([h("a", 0, 20)], [h("bb", 0, 20, { color: "pink" })], () => text);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "a", color: "pink", start: 0, end: 20 });
  });
  it("an overlapping highlight extends the old one and keeps its note", () => {
    const out = mergeHighlights([h("a", 4, 20, { note: "Worth coming back to" })], [h("bb", 15, 40)], () => text);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "a", start: 4, end: 40, note: "Worth coming back to", text: text.slice(4, 40).trim() });
  });
  it("separate passages stay separate", () => {
    expect(mergeHighlights([h("a", 0, 10)], [h("bb", 30, 40)], () => text)).toHaveLength(2);
  });
});
