"use client";

import { plainError } from "@/lib/plain";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig } from "motion/react";
import type { Article, ArticleMeta, ArticleState, Highlight, UserState, VoiceSettings } from "@/lib/types";
import { isBook } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/voices";
import { localPosition, spokenIndices, storePosition, usePlayer } from "@/lib/usePlayer";
import { DEMO_ARTICLES } from "@/lib/demo";
import { sameUrl } from "@/lib/urls";
import { downloadArticle, isDownloaded, registerOffline } from "@/lib/offline";
import Library, { type Tab } from "./Library";
import Reader, { setSwipeDirection } from "./Reader";
import Player, { TopProgress } from "./Player";
import EpisodeBar from "./EpisodeBar";
import { watchEpisode } from "@/lib/episode";
import VoiceSheet from "./VoiceSheet";
import Loader from "./Loader";
import Toast from "./Toast";
import { showToast } from "@/lib/toast";
import { DEFAULT_DISPLAY, loadDisplay, saveDisplay, type Display } from "@/lib/display";

type Props = {
  initialArticles: ArticleMeta[];
  initialState?: UserState;
  renderedAt?: number; // when the server made the page
  /** Public demo: sample articles, nothing saved, no Google calls. */
  demo?: boolean;
};

const emptyState: UserState = { articles: {}, feeds: [] };

