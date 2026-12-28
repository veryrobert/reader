"use client";

import { useEffect, useState } from "react";
import { BookOpen, CircleNotch, Headphones } from "@phosphor-icons/react";
import Sheet from "./Sheet";
import BookCover from "./BookCover";
import type { ShelfBook } from "@/lib/library";
import { episode } from "@/lib/episode";

type Details = {
  description: string;
  words: number | null;
  recording: { seconds: number; chapters: number; readers: number; reader?: string; cover?: string } | null;
};

const details = new Map<string, Promise<Details | null>>(); // kept while the app is open

function load(b: ShelfBook) {
  const key = `${b.gutenberg ?? ""}:${b.librivox ?? ""}`;
  if (!details.has(key)) {
    const q = new URLSearchParams({ ...(b.gutenberg ? { g: String(b.gutenberg) } : {}), ...(b.librivox ? { l: String(b.librivox) } : {}) });
    details.set(
      key,
      fetch(`/api/library/book?${q}`)
        .then((r) => (r.ok ? (r.json() as Promise<Details>) : null))
        .catch(() => null)
        .then((d) => {
          if (!d || (!d.description && !d.words && !d.recording)) details.delete(key); // try again next time
          return d;
        }),
    );
  }
  return details.get(key)!;
}

const hours = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};
const readTime = (words: number) => {
  const min = Math.max(1, Math.round(words / 230));
  return min < 120 ? `${min} min to read` : `${Math.round(min / 60)} hours to read`;
};

/**
 * A book's page: its cover, a short description and how long it is, then Read and Listen. Nothing is
 * added to your queue until you tap one. Listen plays the LibriVox recording if there is one, or opens
 * the text for the voice to read.
 */
export default function BookSheet({
  book,
  onClose,
  onSave,
}: {
  book: ShelfBook | null;
  onClose: () => void;
  onSave: (url: string, opts?: { openAfter?: boolean; extra?: Record<string, string>; speak?: boolean }) => Promise<boolean>;
}) {
  const [info, setInfo] = useState<Details | null>(null);
  const [busy, setBusy] = useState<"read" | "listen" | null>(null);
  const [shown, setShown] = useState<ShelfBook | null>(book);
  if (book && book !== shown) setShown(book); // keep the last book on screen while the sheet slides away

  useEffect(() => {
    setInfo(null);
    setBusy(null);
    if (!book) return;
    let live = true;
    load(book).then((d) => live && setInfo(d));
    return () => {
      live = false;
    };
  }, [book]);

  const b = shown;
  // A book with text is saved once, with its recording if it has one, so Read and Listen open the same
  // entry: the player at the top, the text underneath. A recording with no text is saved on its own.
  const go = async (kind: "read" | "listen") => {
    if (!b || busy) return;
    const url = b.gutenberg ? `https://www.gutenberg.org/ebooks/${b.gutenberg}` : `https://librivox.org/api/feed/audiobooks?id=${b.librivox}`;
    const cover = b.cover ?? (!b.gutenberg ? info?.recording?.cover : undefined) ?? "";
    setBusy(kind);
    if (kind === "listen" && b.librivox) {
      episode.unlock();
      try {
        sessionStorage.setItem("reader:listen", b.title); // the book's player starts once it opens
      } catch {}
    }
    const ok = await onSave(url, {
      openAfter: true,
      speak: kind === "listen" && !b.librivox && Boolean(b.gutenberg),
      extra: { title: b.title, author: b.author, ...(cover ? { cover } : {}), ...(b.gutenberg && b.librivox ? { librivox: String(b.librivox) } : {}) },
    });
    setBusy(null);
    // If the book opened without its player (the recording couldn't be fetched), don't autoplay it later.
    setTimeout(() => {
      try {
        sessionStorage.removeItem("reader:listen");
      } catch {}
    }, 15000);
    if (ok) onClose();
    else
      try {
        sessionStorage.removeItem("reader:listen");
      } catch {}
  };

  const rec = info?.recording;
  const facts = [
    info?.words ? `About ${(Math.max(1, Math.round(info.words / 1000)) * 1000).toLocaleString("en-IE")} words · ${readTime(info.words)}` : null,
    rec ? `Recording ${hours(rec.seconds)} · ${rec.reader ? `read by ${rec.reader}` : `${rec.readers} readers`}` : null,
  ].filter(Boolean) as string[];

  return (
    <Sheet open={Boolean(book)} onClose={onClose} title={b?.title ?? ""} hideTitle>
      {b ? (
        <div className="pb-2 text-center">
          <div className="mx-auto w-[46%] max-w-[210px]">
            <BookCover title={b.title} author={b.author} image={b.cover} sizes="210px" eager />
          </div>
          <h3 className="title-serif mt-6 text-[26px] leading-[1.12] [text-wrap:balance]">{b.title}</h3>
          <p className="mt-1.5 text-[14px] text-ink-2">{b.author}</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              onClick={() => go("read")}
              disabled={!b.gutenberg || Boolean(busy)}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-pill text-[15px] text-pill-ink transition-opacity active:scale-[0.98] disabled:opacity-40"
            >
              {busy === "read" ? <CircleNotch size={18} className="animate-spin" /> : <BookOpen size={18} />}
              Read
            </button>
            <button
              onClick={() => go("listen")}
              disabled={(!b.librivox && !b.gutenberg) || Boolean(busy)}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-sunk text-[15px] text-ink ring-1 ring-line transition-opacity active:scale-[0.98] disabled:opacity-40"
            >
              {busy === "listen" ? <CircleNotch size={18} className="animate-spin" /> : <Headphones size={18} />}
              Listen
            </button>
          </div>

          <div className="mt-6 min-h-[88px] w-full text-left">
            {info ? (
              <>
                {info.description ? <p className="text-[15px] leading-relaxed text-ink-2">{info.description}</p> : null}
                {facts.length ? (
                  <ul className="mt-4 space-y-1 text-[13px] text-ink-3">
                    {facts.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <div className="space-y-2 pt-1" aria-hidden>
                <div className="h-3 w-full rounded-full bg-ink/[0.06]" />
                <div className="h-3 w-[92%] rounded-full bg-ink/[0.06]" />
                <div className="h-3 w-[70%] rounded-full bg-ink/[0.06]" />
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
