"use client";

import { motion } from "motion/react";

// Six thin bars, the shape of the icon's waveform.
const HEIGHTS = [10, 18, 13, 24, 15, 9];

/** Shown while the app opens: thin bars draw in, move once like a voice, then fade as the app appears. */
export default function Loader() {
  return (
    <motion.div
      key="loader"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } }}
      className="loader-backdrop pointer-events-none fixed inset-0 z-[60] grid place-items-center"
      aria-hidden
    >
      <div className="flex h-8 items-center gap-[5px]">
        {HEIGHTS.map((h, i) => (
          <motion.span
            key={i}
            className="block w-[2px] rounded-full bg-ink"
            style={{ height: h }}
            initial={{ opacity: 0, scaleY: 0.15 }}
            animate={{
              opacity: [0, 0.9, 0.9],
              scaleY: [0.15, 1, 0.45, 1.2, 0.7, 1],
            }}
            exit={{ opacity: 0, scaleY: 0.15, transition: { duration: 0.3, delay: i * 0.02 } }}
            transition={{
              opacity: { duration: 0.4, delay: i * 0.05, times: [0, 0.6, 1] },
              scaleY: { duration: 1.1, delay: i * 0.05, ease: "easeInOut" },
            }}
          />
        ))}
      </div>
    </motion.div>
  );
}
