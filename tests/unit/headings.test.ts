import { describe, expect, it } from "vitest";
import { bookSections, tidyHeading } from "@/lib/chapters";
import type { Block } from "@/lib/types";

describe("tidyHeading", () => {
  it.each([
    ["CHAPTER I.The Period", "Chapter I. The Period"],
    ["CHAPTER VII—CRAVATTE", "Chapter VII—Cravatte"],
    ["CHAPTER II JONATHAN HARKER’S JOURNAL—continued", "Chapter II Jonathan Harker’s Journal—continued"],
    ["I. THE BURIAL OF THE DEAD", "I. The Burial of the Dead"],
    ["MR. PICKWICK’S DAY", "Mr. Pickwick’s Day"],
    ["BOOK THE FIRST", "Book the First"],
    ["C H A P T E R  I", "Chapter I"],
    ["Chapter 1. Loomings", "Chapter 1. Loomings"],
  ])("%s", (raw, want) => expect(tidyHeading(raw)).toBe(want));
});

const p = (words: number): Block => ({ type: "p", text: Array(words).fill("word").join(" ") });
const h = (text: string): Block => ({ type: "h", text, level: 2 });

describe("bookSections", () => {
  it("starts a chapter at each chapter heading", () => {
    const s = bookSections([h("Chapter I"), p(300), h("Chapter II"), p(300), h("Chapter III"), p(300)]);
    expect(s.map((x) => x.title)).toEqual(["Chapter I", "Chapter II", "Chapter III"]);
  });
  it("starts an act afresh even after a short cast list", () => {
    const s = bookSections([h("Dramatis Personae"), p(20), h("Act I"), p(500), h("Act II"), p(500)]);
    expect(s.map((x) => x.title)).toContain("Act I");
  });
  it("splits plays headed First Act, Second Act", () => {
    const s = bookSections([h("The Persons in the Play"), p(30), h("First Act"), p(500), h("Second Act"), p(500)]);
    expect(s.length).toBe(3);
  });
  it("covers every block exactly once", () => {
    const blocks = [p(50), h("Chapter I"), p(400), h("A caption"), p(10), h("Chapter II"), p(400)];
    const s = bookSections(blocks);
    expect(s[0].start).toBe(0);
    expect(s.at(-1)!.end).toBe(blocks.length);
    s.slice(1).forEach((x, i) => expect(x.start).toBe(s[i].end));
  });
});
