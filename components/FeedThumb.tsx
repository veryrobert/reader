"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "@phosphor-icons/react";

const ogCache = new Map<string, string | null>();

/** A post's picture: from the feed when it has one, otherwise the page's own share image, looked up once it's on screen. */
export default function FeedThumb({ url, image, video = false }: { url: string; image?: string; video?: boolean }) {
  const [src, setSrc] = useState<string | null | undefined>(image ?? ogCache.get(url));
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (src !== undefined || !ref.current) return;
    const el = ref.current;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        fetch(`/api/og?url=${encodeURIComponent(url)}`)
          .then((r) => (r.ok ? r.json() : { image: null }))
          .then((j: { image?: string | null }) => {
            ogCache.set(url, j.image ?? null);
            setSrc(j.image ?? null);
          })
          .catch(() => setSrc(null));
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [src, url]);
  if (src === null || failed) return null;
  return (
    <div ref={ref} className="relative mt-1 size-[76px] shrink-0 overflow-hidden rounded-xl bg-sunk">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          width={76}
          height={76}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : null}
      {video ? (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-7 place-items-center rounded-full bg-black/55 text-white">
            <Play size={12} weight="fill" className="ml-px" />
          </span>
        </span>
      ) : null}
    </div>
  );
}

