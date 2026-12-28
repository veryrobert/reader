"use client";

import { useEffect, useState } from "react";
import EpisodePlayer from "./EpisodePlayer";
import { chapterInfo, episode, savedChapter, useEpisode } from "@/lib/episode";
import type { ArticleMeta, ArticleState } from "@/lib/types";

const clock = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${m.toString().padStart(2, "0")}:${Math.floor(s % 60).toString().padStart(2, "0")}` : `${m}:${Math.floor(s % 60).toString().padStart(2, "0")}`;
};

/**
 * A LibriVox recording: the player for the chapter you're on, and every chapter underneath. It carries
 * on from the chapter and second you left, here or on another device, and plays on to the next chapter.
 */
export default function Audiobook({ info, state }: { info: ArticleMeta; state?: ArticleState }) {
  const chapters = info.chapters ?? [];
  const ep = useEpisode();
  const live = ep.info?.articleId === info.id && ep.info.chapter !== undefined ? ep.info.chapter : null;
  const [resume, setResume] = useState(state?.chapter ?? 0);
  useEffect(() => setResume(savedChapter(info.id) ?? state?.chapter ?? 0), [info.id, state?.chapter]);
  const n = Math.min(live ?? resume, chapters.length - 1);
  const c = chapters[n];
  if (!c) return null;
  const list = chapters.map((x) => ({ src: x.src, title: x.title, duration: x.duration }));
  const base = { src: c.src, title: c.title, show: info.title, image: info.image, articleId: info.id, chapters: list, book: info.title };

  return (
    <>
      <EpisodePlayer
        id={info.id}
        src={c.src}
        image={info.image}
        title={c.title}
        show={info.title}
        label={`${c.title} · ${n + 1} of ${chapters.length}`}
        duration={c.duration}
        articleId={info.id}
        start={state?.chapter === n ? state?.at : 0}
        chapters={list}
        chapter={n}
      />
      <ol className="mt-6 border-t border-line">
        {chapters.map((x, i) => {
          const on = i === n;
          return (
            <li key={x.src} className="border-b border-line">
              <button
                onClick={() => {
                  const next = chapterInfo({ ...base, chapter: n }, i);
                  if (next) episode.play(next);
                }}
                aria-current={on ? "true" : undefined}
                className={`flex w-full items-baseline gap-3 py-3 text-left text-[14.5px] transition-colors ${on ? "text-ink" : "text-ink-2 hover:text-ink"}`}
              >
                <span className="w-6 shrink-0 tabular-nums text-ink-3">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{x.title}</span>
                <span className="shrink-0 text-[12.5px] tabular-nums text-ink-3">{x.duration ? clock(x.duration) : ""}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
