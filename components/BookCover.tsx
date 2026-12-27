"use client";

import { useState } from "react";

// A typographic cover for a book: its title and author on a flat colour. The colour comes from the
// author, so an author's books sit together on the wall, and every cover uses the same grid and type
// so the wall reads as a set. Used when a book has no good source cover, or it fails to load.

const GROUNDS = [
  "#c8402f", // vermilion
  "#1f3a5f", // navy
  "#2f5d50", // bottle green
  "#d9a441", // ochre
  "#6b4e71", // plum
  "#e6ddd0", // paper
  "#8a9a5b", // olive
  "#b5654a", // terracotta
  "#3a3836", // charcoal
  "#9fb8c8", // pale blue
  "#e8b4a6", // blush
  "#4a6b8a", // slate
  "#8f2d2a", // oxblood
  "#cfc36f", // citron
  "#5e7d6e", // sage
  "#232b3b", // ink blue
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** The author's colour: the same for every book of theirs. */
export function authorColour(author: string): string {
  const key = author
    .normalize("NFKD")
    .replace(/[^\p{L}\s]/gu, "")
    .trim()
    .toLowerCase();
  return GROUNDS[hash(key) % GROUNDS.length];
}

/** Dark ink on light grounds, paper on dark ones. */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? "#171615" : "#f6f5f1";
}

/** Title size as a share of the cover's width: long titles step down so they still fit. */
function titleSize(title: string) {
  const longest = Math.max(...title.split(/\s+/).map((w) => w.length));
  const n = title.length;
  let size = n <= 10 ? 15 : n <= 20 ? 13 : n <= 34 ? 11 : 9.5;
  // A single long word must fit on its line.
  size = Math.min(size, 128 / Math.max(longest, 1));
  return `${size}cqw`;
}

export default function BookCover({
  title,
  author,
  image,
  className = "",
}: {
  title: string;
  author: string;
  image?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [square, setSquare] = useState(false);
  // Book-shaped covers fill the frame, so a row lines up exactly even when scans differ by a few pixels.
  // Square ones (LibriVox recordings) keep their shape and sit on the row's baseline.
  if (image && !failed)
    return (
      <div className={`flex aspect-[2/3] items-end ${className}`}>
        <img
          src={image}
          alt=""
          className={`w-full rounded-[4px] bg-sunk ${square ? "max-h-full object-contain object-bottom" : "h-full object-cover"}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => setSquare(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight > 0.8)}
          onError={() => setFailed(true)}
        />
      </div>
    );
  const ground = authorColour(author);
  const ink = inkOn(ground);
  return (
    // The outer box sets the size, so everything inside can be measured against the cover's width.
    <div
      aria-hidden
      className={`@container aspect-[2/3] overflow-hidden rounded-[4px] ${className}`}
      style={{ background: ground, color: ink }}
    >
      <div className="flex size-full flex-col justify-between p-[9cqw]">
        <p
          className="font-serif leading-[1.04] tracking-[-0.015em] [hyphens:auto] [text-wrap:balance]"
          style={{
            fontSize: titleSize(title),
            fontVariationSettings: '"opsz" 36',
          }}
        >
          {title}
        </p>
        <p className="text-[6.5cqw] leading-tight opacity-80">{author}</p>
      </div>
    </div>
  );
}
