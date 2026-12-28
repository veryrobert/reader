"use client";

/**
 * Highlighting by touch without the system's text selection (and so without its Copy / Look Up menu):
 * press and hold on a word, drag across the text, lift. While you drag the words are shown marked; the
 * range is kept for the app's own bar (colours, Note, Copy, Play from here).
 */

/** `on` while a finger is marking text: swipes leave it alone. `endedAt`: the tap that follows a
 * mark (the browser's click) mustn't turn the page. */
export const marking = { on: false, endedAt: 0 };
export const justMarked = () => marking.on || Date.now() - marking.endedAt < 400;

const HOLD_MS = 350;
const SLOP = 8; // px a finger can drift before a hold counts as a scroll instead

type Point = { node: Node; offset: number };

/** The text position under a point. Browsers report none inside text that can't be selected, so the
 * text is made selectable just for the moment of asking (no paint happens in between). */
function caretAt(x: number, y: number, el?: HTMLElement): Point | null {
  if (!el) return caretAtRaw(x, y);
  el.style.setProperty("-webkit-user-select", "text");
  el.style.setProperty("user-select", "text");
  try {
    return caretAtRaw(x, y);
  } finally {
    el.style.removeProperty("-webkit-user-select");
    el.style.removeProperty("user-select");
  }
}

function caretAtRaw(x: number, y: number): Point | null {
  const d = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const p = d.caretPositionFromPoint?.(x, y);
  if (p) return { node: p.offsetNode, offset: p.offset };
  const r = document.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

/** The whole word around a point, within its text node. */
function wordAt(p: Point): Range | null {
  if (p.node.nodeType !== Node.TEXT_NODE) return null;
  const text = p.node.textContent ?? "";
  let s = Math.min(p.offset, text.length);
  let e = s;
  while (s > 0 && /\S/.test(text[s - 1])) s--;
  while (e < text.length && /\S/.test(text[e])) e++;
  if (s === e) return null;
  const r = document.createRange();
  r.setStart(p.node, s);
  r.setEnd(p.node, e);
  return r;
}

function span(a: Range, b: Range): Range {
  const r = document.createRange();
  if (b.compareBoundaryPoints(Range.START_TO_START, a) < 0) {
    r.setStart(b.startContainer, b.startOffset);
    r.setEnd(a.endContainer, a.endOffset);
  } else {
    r.setStart(a.startContainer, a.startOffset);
    r.setEnd(b.endContainer, b.endOffset);
  }
  return r;
}

type CSSHighlights = { set: (name: string, h: unknown) => void; delete: (name: string) => void };
const highlights = () => (globalThis.CSS as unknown as { highlights?: CSSHighlights } | undefined)?.highlights;
const HighlightCtor = () => (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

export function drawDraft(r: Range | null) {
  const h = highlights();
  const H = HighlightCtor();
  if (!h || !H) return;
  if (r) h.set("draft", new H(r));
  else h.delete("draft");
}

/**
 * Watches an element for press-and-drag marking. `onDone` gets the marked range when the finger lifts.
 * Returns a cleanup.
 */
export function watchMarking(
  el: HTMLElement,
  onDone: (r: Range) => void,
  onStart: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number } | null = null;
  let anchor: Range | null = null;
  let current: Range | null = null;

  const begin = (x: number, y: number) => {
    const p = caretAt(x, y, el);
    const w = p && el.contains(p.node) ? wordAt(p) : null;
    if (!w) return;
    marking.on = true;
    anchor = current = w;
    onStart();
    drawDraft(w);
    navigator.vibrate?.(8);
  };
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if ((t.target as HTMLElement | null)?.closest?.("a, button, img, video, pre")) return;
    start = { x: t.clientX, y: t.clientY };
    clearTimeout(timer);
    timer = setTimeout(() => start && begin(start.x, start.y), HOLD_MS);
  };
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!marking.on) {
      if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > SLOP) {
        clearTimeout(timer);
        start = null;
      }
      return;
    }
    e.preventDefault(); // the page stays put while you mark
    const p = caretAt(t.clientX, t.clientY, el);
    const w = p && el.contains(p.node) ? wordAt(p) : null;
    if (!w || !anchor) return;
    current = span(anchor, w);
    drawDraft(current);
  };
  const onTouchEnd = (e: TouchEvent) => {
    clearTimeout(timer);
    start = null;
    if (!marking.on) return;
    e.preventDefault(); // no click after marking
    const r = current;
    anchor = current = null;
    marking.on = false;
    marking.endedAt = Date.now();
    if (r) onDone(r);
  };
  const onContext = (e: Event) => marking.on && e.preventDefault();

  el.addEventListener("touchstart", onTouchStart, { passive: true });
  el.addEventListener("touchmove", onTouchMove, { passive: false });
  el.addEventListener("touchend", onTouchEnd, { passive: false });
  el.addEventListener("touchcancel", onTouchEnd, { passive: false });
  el.addEventListener("contextmenu", onContext);
  return () => {
    clearTimeout(timer);
    el.removeEventListener("touchstart", onTouchStart);
    el.removeEventListener("touchmove", onTouchMove);
    el.removeEventListener("touchend", onTouchEnd);
    el.removeEventListener("touchcancel", onTouchEnd);
    el.removeEventListener("contextmenu", onContext);
    drawDraft(null);
  };
}
