"use client";

import { ArrowUpRight, Check, Plus } from "@phosphor-icons/react";
import EpisodePlayer from "./EpisodePlayer";
import Sheet from "./Sheet";
import type { FeedItem } from "@/lib/types";
import { urlLinks } from "@/lib/linkify";

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", year: "numeric" });

/** A video or podcast episode from a feed, played right here. + Add keeps it in the queue for later. */
export default function VideoSheet({
  item,
  onClose,
  saved,
  saving,
  onAdd,
}: {
  item: FeedItem | null;
  onClose: () => void;
  saved: boolean;
  saving: boolean;
  onAdd: (item: FeedItem) => void;
}) {
  const stopVoice = () => window.dispatchEvent(new CustomEvent("reader:media-play", { detail: "video" }));
  return (
    <Sheet
      open={Boolean(item)}
      onClose={() => {
        if (item?.video) window.dispatchEvent(new Event("reader:video-closed"));
        onClose();
      }} title={item?.feedTitle ?? "Video"} label={item?.title}>
      {item?.audio ? (
        <div className="pb-2">
          <EpisodePlayer
            id={item.url}
            src={item.audio}
            image={item.image}
            title={item.title}
            show={item.feedTitle}
            duration={item.duration}
            inArticle={false}
          />
          <About item={item} saved={saved} saving={saving} onAdd={onAdd} openLabel="Open episode page" />
        </div>
      ) : item?.video ? (
        <div className="pb-2">
          <div className="-mx-2 aspect-video overflow-hidden rounded-2xl bg-black">
            <iframe
              key={item.video}
              // YouTube won't play an embed without knowing the page it's on, so send the origin.
              onLoad={stopVoice}
              src={`https://www.youtube-nocookie.com/embed/${item.video}?autoplay=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`}
              referrerPolicy="strict-origin-when-cross-origin"
              title={item.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="size-full"
            />
          </div>
          <About item={item} saved={saved} saving={saving} onAdd={onAdd} openLabel="Open in YouTube" />
        </div>
      ) : null}
    </Sheet>
  );
}

/** Date, title, Add, the description, and a link out. */
function About({
  item,
  saved,
  saving,
  onAdd,
  openLabel,
}: {
  item: FeedItem;
  saved: boolean;
  saving: boolean;
  onAdd: (item: FeedItem) => void;
  openLabel: string;
}) {
  return (
    <>
      {item.published && !Number.isNaN(Date.parse(item.published)) ? (
        <p className="mt-4 text-[12px] text-ink-3">{dateFmt.format(new Date(item.published))}</p>
      ) : null}
      <h3 className="title-serif mt-1 text-[21px] leading-[1.25]">{item.title}</h3>
      <button
        onClick={() => onAdd(item)}
        disabled={saved || saving}
        className={`mt-3 flex h-8 items-center gap-1 rounded-full px-3 text-[13px] transition-colors ${
          saved ? "pl-0 text-ink-3" : "text-ink-2 ring-1 ring-line hover:text-ink active:scale-95"
        }`}
      >
        {saved ? (
          <>
            <Check size={13} weight="bold" /> In queue
          </>
        ) : saving ? (
          "Adding…"
        ) : (
          <>
            <Plus size={13} weight="bold" /> Add to queue
          </>
        )}
      </button>
      {item.description ? (
        <p className="mt-4 whitespace-pre-line text-[14.5px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">
          <Linked text={item.description} />
        </p>
      ) : null}
      {item.url.startsWith("http") && item.url !== item.audio ? (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-[13px] text-ink-2 ring-1 ring-line transition-colors hover:text-ink"
        >
          {openLabel} <ArrowUpRight size={13} weight="bold" />
        </a>
      ) : null}
    </>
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
