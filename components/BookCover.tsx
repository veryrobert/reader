"use client";

import { useState, type CSSProperties } from "react";

// A book's cover. A real one keeps its own shape; a book with no good cover, or one that fails to load,
// gets a made one: cloth-bound, one colour pair, and one of four layouts, picked from the book itself
// so it always looks the same. Newsreader and Geist only, like the rest of the app.

// Every pair has enough contrast for large type (4:1 or more) and no two loud colours side by side.
const PAIRS: [ground: string, ink: string][] = [
  ["#ec6f1f", "#14204a"], // orange, midnight
  ["#2f6a3b", "#f6c4d8"], // bottle green, pink
  ["#2c4f8f", "#ffffff"], // navy, white
  ["#3874c4", "#ffffff"], // cornflower, white
  ["#23743a", "#ffffff"], // green, white
  ["#e9e1d0", "#1f3a8a"], // linen, ultramarine
  ["#8e2a25", "#f2dcc2"], // oxblood, cream
  ["#1c1c1c", "#d6e04a"], // black, lime
  ["#f0c63c", "#1d2f4f"], // yellow, ink blue
  ["#d9a9b9", "#7a1f2b"], // dusty pink, maroon
  ["#5a6b4e", "#f1ead8"], // olive, bone
  ["#1d2f4f", "#f0a34a"], // ink blue, amber
  ["#c9dcc8", "#1f5a33"], // sage, forest
  ["#f2ece0", "#b8321e"], // paper, vermilion
];

type Layout = "stack" | "split" | "top" | "stagger" | "centre" | "crest";

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Linen: fine noise stretched across and down, laid over the colour. */
const CLOTH = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='w'><feTurbulence type='fractalNoise' baseFrequency='0.9 0.08' numOctaves='2' seed='3'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.55 0'/></filter><filter id='h'><feTurbulence type='fractalNoise' baseFrequency='0.08 0.9' numOctaves='2' seed='7'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.35 0'/></filter><rect width='160' height='160' filter='url(#w)'/><rect width='160' height='160' filter='url(#h)'/></svg>`,
)}")`;

function pick(title: string, author: string) {
  const h = hash(`${title}|${author}`);
  const words = title.split(/\s+/);
  const short = words.length <= 2 && words.every((w) => w.length <= 9) && title.length >= 5;
  const layouts: Layout[] = short ? ["stagger", "centre", "stack", "crest", "split", "top"] : ["centre", "stack", "crest", "split", "top", "centre"];
  return { pair: PAIRS[h % PAIRS.length], layout: layouts[(h >>> 8) % layouts.length] };
}

/** Big type sized so the longest word fits the cover's width. */
function fit(text: string, max: number, perChar: number) {
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length), 1);
  return `${Math.min(max, perChar / longest)}cqw`;
}

function MadeCover({ title, author }: { title: string; author: string }) {
  const { pair, layout } = pick(title, author);
  const [ground, ink] = pair;
  const surname = author.split(/\s+/).pop() ?? author;
  return (
    <div aria-hidden className="@container relative aspect-[2/3] overflow-hidden rounded-[3px]" style={{ background: ground, color: ink }}>
      {layout === "stack" && (
        // Title and author in one large serif, top-left, like a cloth monograph.
        <div
          className="absolute inset-0 p-[8cqw] font-serif leading-[0.98] tracking-[-0.02em]"
          style={{ fontSize: fit(`${title} ${author}`, 17, 150), fontVariationSettings: '"opsz" 72' }}
        >
          <p className="[text-wrap:balance]">{title}</p>
          <p className="mt-[0.35em]">{author}</p>
        </div>
      )}
      {layout === "split" && (
        // Sans, title at the top and the author at the foot.
        <div className="absolute inset-0 flex flex-col justify-between p-[9cqw] font-sans font-medium leading-[1.05] tracking-[-0.025em]">
          <p className="[text-wrap:balance]" style={{ fontSize: fit(title, 13, 120) }}>
            {title}
          </p>
          <p style={{ fontSize: "9cqw" }}>{author}</p>
        </div>
      )}
      {layout === "top" && (
        // A small line of serif capitals across the top, the rest left as cloth.
        <div className="absolute inset-x-0 top-0 p-[8cqw] font-serif uppercase leading-[1.05] tracking-[0.01em]" style={{ fontVariationSettings: '"opsz" 36' }}>
          <p className="[text-wrap:balance]" style={{ fontSize: fit(title, 11.5, 88) }}>
            {title}
          </p>
          <p className="mt-[3cqw] text-[5cqw] tracking-[0.08em] opacity-85">{author}</p>
        </div>
      )}
      {layout === "centre" && (
        // The title centred on the cover in serif, the author small and centred at the foot.
        <div className="absolute inset-0 flex flex-col items-center justify-center p-[10cqw] text-center font-serif" style={{ fontVariationSettings: '"opsz" 72' }}>
          <p className="leading-[1.02] tracking-[-0.02em] [text-wrap:balance]" style={{ fontSize: fit(title, 16, 132) }}>
            {title}
          </p>
          <p className="absolute inset-x-0 bottom-[9cqw] font-sans text-[5.5cqw] tracking-[0.01em] opacity-90">{author}</p>
        </div>
      )}
      {layout === "crest" && (
        // Serif capitals centred across the top, a short rule, the author beneath.
        <div className="absolute inset-x-0 top-0 flex flex-col items-center px-[10cqw] pt-[13cqw] text-center font-serif uppercase" style={{ fontVariationSettings: '"opsz" 36' }}>
          <p className="leading-[1.08] tracking-[0.02em] [text-wrap:balance]" style={{ fontSize: fit(title, 11, 84) }}>
            {title}
          </p>
          <span className="my-[5cqw] block h-px w-[12cqw] bg-current opacity-70" />
          <p className="text-[4.8cqw] tracking-[0.12em] opacity-90">{author}</p>
        </div>
      )}
      {layout === "stagger" && <Stagger title={title} surname={surname} />}
      {/* The cloth, and the hinge a hardback has down its left side. */}
      <div className="pointer-events-none absolute inset-0 opacity-60 mix-blend-soft-light" style={{ backgroundImage: CLOTH, backgroundSize: "160px 160px" }} />
      <div className="pointer-events-none absolute inset-y-0 left-[5.5cqw] w-[1.2cqw] bg-gradient-to-r from-black/15 via-white/10 to-transparent" />
    </div>
  );
}

