"use client";

import { ArrowUpRight } from "@phosphor-icons/react";
import Sheet from "./Sheet";
import type { FeedItem } from "@/lib/types";
import { urlLinks } from "@/lib/linkify";

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", year: "numeric" });

/** A video from a feed, played here rather than saved as text. */
export default function VideoSheet({ item, onClose }: { item: FeedItem | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(item)} onClose={onClose} title={item?.feedTitle ?? "Video"} label={item?.title}>
      {item?.video ? (
        <div className="pb-2">
          <div className="-mx-2 aspect-video overflow-hidden rounded-2xl bg-black">
            <iframe
              key={item.video}
              // YouTube won't play an embed without knowing the page it's on, so send the origin.
              src={`https://www.youtube-nocookie.com/embed/${item.video}?autoplay=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`}
              referrerPolicy="strict-origin-when-cross-origin"
              title={item.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="size-full"
            />
          </div>
          {item.published && !Number.isNaN(Date.parse(item.published)) ? (
            <p className="mt-4 text-[12px] text-ink-3">{dateFmt.format(new Date(item.published))}</p>
          ) : null}
          <h3 className="title-serif mt-1 text-[21px] leading-[1.25]">{item.title}</h3>
          {item.description ? (
            <p className="mt-3 whitespace-pre-line text-[14.5px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">
              <Linked text={item.description} />
            </p>
          ) : null}
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-[13px] text-ink-2 ring-1 ring-line transition-colors hover:text-ink"
          >
            Open in YouTube <ArrowUpRight size={13} weight="bold" />
          </a>
        </div>
      ) : null}
    </Sheet>
  );
}

/** Text with its written-out web addresses as links. */
function Linked({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const l of urlLinks(text)) {
    parts.push(text.slice(at, l.start));
    parts.push(
      <a key={l.start} href={l.href} target="_blank" rel="noreferrer" className="text-ink underline decoration-ink/30 underline-offset-4">
        {text.slice(l.start, l.end)}
      </a>,
    );
    at = l.end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}
