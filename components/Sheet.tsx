"use client";

import { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "@/lib/useFocusTrap";

/** How much of the screen the on-screen keyboard covers, so a sheet can sit above it. */
export function useKeyboardInset(active: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return setInset(0);
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [active]);
  return inset;
}
import { AnimatePresence, motion, useDragControls } from "motion/react";

/** A bottom sheet with a scrim. Drag down or tap outside to close. */
// While a sheet is open the page behind it stays put: no scrolling, and no moving it either (pinning the
// body makes iPhone resize the page under the sheet). Several sheets open at once share one lock.
let locks = 0;
let restore = () => {};
export function lockScroll() {
  if (locks++ === 0) {
    const html = document.documentElement.style;
    // The root only: hiding the body's overflow too makes the body the scroller, and sticky bars jump.
    const before = [html.overflow, html.overscrollBehavior];
    html.overflow = "hidden";
    html.overscrollBehavior = "none";
    restore = () => {
      [html.overflow, html.overscrollBehavior] = before;
    };
  }
  return () => {
    if (--locks === 0) restore();
  };
}

export default function Sheet({
  open,
  onClose,
  title,
  children,
  label,
  hideTitle = false,
}: {
  open: boolean;
  hideTitle?: boolean; // the content shows its own title (a book's page, under its cover)
  onClose: () => void;
  title: string;
  label?: string;
  children: React.ReactNode;
}) {
  const drag = useDragControls();
  const keyboard = useKeyboardInset(open);
  useEffect(() => (open ? lockScroll() : undefined), [open]);
  // Focus moves into the sheet once, when it opens.
  const panel = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, panel);
  useEffect(() => {
    if (open) requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }, [open]);
  // Pull down anywhere to close, once the sheet is scrolled to the top (or on the handle), like iOS sheets.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    let startY = 0;
    let pulling = false;
    let allowed = false;
    let last = { y: 0, t: 0 };
    let speed = 0;
    const set = (dy: number, animate = false) => {
      el.style.transition = animate ? "translate 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      el.style.translate = dy ? `0 ${dy}px` : "";
    };
    const start = (e: TouchEvent) => {
      startY = e.touches[0].clientY;
      last = { y: startY, t: e.timeStamp };
      speed = 0;
      pulling = false;
      allowed = el.scrollTop <= 0 || Boolean((e.target as HTMLElement).closest("[data-sheet-handle]"));
    };
    const move = (e: TouchEvent) => {
      if (!allowed) return;
      const y = e.touches[0].clientY;
      const dy = y - startY;
      if (!pulling && dy > 6) pulling = true;
      if (!pulling) return;
      e.preventDefault(); // the sheet moves, not its contents
      speed = (y - last.y) / Math.max(1, e.timeStamp - last.t);
      last = { y, t: e.timeStamp };
      set(Math.max(0, dy));
    };
    const end = () => {
      if (!pulling) return;
      pulling = false;
      const dy = last.y - startY;
      if (dy > 110 || speed > 0.6) closeRef.current();
      else set(0, true);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="scrim"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-50 bg-black/30"
          />
          <motion.div
            key="sheet"
            role="dialog"
            aria-label={label ?? title}
            aria-modal="true"
            tabIndex={-1}
            ref={panel}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%", transition: { type: "spring", bounce: 0, duration: 0.35 } }}
            transition={{ type: "spring", bounce: 0.08, duration: 0.55 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => (info.offset.y > 120 || info.velocity.y > 600) && onClose()}
            // Above the keyboard when it's up, and no taller than the space left.
            style={keyboard ? { bottom: keyboard, maxHeight: `calc(100dvh - ${keyboard}px - 16px)` } : undefined}
            className="no-scrollbar fixed inset-x-0 outline-none bottom-0 z-50 mx-auto max-h-[88dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface pb-[max(env(safe-area-inset-bottom),20px)] shadow-float sm:bottom-4 sm:rounded-[28px]"
          >
            <div
              data-sheet-handle
              // A mouse drags it by the handle; touch is handled above, anywhere on the sheet.
              onPointerDown={(e) => e.pointerType === "mouse" && drag.start(e)}
              className="sticky top-0 z-10 touch-none bg-surface px-6 pb-3 pt-3"
            >
              <div className="mx-auto h-1 w-9 rounded-full bg-ink/15" />
              {/* No Done button: swipe the sheet down, or tap outside it, to close. */}
              <h2 className={hideTitle ? "sr-only" : "title-serif mt-4 text-[26px] leading-[1.1]"}>{title}</h2>
            </div>
            <div className="px-6">{children}</div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
