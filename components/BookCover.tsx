"use client";

import { useState } from "react";

// A plain cover for a book with no good source cover, or one that fails to load: the title and author
// in white on one grey, with the same grid and type on every book.

const GROUND = "#5f5c58";
const INK = "#ffffff";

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
  return (
    // The outer box sets the size, so everything inside can be measured against the cover's width.
    <div
      aria-hidden
      className={`@container aspect-[2/3] overflow-hidden rounded-[4px] ${className}`}
      style={{ background: GROUND, color: INK }}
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
