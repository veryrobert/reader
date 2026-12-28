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
const head = h;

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

import { chapterNumber, recordingChapterFor, shortChapter } from "@/lib/chapters";
describe("recording chapters follow the reading", () => {
  it("reads chapter numbers in any form", () => {
    expect(chapterNumber("CHAPTER III")).toBe(3);
    expect(chapterNumber("Chapter Three")).toBe(3);
    expect(chapterNumber("03 - Chapter 3")).toBe(3);
    expect(chapterNumber("Stave Two")).toBe(2);
    expect(chapterNumber("Preface")).toBeUndefined();
  });
  it("matches by number, then by position", () => {
    expect(recordingChapterFor(2, ["Chapter I", "Chapter II", "Chapter III"], ["01 - Chapter 1", "02 - Chapter 2", "03 - Chapter 3"])).toBe(2);
    expect(recordingChapterFor(3, ["Preface", "Chapter I", "Chapter II", "Chapter III"], ["Chapter 1", "Chapter 2", "Chapter 3"])).toBe(2);
    expect(recordingChapterFor(1, ["Opening", "Middle"], ["Part one", "Part two"])).toBe(1);
  });
});

const para = (n: number, word = "word"): Block => ({ type: "p", text: Array(n).fill(word).join(" ") });
describe("book sections", () => {
  it("a short preface ends at the next heading", () => {
    const s = bookSections([head("PREFACE TO THE SECOND EDITION."), para(300), head("THE CUSTOM-HOUSE."), para(900), head("I."), head("THE PRISON-DOOR."), para(500)]);
    expect(s.map((x) => x.title)).toEqual(["Preface to the Second Edition", "The Custom-House", "I · The Prison-Door"]);
  });
  it("a cast list with a whole play after it takes the play's name, cut into parts", () => {
    const s = bookSections([head("PREFACE"), para(400), head("CHARACTERS IN THE PLAY"), ...Array(30).fill(para(500))], { title: "Oedipus King of Thebes" });
    expect(s[1].title).toBe("Oedipus King of Thebes");
    expect(s.length).toBeGreaterThan(3);
  });
  it("a title split over two headings is left out", () => {
    const s = bookSections([head("OEDIPUS"), head("KING OF THEBES"), head("PREFACE"), para(400), head("Chapter I"), para(400)], { title: "Oedipus King of Thebes" });
    expect(s[0].title).toBe("Preface");
  });
});

describe("shortChapter", () => {
  it("names the chapter, not the part it's in", () => {
    expect(shortChapter("Book the First—Recalled to Life · Chapter I. The Period", 0)).toBe("Chapter 1");
    expect(shortChapter("Chapter III", 2)).toBe("Chapter 3");
    expect(shortChapter("Act II", 1)).toBe("Act 2");
    expect(shortChapter("Preface", 0)).toBe("Preface");
    expect(shortChapter(undefined, 4)).toBe("Part 5");
  });
});
