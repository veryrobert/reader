import { describe, expect, it } from "vitest";
import { parseGutenberg } from "@/lib/library/sources";
import { bookSections } from "@/lib/chapters";

const para = (n: number) =>
  Array.from({ length: n }, (_, i) => `<p>Paragraph ${i + 1} of the story, long enough to read as prose and not as a heading or a line of verse in a poem.</p>`).join("\n");
const page = (body: string) => `<html><head><title>A Test Book | Project Gutenberg</title></head><body>${body}</body></html>`;
const entry = { title: "A Test Book", author: "A. Writer", summary: "" };

describe("parseGutenberg", () => {
  it("cuts front matter, contents and publishers' lines before the story", () => {
    const a = parseGutenberg(
      page(`<p>Produced by Some Volunteers</p><p>LONDON: PRINTED BY SPOTTISWOODE AND CO.</p>
        <h2>CONTENTS</h2><p class="toc"><a href="#c1">CHAPTER I.</a></p>
        <h2>CHAPTER I.</h2>${para(6)}`),
      1, entry,
    );
    const text = a.blocks.map((b) => b.text).join("\n");
    expect(text).not.toMatch(/Produced by|PRINTED BY|CONTENTS/);
    expect(a.blocks[0].text).toMatch(/CHAPTER I/);
  });

  it("ends at The End, dropping adverts after it", () => {
    const a = parseGutenberg(
      page(`<h2>CHAPTER I.</h2>${para(40)}<p>THE END</p><h2>There's More to Follow!</h2><p>Other books by A. Writer, in uniform binding, price one shilling each volume.</p>`),
      1, entry,
    );
    expect(a.blocks.at(-1)!.text).toBe("THE END");
  });

  it("keeps a <br> as a line break in verse and a space in prose", () => {
    const a = parseGutenberg(
      page(`<h1>The Great Gatsby<br>by<br>F. Scott Fitzgerald</h1><h2>CHAPTER I.</h2>${para(6)}
        <p>HAMLET.<br>To be, or not to be, that is the question:<br>Whether ’tis nobler in the mind to suffer<br>The slings and arrows of outrageous fortune,</p>`),
      1, entry,
    );
    expect(a.blocks[0].text).toBe("The Great Gatsby by F. Scott Fitzgerald");
    const verse = a.blocks.find((b) => b.verse)!;
    expect(verse.text.split("\n")).toHaveLength(4);
  });

  it("splits a long poem into pieces the voice can read, carried on", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} of the poem goes on`).join("<br>");
    const a = parseGutenberg(page(`<h2>BOOK I.</h2><p>${lines}</p>${para(5)}`), 1, entry);
    const verse = a.blocks.filter((b) => b.verse);
    expect(verse.length).toBeGreaterThan(2);
    expect(verse.every((b) => b.text.split("\n").length <= 24)).toBe(true);
    expect(verse.slice(1).every((b) => b.cont)).toBe(true);
  });

  it("parses a book that is all verse", () => {
    const stanza = Array.from({ length: 8 }, (_, i) => `A line of verse number ${i}`).join("<br>");
    const a = parseGutenberg(page(`<h2>BOOK I.</h2>${Array(6).fill(`<p>${stanza}</p>`).join("")}`), 1, entry);
    expect(a.blocks.filter((b) => b.verse).length).toBeGreaterThanOrEqual(5);
  });

  it("gives a play its acts", () => {
    const a = parseGutenberg(page(`<h2>DRAMATIS PERSONAE</h2><p>HELMER, a lawyer.</p><h2>ACT I</h2>${para(20)}<h2>ACT II</h2>${para(20)}<p>CURTAIN.</p><p>Cast of the first performance: many names here.</p>`), 1, entry);
    expect(bookSections(a.blocks, a).map((s) => s.title)).toEqual(expect.arrayContaining(["Act I", "Act II"]));
    expect(a.blocks.at(-1)!.text).toBe("CURTAIN.");
  });
});
