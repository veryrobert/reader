"use client";

import { motion } from "motion/react";

const HEIGHTS = [0.18, 0.34, 0.24, 0.42, 0.28, 0.16];

/** Shown while the app opens: the icon's bars move like a voice, then it lifts away. */
export default function Loader() {
  const size = 76;
  const bar = size * 0.05;
  return (
    <motion.div
      key="loader"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3, delay: 0.05 } }}
      className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-bg"
      aria-hidden
    >
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 1.12, opacity: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }}
        transition={{ type: "spring", bounce: 0.3, duration: 0.6 }}
        style={{ width: size, height: size, gap: bar * 0.9 }}
        className="flex items-center justify-center rounded-[22px] bg-pill shadow-float"
      >
        {HEIGHTS.map((h, i) => (
          <motion.span
            key={i}
            style={{ width: bar, borderRadius: bar }}
            className="block bg-pill-ink"
            initial={{ height: size * 0.06 }}
            animate={{ height: [size * 0.06, size * h, size * h * 0.45, size * h * 1.15, size * h] }}
            transition={{ duration: 1, delay: i * 0.05, ease: "easeInOut", repeat: Infinity, repeatType: "mirror" }}
          />
        ))}
      </motion.div>
    </motion.div>
  );
}
