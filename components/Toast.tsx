"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { onToast, type ToastMessage } from "@/lib/toast";

/** The app's one toast: a confirmation, with Undo where the action can be taken back. Goes after 5 s. */
export default function Toast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  useEffect(() => onToast(setToast), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-50 flex justify-center px-4">
      <AnimatePresence>
        {toast ? (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto flex h-11 items-center gap-1 rounded-full bg-pill pl-5 pr-1.5 text-[14px] text-pill-ink shadow-float"
          >
            <span className="pr-2">{toast.text}</span>
            {toast.undo ? (
              <button
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                }}
                className="h-8 rounded-full px-3 text-pill-ink underline-offset-4 hover:bg-white/10"
              >
                Undo
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