export default function App({ initialArticles, initialState = emptyState, renderedAt, demo = false }: Props) {
  const SETTINGS_KEY = demo ? "reader:demo:settings" : "reader:settings";
  const base = demo ? "/demo" : "/";
  const [articles, setArticles] = useState(initialArticles);
  const [state, setState] = useState<UserState>(initialState);
  const [tab, setTab] = useState<Tab>("queue");
  const [booting, setBooting] = useState(true);
  // The opening mark plays once a visit, briefly: the queue is already there underneath it.
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("reader:booted") === "1";
      sessionStorage.setItem("reader:booted", "1");
    } catch {}
    const t = setTimeout(() => setBooting(false), seen ? 0 : 650);
    return () => clearTimeout(t);
  }, []);
  const [display, setDisplay] = useState<Display>(DEFAULT_DISPLAY);
  const displayRef = useRef(display);
  displayRef.current = display;
  useEffect(() => setDisplay(loadDisplay()), []);
  const changeDisplay = useCallback((d: Display) => {
    setDisplay(d);
    saveDisplay(d);
  }, []);
  const [openId, setOpenId] = useState<string | null>(null);
  const openIdNow = useRef(openId);
  openIdNow.current = openId;
  const openIdRef = useRef<string | null>(null);
  openIdRef.current = openId;
  // When autoplay moves on, the reader follows if it was showing the finished article.
  const follow = useRef<(from: string, to: string) => void>(() => {});
  const [open, setOpen] = useState<Article | null>(null);
  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_SETTINGS);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [download, setDownload] = useState<{ id: string; done: number; total: number } | null>(null);
  const [downloaded, setDownloaded] = useState<Record<string, boolean>>({});
  const cache = useRef(new Map<string, Article>());
  const libraryScroll = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const articlesRef = useRef(articles);
  articlesRef.current = articles;

  // ---- Synced reading state -------------------------------------------------

  const lastSync = useRef(new Map<string, number>());
  const pending = useRef(new Map<string, Partial<ArticleState>>());

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const flush = useCallback(
    (id: string) => {
      const patch = pending.current.get(id);
      clearTimeout(timers.current.get(id));
      if (!patch || demo) return;
      pending.current.delete(id);
      lastSync.current.set(id, Date.now());
      // The whole state for this article goes, and replaces what's stored, so nothing depends on the server's copy.
      const { updatedAt: _u, ...whole } = { ...stateRef.current.articles[id], ...patch };
      fetch("/api/state", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, patch: whole }),
        keepalive: true,
      }).catch(() => {});
    },
    [demo],
  );

  // Positions while listening are held here rather than redrawn and sent at every paragraph: they're
  // shown and saved when playback pauses or stops, when the app goes to the background, or at most
  // every five minutes. Each save is a storage write, and the free plan allows about 2,000 a month.
  const quiet = useRef(new Map<string, Partial<ArticleState>>());
  const POSITION_EVERY = 5 * 60_000;

  /** Update an article's state here at once and send it to the server soon; positions are held back. */
  const updateArticle = useCallback(
    (id: string, patch: Partial<ArticleState>, { soon = false, held = false } = {}) => {
      if (held) quiet.current.set(id, { ...quiet.current.get(id), ...patch });
      else
        setState((s) => ({
          ...s,
          articles: { ...s.articles, [id]: { ...s.articles[id], ...patch, updatedAt: new Date().toISOString() } },
        }));
      pending.current.set(id, { ...pending.current.get(id), ...patch });
      // Gather quick changes (several highlights, archive) into one write; positions wait longer.
      const since = Date.now() - (lastSync.current.get(id) ?? 0);
      clearTimeout(timers.current.get(id));
      if (soon && since > POSITION_EVERY) return flush(id);
      timers.current.set(id, setTimeout(() => flush(id), soon ? POSITION_EVERY - Math.min(since, POSITION_EVERY) : 1200));
    },
    [flush],
  );

  /** Show the held positions and send everything waiting. */
  const settle = useCallback(() => {
    if (quiet.current.size) {
      const held = new Map(quiet.current);
      quiet.current.clear();
      setState((s) => {
        const articles = { ...s.articles };
        for (const [id, patch] of held) articles[id] = { ...articles[id], ...patch, updatedAt: new Date().toISOString() };
        return { ...s, articles };
      });
    }
    [...pending.current.keys()].forEach(flush);
  }, [flush]);

  // Send what's waiting when the app goes to the background.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") settle();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [settle]);

  // Fetch the state when the app starts, since the page may have opened from the saved offline copy,
  // and again when you come back to it, to pick up changes made on another device.
  useEffect(() => {
    if (demo) return;
    // A page just made by the server is already up to date; one from the offline copy isn't.
    let last = renderedAt && Date.now() - renderedAt < 30_000 ? Date.now() : 0;
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 120_000) return;
      last = Date.now();
      fetch("/api/state")
        .then((r) => (r.ok ? r.json() : null))
        .then((s: UserState | null) => s && setState((cur) => mergeState(cur, s)))
        .catch(() => {});
      // Articles saved from elsewhere (the share sheet, another device) since this page was made.
      fetch("/api/articles")
        .then((r) => (r.ok ? r.json() : null))
        .then((list: ArticleMeta[] | null) => list && setArticles(list))
        .catch(() => {});
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [demo]);

  /** Where to start an article: the most recent position from this or any other device. */
  const startFor = useCallback((a: Article) => {
    const local = localPosition(a.id);
    const remote = stateRef.current.articles[a.id];
    const remoteAt = remote?.updatedAt ? Date.parse(remote.updatedAt) : 0;
    const index = remote?.pos !== undefined && remoteAt > local.at ? remote.pos : local.index;
    const order = spokenIndices(a);
    return order.includes(index) ? index : (order[0] ?? 0);
  }, []);

  // ---- Settings ---------------------------------------------------------------

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const updateSettings = useCallback(
    (next: Partial<VoiceSettings>) => {
      setSettings((s) => {
        const merged = { ...s, ...next };
        try {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
        } catch {}
        return merged;
      });
    },
    [SETTINGS_KEY],
  );

  // ---- Articles -----------------------------------------------------------------

  const loadArticle = useCallback(
    async (id: string) => {
      const hit = cache.current.get(id);
      if (hit) return hit;
      if (demo) {
        const a = DEMO_ARTICLES.find((d) => d.id === id);
        if (!a) throw new Error("Not found");
        return a;
      }
      const res = await fetch(`/api/articles/${id}`);
      if (!res.ok) throw new Error("Couldn’t open that article.");
      const a = (await res.json()) as Article;
      cache.current.set(id, a);
      return a;
    },
    [demo],
  );

  // ---- Player -------------------------------------------------------------------

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const player = usePlayer(settings, {
    demo,
    onPosition: (a, index, progress) => {
      const prev = Math.max(stateRef.current.articles[a.id]?.progress ?? 0, quiet.current.get(a.id)?.progress ?? 0);
      updateArticle(a.id, { pos: index, progress: Math.max(prev, progress) }, { soon: true, held: true });
    },
    onFinish: async (a) => {
      updateArticle(a.id, { progress: 1, finishedAt: new Date().toISOString(), archived: true, pos: 0 });
      if (!settingsRef.current.autoplay) return null;
      // Next unarchived article below this one in the queue, else the newest one. Podcasts and videos
      // are skipped: they have their own players and their notes aren't for reading aloud.
      const list = articlesRef.current.filter(
        (m) => !stateRef.current.articles[m.id]?.archived && m.id !== a.id && !m.audio && !m.video && !isBook(m),
      );
      const all = articlesRef.current;
      const after = all.slice(all.findIndex((m) => m.id === a.id) + 1);
      const next = after.find((m) => list.includes(m)) ?? list[0];
      if (!next) return null;
      try {
        const article = await loadArticle(next.id);
        follow.current(a.id, article.id);
        return { article, start: startFor(article) };
      } catch {
        return null;
      }
    },
  });

  // Held positions are shown and saved when the voice pauses or stops, or moves to another article.
  const playingId = player.article?.id;
  useEffect(() => {
    if (player.status !== "playing" && player.status !== "loading") settle();
  }, [player.status, settle]);
  useEffect(() => settle(), [playingId, settle]);

  // Only one thing plays at a time, and the bar at the bottom belongs to whichever started last: the
  // voice, an episode, or a video (which has no bar, so both stand aside).
  const [lastPlayed, setLastPlayed] = useState<"voice" | "episode" | "video">("voice");
  const beforeVideo = useRef<"voice" | "episode">("voice");
  useEffect(() => {
    const stop = (e: Event) => {
      player.pause();
      const video = (e as CustomEvent).detail === "video";
      setLastPlayed((was) => {
        if (video && was !== "video") beforeVideo.current = was;
        return video ? "video" : "episode";
      });
    };
    const voice = () => setLastPlayed("voice");
    // Once the video is closed, the paused voice or episode gets its bar back.
    const videoGone = () => setLastPlayed((was) => (was === "video" ? beforeVideo.current : was));
    window.addEventListener("reader:media-play", stop);
    window.addEventListener("reader:voice-play", voice);
    window.addEventListener("reader:video-closed", videoGone);
    return () => {
      window.removeEventListener("reader:media-play", stop);
      window.removeEventListener("reader:voice-play", voice);
      window.removeEventListener("reader:video-closed", videoGone);
    };
  }, [player]);

  // A saved episode keeps its place and progress like an article does: held while it plays, sent when
  // it pauses (or every five minutes), and done and archived when it ends.
  useEffect(() => {
    let last = { id: "", t: -1, playing: false };
    const stopWatching = watchEpisode((ep) => {
      const id = ep.info?.articleId;
      if (!id || !ep.duration) return void (last = { id: "", t: -1, playing: false });
      const t = Math.floor(ep.time);
      if (id === last.id && t === last.t && ep.playing === last.playing) return;
      const paused = last.playing && !ep.playing;
      last = { id, t, playing: ep.playing };
      if (t <= 0) return;
      // A chapter of a book: the place is the chapter and the seconds into it; progress is through the whole book.
      const chapters = ep.info?.chapters;
      const n = ep.info?.chapter;
      if (chapters && n !== undefined) {
        const before = chapters.slice(0, n).reduce((s, c) => s + (c.duration ?? 0), 0);
        const total = chapters.reduce((s, c) => s + (c.duration ?? 0), 0) || 1;
        updateArticle(id, { chapter: n, at: t, progress: Math.min(0.99, (before + t) / total) }, { held: true, soon: true });
      } else updateArticle(id, { at: t, progress: Math.min(0.99, t / ep.duration) }, { held: true, soon: true });
      if (paused) settle();
    });
    const ended = (e: Event) => {
      const id = (e as CustomEvent<string | undefined>).detail;
      if (id) updateArticle(id, { at: 0, chapter: 0, progress: 1, finishedAt: new Date().toISOString(), archived: true });
    };
    const chapter = (e: Event) => {
      const { articleId, chapter: n } = (e as CustomEvent<{ articleId?: string; chapter?: number }>).detail ?? {};
      if (articleId && n !== undefined) {
        // Held like any place: it goes with the next write, within the write budget.
        updateArticle(articleId, { chapter: n, at: 0 }, { held: true, soon: true });
      }
    };
    window.addEventListener("reader:episode-ended", ended);
    window.addEventListener("reader:episode-chapter", chapter);
    return () => {
      stopWatching();
      window.removeEventListener("reader:episode-ended", ended);
      window.removeEventListener("reader:episode-chapter", chapter);
    };
  }, [updateArticle, settle]);


  // ---- Navigation --------------------------------------------------------------

  const openArticle = useCallback(
    (id: string | null, push = true) => {
      // Where the list was, read now: before the page is scrolled to the top for the article.
      if (!openIdNow.current && id) libraryScroll.current = window.scrollY;
      openIdNow.current = id;
      setOpenId(id);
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
        .then((a) => {
          setOpen((cur) => (cur?.id === a.id ? cur : a));
          // Have the first paragraph's audio ready by the time Listen is tapped.
          // Ready the voice for articles; a book is mostly read, so its voice waits for Listen.
          if (player.article?.id !== a.id && a.domain !== "gutenberg.org") player.prefetch(a, startFor(a));
        })
        .catch(() => setNotice("Couldn’t open that article."));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadArticle, base, player.prefetch, startFor],
  );

  follow.current = (from, to) => {
    if (openIdRef.current !== from) return;
    window.history.replaceState({ a: to }, "", `${base}?a=${to}`);
    openArticle(to, false);
  };

  /** A PDF from the phone: read in the browser, then saved like an article. */
  const saveFile = useCallback(
    async (file: File) => {
      if (demo) {
        setNotice("The demo can’t save files. Everything here is sample text.");
        return false;
      }
      setSaving(file.name);
      setNotice("");
      setTab("queue");
      try {
        const { readPdf } = await import("@/lib/pdf");
        const doc = await readPdf(file);
        if (!doc.blocks.length) throw new Error("There’s no text to read in that PDF. It may be a scan.");
        const res = await fetch("/api/articles", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ document: { ...doc, name: file.name } }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Couldn’t save that PDF (error ${res.status}).`);
        setArticles((list) => [json as ArticleMeta, ...list.filter((a) => a.id !== json.id)]);
        return true;
      } catch (err) {
        setNotice(plainError(err instanceof Error ? err.message : undefined, "Couldn’t read that PDF."));
        return false;
      } finally {
        setSaving(null);
      }
    },
    [demo],
  );

  const lastSaved = useRef<string | null>(null);

  // ---- Preview: a post from Feeds or Discover, read before deciding to keep it ----------------
  const [preview, setPreview] = useState<{ meta: ArticleMeta; article: Article | null; url: string; feed?: string } | null>(null);

  const openPreview = useCallback(
    (item: { url: string; title: string; site?: string; image?: string; feed?: string }) => {
      const saved = articlesRef.current.find((a) => a.url && sameUrl(a.url) === sameUrl(item.url));
      if (saved) return openArticle(saved.id);
      if (demo) return void window.open(item.url, "_blank", "noopener");
      const id = `preview-${Math.abs([...item.url].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`;
      const meta: ArticleMeta = {
        id,
        url: item.url,
        title: item.title,
        site: item.site ?? "",
        domain: "",
        image: item.image,
        wordCount: 0,
        minutes: 0,
        savedAt: new Date().toISOString(),
      };
      setPreview({ meta, article: null, url: item.url, feed: item.feed });
      libraryScroll.current = window.scrollY;
      setOpenId(id);
      window.history.pushState({ a: null }, "", `${base}?a=${id}`);
      window.scrollTo({ top: 0 });
      const q = new URLSearchParams({ url: item.url, ...(item.feed ? { feed: item.feed } : {}) });
      fetch(`/api/articles/preview?${q}`)
        .then(async (r) => {
          const json = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(json.error || "Couldn’t open that page.");
          const a = { ...(json as Article), id };
          setPreview((cur) => (cur?.meta.id === id ? { ...cur, meta: { ...meta, ...withoutBlocks(a), id }, article: a } : cur));
        })
        .catch((err) => {
          setPreview((cur) => (cur?.meta.id === id ? null : cur));
          setOpenId((cur) => (cur === id ? null : cur));
          setNotice(plainError(err instanceof Error ? err.message : undefined, "Couldn’t open that page."));
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demo, base],
  );

  /** Keep the article being previewed: it's saved, and the view becomes the saved article. */
  const keepPreview = useCallback(
    async (listenFrom?: number) => {
      const p = previewRef.current;
      if (!p) return;
      lastSaved.current = null;
      const ok = await saveLinkRef.current(p.url, { feed: p.feed });
      const id = lastSaved.current as string | null;
      if (!ok || !id) return;
      setPreview(null);
      window.history.replaceState({ a: id }, "", `${base}?a=${id}`);
      openArticle(id, false);
      if (listenFrom !== undefined) {
        const a = await loadArticle(id).catch(() => null);
        if (a) player.listen(a, listenFrom);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, openArticle, loadArticle],
  );
  const previewRef = useRef(preview);
  previewRef.current = preview;

  const inFlight = useRef(new Set<string>());
  const saveLink = useCallback(
    async (url: string, { openAfter = false, feed, extra, speak = false }: { openAfter?: boolean; feed?: string; extra?: Record<string, string>; speak?: boolean } = {}) => {
      if (speak) player.unlock(); // still inside the tap: lets the voice start once the book has loaded
      if (demo) {
        setNotice("The demo can’t save links. Everything here is sample text.");
        return false;
      }
      // Already on its way: a second tap doesn't send it again.
      if (inFlight.current.has(url)) return false;
      inFlight.current.add(url);
      setSaving(url);
      setNotice("");
      try {
        const res = await fetch("/api/articles", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...extra, url, feed }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Couldn’t save that page (error ${res.status}).`);
        setArticles((list) => [json as ArticleMeta, ...list.filter((a) => a.id !== json.id)]);
        lastSaved.current = json.id;
        if (openAfter) {
          if (!extra) setTab("queue"); // from the Library: back returns to the Library
          openArticle(json.id);
          // Listen on a book with no recording: the AI voice reads it, from where you'd got to.
          if (speak)
            loadArticle(json.id)
              .then((a) => player.listen(a, Math.max(0, localPosition(a.id).index)))
              .catch(() => {});
        }
        return true;
      } catch (err) {
        setNotice(plainError(err instanceof Error ? err.message : undefined, "Couldn’t save that page."));
        return false;
      } finally {
        inFlight.current.delete(url);
        setSaving(null);
      }
    },
    [demo, openArticle, player, loadArticle],
  );
  const saveLinkRef = useRef(saveLink);
  saveLinkRef.current = saveLink;

  // Back/forward, deep links and share links.
  useEffect(() => {
    const onPop = () => {
      const id = new URLSearchParams(location.search).get("a");
      openArticle(id, false);
    };
    window.addEventListener("popstate", onPop);
    const q = new URLSearchParams(location.search);
    const shared = q.get("save") || q.get("url") || q.get("text")?.match(/https?:\/\/\S+/)?.[0];
    const follow = q.getAll("feed");
    if (follow.length && !demo) {
      // A link that follows feeds (?feed=…&feed=…), and can queue articles too (&save=…&save=…).
      window.history.replaceState(null, "", "/");
      const saves = q.getAll("save");
      (async () => {
        for (const url of saves) await saveLink(url);
        for (const url of follow) {
          const json = await fetch("/api/feeds", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ url }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          if (json?.feeds) {
            setState((cur) => {
              const known = new Set((json.feeds as UserState["feeds"]).map((f) => f.url));
              return { ...cur, feeds: [...json.feeds, ...cur.feeds.filter((f) => !known.has(f.url))] };
            });
          }
        }
        setTab("feeds");
      })();
    } else if (shared && !demo) {
      window.history.replaceState(null, "", "/");
      saveLink(shared);
    } else if (q.get("a")) {
      openArticle(q.get("a"), false);
    }
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const removeArticle = useCallback(
    async (id: string) => {
      if (player.article?.id === id) {
        player.pause();
        player.setArticle(null);
      }
      setArticles((list) => list.filter((a) => a.id !== id));
      setState((s) => {
        const { [id]: _gone, ...rest } = s.articles;
        return { ...s, articles: rest };
      });
      if (openIdRef.current === id) openArticle(null);
      cache.current.delete(id);
      if (!demo) await fetch(`/api/articles/${id}`, { method: "DELETE" });
    },
    [openArticle, player, demo],
  );

  const toggleArchive = useCallback(
    (id: string) => {
      const archived = !stateRef.current.articles[id]?.archived;
      updateArticle(id, archived ? { archived } : { archived, finishedAt: undefined });
    },
    [updateArticle],
  );

  /** Archive or move back, with Undo. From an open article, archiving also closes it. */
  const archiveWithUndo = useCallback(
    (id: string, fromReader = false) => {
      const was = Boolean(stateRef.current.articles[id]?.archived);
      toggleArchive(id);
      if (fromReader && !was) openArticle(null);
      showToast(was ? "Moved back to the queue" : "Archived", () => toggleArchive(id));
    },
    [toggleArchive, openArticle],
  );

  // ---- Highlights ----------------------------------------------------------------

  const setHighlights = useCallback(
    (id: string, highlights: Highlight[]) => updateArticle(id, { highlights }),
    [updateArticle],
  );

  // ---- Offline -------------------------------------------------------------------

  useEffect(() => {
    if (demo) return;
    registerOffline();
    setDownloaded(Object.fromEntries(initialArticles.map((a) => [a.id, isDownloaded(a.id)])));
  }, [demo, initialArticles]);

  const startDownload = useCallback(async (a: Article) => {
    setDownload({ id: a.id, done: 0, total: spokenIndices(a).length });
    try {
      await downloadArticle(a, settingsRef.current, (done, total) => setDownload({ id: a.id, done, total }));
      setDownloaded((d) => ({ ...d, [a.id]: true }));
      showToast("Saved for offline");
    } catch (err) {
      showToast(plainError(err instanceof Error ? err.message : undefined, "Couldn’t save that article for offline."));
    } finally {
      setDownload(null);
    }
  }, []);

  // ---- Render --------------------------------------------------------------------

  const inPreview = Boolean(preview && openId === preview.meta.id);
  const openMeta = inPreview ? preview!.meta : (articles.find((a) => a.id === openId) ?? null);
  const counts = useMemo(() => {
    const archived = articles.filter((a) => state.articles[a.id]?.archived).length;
    const books = articles.filter((a) => !state.articles[a.id]?.archived && isBook(a)).length;
    return { queue: articles.length - archived - books, library: 0, archive: archived, discover: 0, feeds: state.feeds.length };
  }, [articles, state]);

  const setFeedSort = useCallback((feedSort: Display["feedSort"]) => changeDisplay({ ...displayRef.current, feedSort }), [changeDisplay]);
  const setFeeds = useCallback((feeds: UserState["feeds"]) => setState((s) => ({ ...s, feeds })), []);
  const clearNotice = useCallback(() => setNotice(""), []);
  const openSheet = useCallback(() => setSheet(true), []);

  /** Remember a place in an article chosen outside the player (the speed reader), here and on the server. */
  const rememberPosition = useCallback(
    (id: string, block: number) => {
      storePosition(id, block);
      const a = cache.current.get(id);
      const progress = a ? block / Math.max(1, a.blocks.length - 1) : 0;
      const prev = stateRef.current.articles[id]?.progress ?? 0;
      updateArticle(id, { pos: block, progress: Math.max(prev, progress) }, { soon: true });
    },
    [updateArticle],
  );

  /** The next or previous article in the same list (queue or archive) as the one open. */
  const swipeArticle = useCallback(
    (direction: 1 | -1) => {
      if (!openId) return;
      const archived = Boolean(stateRef.current.articles[openId]?.archived);
      const list = articles.filter(
        (a) => Boolean(stateRef.current.articles[a.id]?.archived) === archived && (archived || !isBook(a)),
      );
      const i = list.findIndex((a) => a.id === openId);
      const next = list[i + direction];
      if (!next) return;
      setSwipeDirection(direction);
      window.history.replaceState({ a: next.id }, "", `${base}?a=${next.id}`);
      openArticle(next.id, false);
    },
    [openId, articles, base, openArticle],
  );

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", bounce: 0, duration: 0.35 }}>
      <TopProgress player={player} hidden={lastPlayed !== "voice"} />
      <Toast />
      {/* First in the page, so it covers everything from the very first paint. */}
      <AnimatePresence>{booting ? <Loader /> : null}</AnimatePresence>
        <AnimatePresence mode="popLayout" initial={false}>
          {openId ? (
            <Reader
              key={`reader-${openId}`}
              meta={openMeta}
              article={inPreview ? preview!.article : open?.id === openId ? open : null}
              articleState={state.articles[openId]}
              player={player}
              onBack={() => openArticle(null)}
              backTo={({ queue: "Queue", library: "Library", archive: "Archive", discover: "Discover", feeds: "Feeds" } as const)[tab]}
              onDelete={removeArticle}
              onArchive={(id) => archiveWithUndo(id, true)}
              onHighlights={setHighlights}
              download={download?.id === openId ? download : null}
              downloaded={Boolean(downloaded[openId])}
              onDownload={startDownload}
              startFor={startFor}
              onSettings={openSheet}
              onPosition={rememberPosition}
              onSwipe={swipeArticle}
              demo={demo}
              voiceSpeed={settings.speed}
              onVoiceSpeed={(speed) => updateSettings({ speed })}
              onKeep={inPreview ? keepPreview : undefined}
            />
          ) : (
            <Library
              key="library"
              tab={tab}
              onTab={setTab}
              counts={counts}
              articles={articles}
              states={state.articles}
              feeds={state.feeds}
              onFeeds={setFeeds}
              feedSort={display.feedSort}
              onFeedSort={setFeedSort}
              saving={saving}
              notice={notice}
              onDismissNotice={clearNotice}
              onSave={saveLink}
              onPreview={openPreview}
              onSaveFile={saveFile}
              onOpen={openArticle}
              onArchive={archiveWithUndo}
              onDelete={removeArticle}
              onSettings={openSheet}
              demo={demo}
              playingId={player.status === "idle" ? null : (player.article?.id ?? null)}
            />
          )}
        </AnimatePresence>

      {/* An episode playing elsewhere; hidden while the voice's own bar is up or its article is open. */}
      <EpisodeBar
        hidden={lastPlayed === "video" || (lastPlayed === "voice" && Boolean(player.article && player.status !== "idle"))}
        openId={openId}
        onOpen={(id) => openArticle(id)}
        raised={Boolean(openId)}
      />

      <Player
        player={player}
        // Not over an open book: its own controls play and pause the voice, and the page shows where it is.
        hidden={lastPlayed !== "voice" || Boolean(openId && openId === player.article?.id)}
        settings={settings}
        onSpeed={(speed) => updateSettings({ speed })}
        raised={Boolean(openId)}
      />

      <VoiceSheet
        open={sheet}
        settings={settings}
        onChange={updateSettings}
        onClose={() => setSheet(false)}
        onPreview={player.preview}
        display={display}
        onDisplay={changeDisplay}
        archived={counts.archive}
        onArchive={() => {
          setSheet(false);
          setTab("archive");
        }}
        demo={demo}
      />
    </MotionConfig>
  );
}

/** Take the server's copy, keeping anything this device changed more recently. */
function mergeState(local: UserState, remote: UserState): UserState {
  const articles = { ...remote.articles };
  for (const [id, mine] of Object.entries(local.articles)) {
    const theirs = remote.articles[id];
    if (!theirs || Date.parse(mine.updatedAt ?? "0") > Date.parse(theirs.updatedAt ?? "0")) articles[id] = mine;
  }
  // A feed added on this device in the last few minutes stays even if the server's list hasn't caught up.
  const known = new Set(remote.feeds.map((f) => f.url));
  const recent = local.feeds.filter((f) => !known.has(f.url) && Date.now() - Date.parse(f.addedAt ?? "0") < 10 * 60_000);
  return { articles, feeds: [...remote.feeds, ...recent] };
}

const withoutBlocks = ({ blocks: _b, ...meta }: Article): ArticleMeta => meta;
