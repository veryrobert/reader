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

function indexOf(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % PAIRS.length;
}

const pick = (seed: string) => PAIRS[indexOf(seed)];

/** Colours for a set of things shown together (your feeds), each different while there are pairs to go round. */
export function coverPairs(seeds: string[]): Map<string, [string, string]> {
  const used = new Set<number>();
  const out = new Map<string, [string, string]>();
  for (const seed of seeds) {
    let i = indexOf(seed);
    for (let k = 0; k < PAIRS.length && used.has(i); k++) i = (i + 1) % PAIRS.length;
    used.add(i);
    if (used.size === PAIRS.length) used.clear();
    out.set(seed, PAIRS[i]);
  }
  return out;
}

export default function CoverArt({
  seed,
  pair,
  className = "",
}: {
  seed: string;
  pair?: [string, string];
  className?: string;
}) {
  const [ground, circle] = pair ?? pick(seed);
  return (
    <div
      className={`grid size-full place-items-center ${className}`}
      style={{ background: ground }}
      aria-hidden
    >
      <span className="block aspect-square h-[55%] rounded-full" style={{ background: circle }} />
    </div>
  );
}

/** PDFs show the colour cover rather than a picture of their first page. */
export const usesCoverArt = (a: { domain: string }) => a.domain === "pdf";