/** The title's letters stepping down and across the cover, in heavy capitals, the author at the foot. */
function Stagger({ title, surname }: { title: string; surname: string }) {
  const rows = title.toUpperCase().split(/\s+/).slice(0, 2);
  const most = Math.max(...rows.map((w) => w.length));
  const step = 58 / Math.max(most - 1, 1); // across, in cover widths
  const drop = 92 / (most + 1); // down, in cover widths (the cover is 150 tall)
  const size = Math.min(19, step * 1.7);
  return (
    <>
      {rows.map((w, r) =>
        [...w].map((ch, i) => {
          const style: CSSProperties = {
            left: `${(r === 0 ? 16 : 7) + i * step}cqw`,
            top: `${(r === 0 ? 9 : 34) + i * drop}cqw`,
            fontSize: `${size}cqw`,
          };
          return (
            <span key={`${r}-${i}`} className="absolute font-sans font-extrabold leading-none tracking-[-0.02em]" style={style}>
              {ch}
            </span>
          );
        }),
      )}
      <span className="absolute bottom-[7cqw] right-[8cqw] font-sans text-[6cqw] font-medium tracking-[-0.01em]">{surname}</span>
    </>
  );
}

/** The largest cover there is: Gutenberg keeps the full-size scan beside the medium one it lists. */
function sources(image: string) {
  const g = image.match(/^https:\/\/www\.gutenberg\.org\/cache\/epub\/(\d+)\/pg\d+\.cover\.medium\.jpg$/);
  return g ? [`https://www.gutenberg.org/cache/epub/${g[1]}/images/cover.jpg`, image] : [image];
}

/** A cover resized by Next's image service to the widths a screen needs. */
export const sized = (src: string, w: number) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;

const failed = new Set<string>();

export default function BookCover({
  title,
  author,
  image,
  className = "",
  sizes = "(min-width: 1280px) 190px, (min-width: 1024px) 18vw, (min-width: 768px) 23vw, (min-width: 640px) 30vw, 40vw",
  eager = false,
}: {
  title: string;
  author: string;
  image?: string;
  className?: string;
  sizes?: string;
  eager?: boolean;
}) {
  // Sources that failed once (no full-size scan) aren't asked for again this visit.
  const list = image ? sources(image).filter((s) => !failed.has(s)) : [];
  const [tried, setTried] = useState(0); // which source, falling back to the next if one fails
  const [square, setSquare] = useState(false);
  const [shown, setShown] = useState(false);
  const src = list[tried];
  // Book-shaped covers fill the frame, so a row lines up exactly even when scans differ by a few pixels.
  // Square ones (LibriVox recordings) keep their shape and sit on the row's baseline.
  if (src)
    return (
      <div className={`flex aspect-[2/3] items-end rounded-[3px] ${shown ? "" : "bg-sunk"} ${className}`}>
        <img
          key={src}
          src={sized(src, 384)}
          srcSet={[192, 256, 384, 512, 640].map((w) => `${sized(src, w)} ${w}w`).join(", ")}
          sizes={sizes}
          alt=""
          className={`w-full rounded-[3px] transition-opacity duration-200 motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"} ${square ? "max-h-full object-contain object-bottom" : "h-full object-cover"}`}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          onLoad={(e) => {
            setSquare(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight > 0.8);
            setShown(true);
          }}
          onError={() => {
            failed.add(src);
            setTried((t) => t + 1);
          }}
        />
      </div>
    );
  return (
    <div className={className}>
      <MadeCover title={title} author={author} />
    </div>
  );
}
