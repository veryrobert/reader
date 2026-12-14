// Reads a PDF in the browser and turns its text into paragraphs, so a large file never has to be uploaded.
// pdf.js gives positioned text runs; lines are rebuilt from those, then joined into paragraphs by spacing,
// with page numbers and repeated running headers dropped and words split across lines rejoined.

import type { BlockType } from "./types";

export type PdfBlock = { type: BlockType; text: string; level?: number };
export type PdfDocument = { title: string; author?: string; blocks: PdfBlock[]; cover?: string };

type Line = { text: string; y: number; x: number; size: number; width: number; page: number; top: boolean; bottom: boolean };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export async function readPdf(file: File, onProgress?: (done: number, total: number) => void): Promise<PdfDocument> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;

  const lines: Line[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    let current: Line | null = null;
    let end = 0;
    const flush = () => {
      if (current && clean(current.text)) lines.push({ ...current, text: clean(current.text) });
      current = null;
    };
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const [a, b, , , x, y] = item.transform as number[];
      const size = Math.hypot(a, b) || 10;
      if (current && Math.abs((current as Line).y - y) > size * 0.5) flush();
      if (!current) {
        current = { text: "", y, x, size, width: 0, page: p, top: y > height * 0.9, bottom: y < height * 0.08 };
        end = x;
      }
      const c = current as Line;
      // Runs that sit apart on the line are separate words even when the PDF gives no space between them.
      if (c.text && !/\s$/.test(c.text) && !/^\s/.test(item.str) && x - end > size * 0.12) c.text += " ";
      c.text += item.str;
      end = x + item.width;
      c.width = Math.max(c.width, end - c.x);
      c.size = Math.max(c.size, size);
      if (item.hasEOL) flush();
    }
    flush();
    onProgress?.(p, doc.numPages);
  }

  // Running headers and footers: the same text near the top or bottom of several pages, and bare page numbers.
  const edgeCount = new Map<string, number>();
  for (const l of lines) if (l.top || l.bottom) edgeCount.set(norm(l.text), (edgeCount.get(norm(l.text)) ?? 0) + 1);
  const repeated = (l: Line) => (l.top || l.bottom) && (edgeCount.get(norm(l.text)) ?? 0) >= Math.min(3, Math.max(2, doc.numPages / 3));
  const body = lines.filter((l) => !(/^\d{1,4}$/.test(l.text) || /^page \d+( of \d+)?$/i.test(l.text) || repeated(l)));

  const sizes = body.map((l) => l.size).sort((a, b) => a - b);
  const bodySize = sizes[Math.floor(sizes.length / 2)] ?? 10;
  const widths = body.filter((l) => Math.abs(l.size - bodySize) < 0.5).map((l) => l.width).sort((a, b) => a - b);
  const fullWidth = widths[Math.floor(widths.length * 0.8)] ?? 400;

  const blocks: PdfBlock[] = [];
  let para = "";
  const push = () => {
    if (clean(para)) blocks.push({ type: "p", text: clean(para) });
    para = "";
  };
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    const prev = body[i - 1];
    const heading = l.size > bodySize * 1.18 && l.text.length < 140;
    if (heading) {
      push();
      const last = blocks[blocks.length - 1];
      // A heading that wraps onto two lines stays one heading.
      if (last?.type === "h" && prev && prev.page === l.page && Math.abs(prev.size - l.size) < 0.5) last.text = clean(`${last.text} ${l.text}`);
      else blocks.push({ type: "h", text: l.text, level: l.size > bodySize * 1.6 ? 1 : 2 });
      continue;
    }
    const gap = prev && prev.page === l.page ? prev.y - l.y : 0;
    const newPara =
      !prev ||
      (prev.page === l.page && gap > l.size * 1.6) ||
      (prev.width < fullWidth * 0.75 && /[.!?:”"')\]]$/.test(prev.text)) ||
      Math.abs(l.size - prev.size) > 1;
    if (newPara) push();
    if (para.endsWith("-") && /^[a-z]/.test(l.text)) para = para.slice(0, -1) + l.text;
    else para = para ? `${para} ${l.text}` : l.text;
  }
  push();

  // Title: the document's own, if it has a real one; otherwise the first big heading; otherwise the file name.
  const meta = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
  const fileTitle = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  const metaTitle = clean(meta?.Title ?? "");
  const firstHeading = blocks.find((b) => b.type === "h")?.text;
  const title =
    metaTitle && !/^(untitled|microsoft word|document\d*)/i.test(metaTitle) && !/\.(docx?|pdf)$/i.test(metaTitle)
      ? metaTitle
      : firstHeading || fileTitle;
  if (blocks[0]?.type === "h" && norm(blocks[0].text) === norm(title)) blocks.shift();

  const cover = await renderCover(doc).catch(() => undefined);
  return { title, author: clean(meta?.Author ?? "") || undefined, blocks, cover };
}

/** The first page as a small JPEG, for the library thumbnail. */
async function renderCover(doc: { getPage: (n: number) => Promise<unknown> }): Promise<string | undefined> {
  const page = (await doc.getPage(1)) as {
    getViewport: (o: { scale: number }) => { width: number; height: number };
    render: (o: { canvas: HTMLCanvasElement; viewport: unknown }) => { promise: Promise<void> };
  };
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 480 / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL("image/jpeg", 0.72);
}

function norm(s: string) {
  return s.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}
