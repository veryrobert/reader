import { describe, expect, it } from "vitest";
import { eraOf, fits, kindOf, lengthOf, parseDetails } from "@/lib/library/details";

describe("book filters", () => {
  it.each([
    [["Tragedies (Drama)", "Denmark -- Drama"], "plays"],
    [["American poetry"], "poetry"],
    [["Short stories, English"], "stories"],
    [["Love stories", "England -- Fiction"], "novels"],
    [["Political science -- Early works to 1800"], "nonfiction"],
    [["Greek drama (Tragedy) -- History and criticism", "Aesthetics"], "nonfiction"],
  ])("%j is %s", (subjects, kind) => expect(kindOf(subjects)).toBe(kind));

  it("places a book in its era from the author's dates", () => {
    expect(eraOf("1775-1817")).toBe("1800s");
    expect(eraOf("1564-1616")).toBe("before1800");
    expect(eraOf("1896-1940")).toBe("1900s");
    expect(eraOf("427? BCE-347? BCE")).toBe("before1800");
  });

  it("sorts lengths by reading time", () => {
    expect(lengthOf(40_000)).toBe("short");
    expect(lengthOf(120_000)).toBe("medium");
    expect(lengthOf(210_000)).toBe("long");
  });

  it("reads a catalogue entry", () => {
    const xml = `<category scheme="http://purl.org/dc/terms/LCSH" term="Love stories"/><p>Author: Austen, Jane, 1775-1817</p>
      <link type="application/epub+zip" length="480000" href="https://www.gutenberg.org/ebooks/1342.epub.noimages"/>`;
    expect(parseDetails(xml)).toEqual({ kind: "novels", era: "1800s", words: 120000 });
  });

  it("leaves out books whose details are unknown", () => {
    expect(fits({}, { kind: "plays" })).toBe(false);
    expect(fits({ kind: "plays", librivox: 1 }, { kind: "plays", audio: true })).toBe(true);
    expect(fits({ kind: "plays" }, { audio: true })).toBe(false);
  });
});
