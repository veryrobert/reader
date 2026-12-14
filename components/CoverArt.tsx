"use client";

import { FilePdf } from "@phosphor-icons/react";

// A cover for things with no picture of their own, such as PDFs: a block of colour with a circle,
// one of twelve pairs, chosen from the article's id so each one keeps its colours.

const PAIRS: [string, string][] = [
  ["#d5d2cc", "#f2eee8"],
  ["#f2ede7", "#f05a28"],
  ["#2e2e8f", "#c6f5d0"],
  ["#c7d3ac", "#574952"],
  ["#ffcd2e", "#c8182a"],
  ["#fdbabe", "#8a6ba6"],
  ["#b8b8b8", "#c6f5d0"],
  ["#e9f18a", "#b8bfc3"],
  ["#b9d2db", "#ffcd2e"],
  ["#d8ceec", "#8a6ba6"],
  ["#f8dcdc", "#d9534a"],
  ["#6e6e6e", "#d9ff8c"],
];

function pick(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PAIRS[h % PAIRS.length];
}

export default function CoverArt({ seed, className = "" }: { seed: string; className?: string }) {
  const [ground, circle] = pick(seed);
  return (
    <div
      className={`relative grid size-full place-items-center [container-type:size] ${className}`}
      style={{ background: ground }}
      aria-hidden
    >
      <span className="block aspect-square h-[55%] rounded-full" style={{ background: circle }} />
      {/* A small PDF mark in the top corner, in the circle's colour. */}
      <span
        className="absolute grid aspect-square place-items-center rounded-[22%]"
        style={{ background: circle, color: ground, top: "8cqh", right: "8cqh", height: "22cqh", minHeight: 16 }}
      >
        <FilePdf weight="fill" style={{ width: "62%", height: "62%" }} />
      </span>
    </div>
  );
}

/** PDFs show the colour cover rather than a picture of their first page. */
export const usesCoverArt = (a: { domain: string }) => a.domain === "pdf";
