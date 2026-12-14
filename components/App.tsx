"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig } from "motion/react";
import type { Article, ArticleMeta, VoiceSettings } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/voices";
import { usePlayer } from "@/lib/usePlayer";
import { DEMO_ARTICLES } from "@/lib/demo";
import Library from "./Library";
import Reader from "./Reader";
import Player from "./Player";
import VoiceSheet from "./VoiceSheet";

type Props = {
  initialArticles: ArticleMeta[];
  /** Public demo: sample articles, nothing saved, no Google calls. */
  demo?: boolean;
};

export default function App({ initialArticles, demo = false }: Props) {
  const SETTINGS_KEY = demo ? "reader:demo:settings" : "reader:settings";
  const base = demo ? "/demo" : "/";
  const [articles, setArticles] = useState(initialArticles);
  const [openId, setOpenId] = useState<string | null>(null);
  const [open, setOpen] = useState<Article | null>(null);
  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_SETTINGS);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const cache = useRef(new Map<string, Article>());
  const libraryScroll = useRef(0);
  const player = usePlayer(settings, demo);

  // Settings live on this device.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const updateSettings = useCallback((next: Partial<VoiceSettings>) => {
    setSettings((s) => {
      const merged = { ...s, ...next };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
      } catch {}
      return merged;
    });
  }, [SETTINGS_KEY]);

  const loadArticle = useCallback(async (id: string) => {
    const hit = cache.current.get(id);
    if (hit) return hit;
    if (demo) {
      const a = DEMO_ARTICLES.find((d) => d.id === id);
      if (!a) throw new Error("Not found");
      return a;
    }
    const res = await fetch(`/api/articles/${id}`);
    if (!res.ok) throw new Error("Couldn't open that article");
    const a = (await res.json()) as Article;
    cache.current.set(id, a);
    return a;
  }, [demo]);

  const openArticle = useCallback(
    (id: string | null, push = true) => {
      setOpenId((prev) => {
        if (!prev && id) libraryScroll.current = window.scrollY;
        return id;
      });
      if (push) {
        const url = id ? `${base}?a=${id}` : base;
        window.history.pushState({ a: id }, "", url);
      }
      if (!id) {
        requestAnimationFrame(() => window.scrollTo({ top: libraryScroll.current }));
        return;
      }
      window.scrollTo({ top: 0 });
      setOpen(cache.current.get(id) ?? null);
      loadArticle(id)
        .then((a) => setOpen((cur) => (cur?.id === a.id ? cur : a)))
        .catch(() => setNotice("Couldn't open that article."));
    },
    [loadArticle, base],
  );

  // Back/forward, deep links and share links.
  useEffect(() => {
    const onPop = () => {
      const id = new URLSearchParams(location.search).get("a");
      openArticle(id, false);
    };
    window.addEventListener("popstate", onPop);
    const q = new URLSearchParams(location.search);
    const shared = q.get("save") || q.get("url") || q.get("text")?.match(/https?:\/\/\S+/)?.[0];
    if (shared && !demo) {
      window.history.replaceState(null, "", "/");
      saveLink(shared);
    } else if (q.get("a")) {
      openArticle(q.get("a"), false);
    }
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveLink = useCallback(async (url: string) => {
    if (demo) {
      setNotice("The demo can't save links. Everything here is sample text.");
      return false;
    }
    setSaving(url);
    setNotice("");
    try {
      const res = await fetch("/api/articles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Couldn't save that page (error ${res.status}).`);
      setArticles((list) => [json as ArticleMeta, ...list.filter((a) => a.id !== json.id)]);
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn't save that page.");
      return false;
    } finally {
      setSaving(null);
    }
  }, [demo]);

  const removeArticle = useCallback(
    async (id: string) => {
      if (player.article?.id === id) {
        player.pause();
        player.setArticle(null);
      }
      setArticles((list) => list.filter((a) => a.id !== id));
      openArticle(null);
      cache.current.delete(id);
      if (!demo) await fetch(`/api/articles/${id}`, { method: "DELETE" });
    },
    [openArticle, player, demo],
  );

  const openMeta = articles.find((a) => a.id === openId) ?? null;

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", bounce: 0, duration: 0.5 }}>
      <LayoutGroup>
        <AnimatePresence mode="popLayout" initial={false}>
          {openId ? (
            <Reader
              key={`reader-${openId}`}
              meta={openMeta}
              article={open?.id === openId ? open : null}
              player={player}
              onBack={() => openArticle(null)}
              onDelete={removeArticle}
              demo={demo}
            />
          ) : (
            <Library
              key="library"
              articles={articles}
              saving={saving}
              notice={notice}
              onDismissNotice={() => setNotice("")}
              onSave={saveLink}
              onOpen={(id) => openArticle(id)}
              demo={demo}
              playingId={player.status === "idle" ? null : (player.article?.id ?? null)}
            />
          )}
        </AnimatePresence>
      </LayoutGroup>

      <Player
        player={player}
        settings={settings}
        candidate={openId && open?.id === openId ? open : null}
        onSpeed={(speed) => updateSettings({ speed })}
        onVoice={() => setSheet(true)}
      />

      <VoiceSheet
        open={sheet}
        settings={settings}
        onChange={updateSettings}
        onClose={() => setSheet(false)}
        onPreview={player.preview}
        demo={demo}
      />
    </MotionConfig>
  );
}
