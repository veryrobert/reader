import { describe, expect, it } from "vitest";
import { mapBlocks, moveHighlight } from "@/lib/library/reparse";
import type { Block, Highlight } from "@/lib/types";

const p = (text: string): Block => ({ type: "p", text });
const before = [p("Produced by a volunteer."), p("It was the best of times, it was the worst of times."), p("There were a king with a large jaw and a queen with a plain face.")];
const after = [p("It was the best of times, it was the worst of times."), p("There were a king with a large jaw and a queen with a plain face.")];
const hl = (block: number, text: string): Highlight => ({ id: "h", block, start: 0, end: text.length, text, createdAt: "" });

describe("re-parsing a saved book", () => {
  it("maps each old paragraph to where its text is now", () => {
    expect(mapBlocks(before, after).slice(1)).toEqual([0, 1]);
  });
  it("moves a highlight to the same words", () => {
    const moved = moveHighlight(hl(2, "a queen with a plain face"), mapBlocks(before, after), after);
    expect(moved).toMatchObject({ block: 1, text: "a queen with a plain face" });
    expect(after[1].text.slice(moved!.start, moved!.end)).toBe("a queen with a plain face");
  });
  it("drops a highlight whose words are gone rather than misplacing it", () => {
    expect(moveHighlight(hl(0, "Produced by a volunteer"), mapBlocks(before, after), after)).toBeNull();
  });
});
