"use client";

import { useEffect, useState } from "react";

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
// While a sheet is open the page behind it stays put. iPhone ignores overflow: hidden on the body, so the
// body is pinned where it was and put back after; several sheets open at once share one lock.
let locks = 0;
let restore = () => {};
function lockScroll() {
  if (locks++ === 0) {
    const y = window.scrollY;
    const page = location.href;
    const body = document.body.style;
    const before = { position: body.position, top: body.top, width: body.width, overflow: body.overflow };
    Object.assign(body, { position: "fixed", top: `-${y}px`, width: "100%", overflow: "hidden" });
    restore = () => {
      Object.assign(body, before);
      // Back where it was, unless the sheet opened something else (a book from the Library).
      if (location.href === page) window.scrollTo(0, y);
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
            ref={(el) => {
              if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
            }}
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
              onPointerDown={(e) => drag.start(e)}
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
