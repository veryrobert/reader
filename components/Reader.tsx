"use client";

import Img from "./Img";
import { mergeHighlights } from "@/lib/highlights";
import { recordingChapterFor, shortChapter } from "@/lib/chapters";
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, ArrowUpRight, CaretLeft, CaretRight, ListBullets, NotePencil, Headphones, Scroll, BookOpenText, CheckCircle, DotsThree, DownloadSimple, Export, FilePdf, Gauge, Highlighter, Pause, Play, Plus, TextAa, Clock, Trash, TrayArrowUp, SkipBack, SkipForward, Copy, FastForward, Moon, Waveform, Stop } from "@phosphor-icons/react";
import Favicon from "./Favicon";
import Sheet from "./Sheet";
import { useScrollChrome } from "@/lib/useScrollChrome";
import CoverArt, { usesCoverArt } from "./CoverArt";
import SpeedReader from "./SpeedReader";
import EpisodePlayer from "./EpisodePlayer";
import Audiobook from "./Audiobook";
import ReadingBar, { type NowPlaying } from "./ReadingBar";
import { chapterInfo, episode, savedChapter, useEpisode } from "@/lib/episode";
import { SPEEDS } from "@/lib/voices";
import { drawDraft, justMarked, marking, watchMarking } from "@/lib/marking";
import BookCover, { sized } from "./BookCover";
import { bookSections, blockWords, opener, isSceneBreak } from "@/lib/chapters";
import type {
  Article,
  ArticleMeta,
  ArticleState,
  Block,
  Highlight,
  Link,
} from "@/lib/types";
import { savedPosition, useSpokenWord, type Player, type WordStore } from "@/lib/usePlayer";
import { tokenize } from "@/lib/words";
import { sameImage } from "@/lib/urls";
import { withUrlLinks } from "@/lib/linkify";
import { highlightsMarkdown } from "@/lib/highlights";
import { HL_ORDER, hlEdge, hlWash, type HlColor } from "@/lib/colors";

type Props = {
  meta: ArticleMeta | null;
  article: Article | null;
  articleState?: ArticleState;
  player: Player;
  onBack: () => void;
  backTo?: string; // the place back returns to, named on the button
  onDelete: (id: string) => void;
  onArchive: (id: string) => void;
  onHighlights: (id: string, list: Highlight[]) => void;
  download: { done: number; total: number } | null;
  downloaded: boolean;
  onDownload: (a: Article) => void;
  startFor: (a: Article) => number;
  onSettings: () => void;
  onPosition: (id: string, block: number) => void;
  onSwipe: (direction: 1 | -1) => void;
  /** Set when previewing a post from Feeds or Discover: keeps it, then listens from a paragraph if given. */
  onKeep?: (listenFrom?: number) => void;
  demo?: boolean;
  voiceSpeed?: number; // the AI voice's speed
  onVoiceSpeed?: (speed: number) => void;
};

type Range = {
  start: number;
  end: number;
  id: string;
  note?: string;
  color?: string;
};

const COLOR_KEY = "reader:hl-color";
const NO_RANGES: Range[] = [];
const NO_LINKS: Link[] = [];

let swipeDirection = 0;
/** Set just before swiping to another article, so it slides in from that side. */
export function setSwipeDirection(d: 1 | -1) {
  swipeDirection = d;
}
function takeSwipeDirection() {
  const d = swipeDirection;
  swipeDirection = 0;
  return d;
}

const newId = () => Math.random().toString(36).slice(2, 10);

/** A book's length for its byline: its recording, else its reading time, in hours past ninety minutes. */
const bookTime = (a: ArticleMeta) => {
  const min = a.duration ? a.duration / 60 : a.minutes;
  if (!min) return "";
  return min < 90 ? `${Math.round(min)} min` : `${Math.round(min / 60)} hours`;
};

const dateFmt = new Intl.DateTimeFormat("en-IE", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const Reader = forwardRef<HTMLDivElement, Props>(function Reader(
  {
    meta,
    article,
    articleState,
    player,
    onBack,
    backTo,
    onDelete,
    onArchive,
    onHighlights,
    download,
    downloaded,
    onDownload,
    startFor,
    onSettings,
    onPosition,
    onSwipe,
    onKeep,
    demo = false,
    voiceSpeed = 1,
    onVoiceSpeed,
  },
  ref,
) {
  // A book's recording can be added after its text was first fetched (and cached): take it from the list.
  const info = article && meta?.chapters && !article.chapters ? { ...article, audio: meta.audio, duration: meta.duration, chapters: meta.chapters } : (article ?? meta);
  const [confirm, setConfirm] = useState(false);
  const lastScroll = useRef(0);
  const following = useRef(0);
  const blockRefs = useRef<(HTMLElement | null)[]>([]);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [selection, setSelection] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [editing, setEditing] = useState<string | null>(null);
  // A touch screen, where the system shows its own menu beside a selection.
  const [coarse, setCoarse] = useState(false);
  useEffect(() => setCoarse(Boolean(window.matchMedia?.("(pointer: coarse)").matches)), []);
  const [listOpen, setListOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [speed, setSpeed] = useState<{ block: number; resume: boolean } | null>(
    null,
  );
  const swiping = useRef(false);

  useScrollChrome();
  // Which side this article came in from, when reached by swiping.
  const [enterFrom] = useState(() => takeSwipeDirection());
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);
  const menuOpen = useRef(false);
  menuOpen.current = menu;
  const [shared, setShared] = useState(false);
  const [lastColor, setLastColor] = useState<HlColor>("yellow");
  useEffect(() => {
    try {
      const c = localStorage.getItem(COLOR_KEY) as HlColor | null;
      if (c && HL_ORDER.includes(c)) setLastColor(c);
    } catch {}
  }, []);

  const openSpeed = () => {
    if (active >= 0) return setSpeed({ block: active, resume: false });
    // Otherwise where the speed reader was left, or failing that the first paragraph on screen (in pages,
    // the first on this page).
    const i =
      pagedRef.current && firstShown.current >= 0
        ? firstShown.current
        : blockRefs.current.findIndex((el) => el && el.getBoundingClientRect().bottom > 80);
    setSpeed({ block: Math.max(0, i), resume: true });
  };
  const highlights = articleState?.highlights ?? [];
  const archived = Boolean(articleState?.archived);

  // Show a "Highlight" button under any text you select in the article.
  // On a touch screen the text is marked by press and drag (lib/marking), not the system's selection.
  const draft = useRef<globalThis.Range | null>(null);
  const cleared = useRef(0);
  const marked = (): globalThis.Range | null => {
    if (draft.current) return draft.current;
    const sel = window.getSelection();
    return sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0) : null;
  };
  const clearMarks = useCallback(() => {
    if (draft.current) cleared.current = Date.now();
    draft.current = null;
    drawDraft(null);
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  }, []);
  useEffect(() => {
    const body = bodyRef.current;
    if (!coarse || !body) return;
    const stop = watchMarking(
      body,
      (r) => {
        draft.current = r;
        const rect = r.getBoundingClientRect();
        setSelection({ x: rect.left + rect.width / 2, y: rect.bottom });
      },
      () => {
        draft.current = null;
        setSelection(null);
      },
    );
    // A tap anywhere but the bar lets the marked words go.
    const onDown = (e: PointerEvent) => {
      if (!draft.current || marking.on) return;
      if ((e.target as HTMLElement).closest("[data-mark-bar]")) return;
      clearMarks();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      stop();
      document.removeEventListener("pointerdown", onDown, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coarse, article, clearMarks]);
  useEffect(() => {
    const onChange = () => {
      if (draft.current) return;
      const sel = window.getSelection();
      const body = bodyRef.current;
      if (!sel || sel.isCollapsed || !sel.rangeCount || !body)
        return setSelection(null);
      const range = sel.getRangeAt(0);
      if (!body.contains(range.commonAncestorContainer))
        return setSelection(null);
      const rect = range.getBoundingClientRect();
      setSelection({ x: rect.left + rect.width / 2, y: rect.bottom });
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);

  const saveSelection = useCallback(
    (color: HlColor) => {
      const range = marked();
      if (!range || !article) return;
      const added: Highlight[] = [];
      article.blocks.forEach((b, i) => {
        const el = blockRefs.current[i];
        if (
          !el ||
          b.type === "img" ||
          b.type === "pre" ||
          !range.intersectsNode(el)
        )
          return;
        const offset = (node: Node, off: number) => {
          const r = document.createRange();
          r.setStart(el, 0);
          r.setEnd(node, off);
          return r.toString().length;
        };
        let start = el.contains(range.startContainer)
          ? offset(range.startContainer, range.startOffset)
          : 0;
        let end = el.contains(range.endContainer)
          ? offset(range.endContainer, range.endOffset)
          : b.text.length;
        // Snap to whole words.
        while (start > 0 && /\S/.test(b.text[start - 1])) start--;
        while (end < b.text.length && /\S/.test(b.text[end])) end++;
        const text = b.text.slice(start, end).trim();
        if (text)
          added.push({
            id: newId(),
            block: i,
            start,
            end,
            text,
            color,
            createdAt: new Date().toISOString(),
          });
      });
      clearMarks();
      setLastColor(color);
      try {
        localStorage.setItem(COLOR_KEY, color);
      } catch {}
      if (!added.length) return undefined;
      const merged = mergeHighlights(highlights, added, (i) => article.blocks[i].text);
      onHighlights(article.id, merged);
      // The highlight that now covers the first new one: a fresh one, or the one it joined.
      return merged.find((h) => h.block === added[0].block && h.start <= added[0].start && h.end >= added[0].end)?.id;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [article, highlights, onHighlights, clearMarks],
  );

  const updateHighlight = (id: string, patch: Partial<Highlight> | null) => {
    if (!info) return;
    const next =
      patch === null
        ? highlights.filter((h) => h.id !== id)
        : highlights.map((h) => (h.id === id ? { ...h, ...patch } : h));
    onHighlights(info.id, next);
  };

  const editingHighlight = highlights.find((h) => h.id === editing);

  // Stable pieces for the paragraphs, so a paragraph only redraws when something about it changes.
  const rangesByBlock = useMemo(() => {
    const map = new Map<number, Range[]>();
    for (const h of highlights) {
      const list = map.get(h.block) ?? [];
      list.push({
        start: h.start,
        end: h.end,
        id: h.id,
        note: h.note,
        color: h.color,
      });
      map.set(h.block, list);
    }
    return map;
  }, [highlights]);
  // Articles saved before links were kept get them from the server, once per article.
  const [fetchedLinks, setFetchedLinks] = useState<Record<number, Link[]>>({});
  useEffect(() => {
    setFetchedLinks({});
    if (
      !article ||
      demo ||
      article.video ||
      article.audio ||
      article.domain === "gutenberg.org" ||
      article.domain === "librivox.org" ||
      !article.url.startsWith("http") ||
      article.blocks.some((b) => b.links)
    )
      return;
    let gone = false;
    fetch(`/api/articles/${article.id}/links`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (j: { links?: Record<number, Link[]> } | null) =>
          !gone && j?.links && setFetchedLinks(j.links),
      )
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [article, demo]);
  // Saved links, plus addresses written out in the text, made tappable.
  const linksByBlock = useMemo(
    () =>
      (article?.blocks ?? []).map((b, i) =>
        withUrlLinks(b.text, b.links ?? fetchedLinks[i]),
      ),
    [article, fetchedLinks],
  );

  const registerBlock = useCallback((i: number, el: HTMLElement | null) => {
    blockRefs.current[i] = el;
  }, []);
  // A podcast or video has its own player; a book's text can still be read aloud beside its recording.
  const recordedBook = info?.domain === "gutenberg.org";
  const media = Boolean((info?.audio && !recordedBook) || info?.video);
  const live = useRef({ article, player, keep: onKeep, media });
  live.current = { article, player, keep: onKeep, media };
  // Double-tap a paragraph to listen from there; a single tap only brings the bars back.
  const lastTap = useRef({ i: -1, at: 0 });
  const tapBlock = useCallback((i: number) => {
    if (!window.getSelection()?.isCollapsed || swiping.current || justMarked()) return;
    const now = Date.now();
    const double = lastTap.current.i === i && now - lastTap.current.at < 400;
    lastTap.current = double ? { i: -1, at: 0 } : { i, at: now };
    if (!double) return;
    const { article: a, player: p, keep, media: m } = live.current;
    if (m) return; // show notes aren't read aloud
    if (keep)
      keep(i); // a preview is kept before it's read aloud
    else if (a) p.listen(a, i);
  }, []);

  const isLive = Boolean(
    article && player.article?.id === article.id && player.status !== "idle",
  );
  const active = isLive ? player.index : -1;

  // ---- Books: one chapter at a time, with the place kept -----------------------------------------
  const sections = useMemo(
    () =>
      article &&
      article.domain === "gutenberg.org" &&
      article.blocks.length > 60
        ? bookSections(article.blocks, { title: article.title, author: article.author })
        : null,
    [article],
  );
  const [chapter, setChapter] = useState(0);
  // Books turn page by page, like a Kindle, unless you've chosen to scroll.
  const [pagesPref, setPagesPref] = useState(() => {
    try {
      return localStorage.getItem("reader:pages") !== "0";
    } catch {
      return true;
    }
  });
  const pagedOn = Boolean(sections) && pagesPref;
  const pagedRef = useRef(pagedOn);
  pagedRef.current = pagedOn;
  const [page, setPage] = useState(0);
  // In pages the bottom bar steps aside; a tap in the middle of the page brings it back.
  const [barsShown, setBarsShown] = useState(true);
  // A book with a recording has two views: the text to read, and the recording to listen to. Listen from
  // the book's page opens the recording; otherwise the view you last used.
  const [mode, setMode] = useState<"read" | "listen">(() => {
    try {
      const t = (article ?? meta)?.title;
      if (t && sessionStorage.getItem("reader:listen") === t) return "listen";
      return localStorage.getItem(`reader:mode:${(article ?? meta)?.id}`) === "listen" ? "listen" : "read";
    } catch {
      return "read";
    }
  });
  const pickMode = (m: "read" | "listen") => {
    // Back to reading: the same page as before.
    if (m === "read") want.current = { page: pageRef.current };
    setMode(m);
    try {
      localStorage.setItem(`reader:mode:${(article ?? meta)?.id}`, m);
    } catch {}
    window.scrollTo({ top: 0 });
  };
  const pageRef = useRef(0);
  // A book with text and a recording: Read and Listen are separate views.
  const twoViews = Boolean(sections && info?.chapters?.length);
  // In Listen: the LibriVox recording, or the AI voice reading the text.
  const [voiceKind, setVoiceKindState] = useState<"recording" | "ai">(() => {
    try {
      return localStorage.getItem(`reader:voice:${(article ?? meta)?.id}`) === "ai" ? "ai" : "recording";
    } catch {
      return "recording";
    }
  });
  const setVoiceKind = (k: "recording" | "ai") => {
    setVoiceKindState(k);
    try {
      localStorage.setItem(`reader:voice:${(article ?? meta)?.id}`, k);
    } catch {}
  };
  // Listening happens in the bar along the bottom; the text stays on screen.
  const listenView = false && twoViews && mode === "listen";
  pageRef.current = page;
  const boxRef = useRef<HTMLDivElement | null>(null);
  const topNavRef = useRef<HTMLElement | null>(null);
  const placeRef = useRef<HTMLDivElement | null>(null);
  const [boxH, setBoxH] = useState(0);
  // Where to land once a chapter has been laid out in pages: a paragraph, its last page, or its start.
  const want = useRef<{ block?: number; part?: number; last?: boolean; page?: number } | null>(null);
  const firstShown = useRef(-1);
  const turned = useRef(false);
  const firstPart = useRef(0); // how far into the first paragraph on the page it begins
  const [layoutTick, setLayoutTick] = useState(0);
  const GAP = 48;
  const stride = () => (boxRef.current?.clientWidth ?? 0) + GAP;
  /** The page a paragraph starts on, from where its first line sits in the columns. */
  const pageOf = (i: number) => {
    const inner = bodyRef.current;
    const r = blockRefs.current[i]?.getClientRects()[0];
    if (!inner || !r || !stride()) return 0;
    return Math.max(0, Math.floor((r.left - inner.getBoundingClientRect().left + 1) / stride()));
  };
  /** The page showing a given share of a paragraph that runs over several pages (0 = where it starts). */
  const pageAt = (i: number, part: number) => {
    const inner = bodyRef.current;
    const rs = blockRefs.current[i]?.getClientRects();
    if (!inner || !rs?.length || !stride()) return pageOf(i);
    const r = rs[Math.min(rs.length - 1, Math.round(part * rs.length))];
    return Math.max(0, Math.floor((r.left - inner.getBoundingClientRect().left + 1) / stride()));
  };
  const pageCount = () => {
    const inner = bodyRef.current;
    return inner && stride() ? Math.max(1, Math.ceil((inner.scrollWidth + GAP - 2) / stride())) : 1;
  };
  /** The page fills the screen under the top bar. */
  const topOffset = () => (topNavRef.current?.offsetHeight ?? 56) + 4;
  const alignPages = () => {
    const box = boxRef.current;
    if (box) window.scrollTo({ top: window.scrollY + box.getBoundingClientRect().top - topOffset() });
  };
  const pagesAligned = () => {
    const box = boxRef.current;
    return !box || Math.abs(box.getBoundingClientRect().top - topOffset()) < 8;
  };
  const showBlockScroll = (i: number) => {
    const el = blockRefs.current[i];
    if (el) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 90 });
  };
  /** Shows a paragraph: its page, or scrolled to the middle of the screen. */
  const showBlock = (i: number, smooth = false) => {
    if (pagedRef.current) {
      setPage(pageOf(i));
      alignPages();
    } else blockRefs.current[i]?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
  };
  const [contents, setContents] = useState(false);
  const [left, setLeft] = useState<{ min: number; pct: number } | null>(null);
  const sectionOf = useCallback(
    (i: number) =>
      sections
        ? Math.max(
            0,
            sections.findIndex((s) => i >= s.start && i < s.end),
          )
        : 0,
    [sections],
  );
  // Words before each block, for how far through the book a place is.
  const before = useMemo(() => {
    if (!article) return null;
    const acc: number[] = [];
    let n = 0;
    for (const b of article.blocks) {
      acc.push(n);
      n += blockWords(b);
    }
    acc.push(n);
    return acc;
  }, [article, sections]);
  // Open where you left off.
  const opened = useRef<string | null>(null);
  // An article opens where you'd read to (not where the voice would start: that's the first paragraph).
  useEffect(() => {
    if (!article || sections || opened.current === article.id) return;
    opened.current = article.id;
    const reached = savedPosition(article.id) >= 0 || articleState?.pos !== undefined;
    const at = startFor(article);
    if (!reached || at < 2) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = blockRefs.current[at];
        if (el) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 90 });
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article, sections, startFor]);
  useEffect(() => {
    if (!article || !sections || opened.current === article.id) return;
    opened.current = article.id;
    const at = startFor(article);
    const n = sectionOf(at);
    setChapter(n);
    // Only a place you've actually reached, not the first paragraph the voice would start from.
    const reached = savedPosition(article.id) >= 0 || articleState?.pos !== undefined;
    if (pagedRef.current) {
      // How far into that paragraph the page began, so a paragraph running over pages reopens on the right one.
      let part = 0;
      try {
        const saved = JSON.parse(localStorage.getItem(`reader:part:${article.id}`) ?? "null");
        if (saved?.block === at) part = Number(saved.part) || 0;
      } catch {}
      want.current = reached && at > sections[n].start + 1 ? { block: at, part } : {};
      return;
    }
    if (reached && at > sections[n].start + 1)
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          {
            const el = blockRefs.current[at];
            if (el) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 90 });
          },
        ),
      );
  }, [article, sections, sectionOf, startFor]);
  // Listening carries on into the next chapter.
  // Only when the voice moves on from one chapter into another: not on opening, and not when you've
  // gone to read somewhere else while it plays.
  const lastActive = useRef(-1);
  useEffect(() => {
    const prev = lastActive.current;
    lastActive.current = active;
    if (!sections || active < 0 || prev < 0 || sectionOf(prev) === sectionOf(active)) return;
    setChapter((c) => (c === sectionOf(prev) ? sectionOf(active) : c));
    if (pagedRef.current) {
      want.current = { block: active };
      return;
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => blockRefs.current[active]?.scrollIntoView({ block: "center" })),
    );
  }, [active, sections, sectionOf]);
  // The headings a chapter opens with, set as one opening: a small label and the title.
  const openingHeads = useMemo(() => {
    if (!sections || !article) return null;
    const s = sections[chapter];
    let k = s.start;
    while (k < s.end && article.blocks[k].type === "h") k++;
    return k > s.start ? { from: s.start, to: k, ...opener(s.heads ?? []) } : null;
  }, [sections, article, chapter]);
  const jumped = useRef(false);
  const goTo = useCallback(
    (n: number, block?: number) => {
      if (!sections || !article) return;
      jumped.current = n !== chapter;
      if (pagedRef.current) {
        want.current ??= { block };
        setLayoutTick((t) => t + 1);
      }
      setChapter(n);
      setContents(false);
      const at = block ?? sections[n].start;
      onPosition?.(article.id, at);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (pagedRef.current) return alignPages();
          const el =
            block !== undefined ? blockRefs.current[block] : bodyRef.current;
          if (el)
            window.scrollTo({
              top: window.scrollY + el.getBoundingClientRect().top - 90,
            });
        }),
      );
    },
    [sections, article, onPosition, chapter],
  );
  // While reading: keep the place, and work out the time left in the chapter.
  useEffect(() => {
    if (!article || !before || pagedOn) return;
    // An article is one long section.
    const s = sections ? sections[chapter] : { start: 0, end: article.blocks.length };
    let raf = 0;
    let saved = -1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      raf = 0;
      let first = s.start;
      for (let i = s.start; i < s.end; i++) {
        const el = blockRefs.current[i];
        if (el && el.getBoundingClientRect().bottom > 90) {
          first = i;
          break;
        }
      }
      const total = before[before.length - 1] || 1;
      const min = Math.max(0, Math.ceil((before[s.end] - before[first]) / 230));
      const pct = Math.round((before[first] / total) * 100);
      setLeft((l) => (l && l.min === min && l.pct === pct ? l : { min, pct }));
      // Only your own scrolling moves the place (with its momentum after you let go), not the app moving
      // the page as you open or leave the book.
      const yours = Date.now() - lastInput < 2500;
      if (scrolled && yours && first !== saved) {
        // Remember the last place you stayed at, in case this scroll is the page being moved as you leave.
        if (pending >= 0 && Date.now() - pendingAt > 400) steady = pending;
        pending = first;
        pendingAt = Date.now();
        clearTimeout(timer);
        timer = setTimeout(() => flush(), 1500);
      }
    };
    let pending = -1;
    let pendingAt = 0;
    let steady = -1;
    const flush = (leaving = false) => {
      clearTimeout(timer);
      // A scroll in the last moment before leaving is the app moving the page, not you reading.
      const place = leaving && Date.now() - pendingAt < 400 ? steady : pending;
      if (place < 0 || place === saved) return;
      saved = place;
      onPosition?.(article.id, place);
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    // The place is kept once you scroll; just opening a book doesn't count as reading it.
    let scrolled = false;
    let lastInput = 0;
    const onInput = (e: Event) => {
      if (e instanceof KeyboardEvent && !/^(Arrow|Page|Space|Home|End| )/.test(e.key)) return;
      lastInput = Date.now();
    };
    const onScroll = () => {
      scrolled = true;
      raf ||= requestAnimationFrame(measure);
    };
    measure();
    for (const t of ["wheel", "touchmove", "keydown"]) window.addEventListener(t, onInput, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("scroll", onScroll);
      for (const t of ["wheel", "touchmove", "keydown"]) window.removeEventListener(t, onInput);
      document.removeEventListener("visibilitychange", onHide);
      cancelAnimationFrame(raf);
      // Leaving the book: keep where you'd got to. Moving chapter with Next or Contents saves its own place.
      if (jumped.current) jumped.current = false;
      else flush(true);
    };
  }, [sections, chapter, article, before, onPosition, pagedOn]);

  // ---- Pages ----
  // The page's height: the screen under the top bar and above the place line.
  useEffect(() => {
    if (!pagedOn) return;
    const size = () => {
      const top = topNavRef.current?.offsetHeight ?? 56;
      const bottom = placeRef.current?.offsetHeight ?? 44;
      setBoxH(Math.max(240, Math.floor(window.innerHeight - top - bottom - 16)));
    };
    size();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, [pagedOn]);
  // Once a chapter is laid out: land where wanted; after a resize or a new text size, stay on the same paragraph.
  const laidChapter = useRef(-1);
  useEffect(() => {
    if (!pagedOn || !boxH || listenView) return;
    const raf = requestAnimationFrame(() => {
      const w = want.current;
      want.current = null;
      const newChapter = laidChapter.current !== chapter;
      laidChapter.current = chapter;
      if (w?.page !== undefined) setPage(Math.min(w.page, pageCount() - 1));
      else if (w?.last) setPage(pageCount() - 1);
      else if (w?.block !== undefined) setPage(w.part ? pageAt(w.block, w.part) : pageOf(w.block));
      else if (w || newChapter) setPage(0);
      else if (firstShown.current >= 0) setPage(pageAt(firstShown.current, firstPart.current));
      if (w) alignPages();
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, pagedOn, boxH, layoutTick, listenView]);
  // A new text size or font (set on the page's root) lays the pages out again.
  useEffect(() => {
    if (!pagedOn) return;
    // Only the reading size and font matter: a sheet locking the page's scroll changes the same element.
    const root = document.documentElement;
    const look = () => `${root.style.getPropertyValue("--read-size")}|${root.style.getPropertyValue("--read-font")}`;
    let last = look();
    const mo = new MutationObserver(() => {
      if (look() === last) return;
      last = look();
      setLayoutTick((t) => t + 1);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => mo.disconnect();
  }, [pagedOn]);
  // The place: the first paragraph on the page, kept once you've turned a page.
  useEffect(() => {
    if (!pagedOn || !sections || !article || !before || listenView) return;
    const s = sections[chapter];
    const inner = bodyRef.current;
    if (!inner) return;
    const x0 = page * stride();
    const x1 = x0 + (boxRef.current?.clientWidth ?? 0);
    const left0 = inner.getBoundingClientRect().left;
    let first = s.start;
    let part = 0;
    for (let i = s.start; i < s.end; i++) {
      const rs = [...(blockRefs.current[i]?.getClientRects() ?? [])];
      const k = rs.findIndex((r) => r.right - left0 > x0 + 1 && r.left - left0 < x1 - 1);
      if (k >= 0) {
        first = i;
        part = rs.length > 1 ? k / rs.length : 0;
        break;
      }
    }
    firstShown.current = first;
    firstPart.current = part;
    if (turned.current && article) {
      try {
        localStorage.setItem(`reader:part:${article.id}`, JSON.stringify({ block: first, part }));
      } catch {}
    }
    const total = before[before.length - 1] || 1;
    const min = Math.max(0, Math.ceil((before[s.end] - before[first]) / 230));
    const pct = Math.round((before[first] / total) * 100);
    setLeft((l) => (l && l.min === min && l.pct === pct ? l : { min, pct }));
    if (!turned.current) return;
    const t = setTimeout(() => onPosition?.(article.id, first), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, chapter, pagedOn, boxH, sections, article, before, onPosition, listenView]);
  const turn = (dir: 1 | -1) => {
    if (!sections) return;
    turned.current = true;
    // The first tap below the book's opening brings the page up to fill the screen.
    if (dir === 1 && !pagesAligned()) return alignPages();
    // Reading by pages: the bottom bar steps aside (a tap in the middle brings it back).
    setBarsShown(false);
    const n = pageCount();
    if (dir === 1) {
      if (page < n - 1) setPage(page + 1);
      else if (chapter < sections.length - 1) {
        want.current = {};
        goTo(chapter + 1);
      }
    } else if (page > 0) setPage(page - 1);
    else if (chapter > 0) {
      want.current = { last: true };
      goTo(chapter - 1);
    } else window.scrollTo({ top: 0, behavior: "smooth" }); // back up to the cover and player
  };
  const toggleChrome = () => setBarsShown((b) => !b);

  // Follow along unless you've scrolled in the last few seconds.
  useEffect(() => {
    const onScroll = () => (lastScroll.current = Date.now());
    // Momentum scrolling after the finger lifts only shows up as scroll events; skip the ones we caused.
    const onAnyScroll = () => {
      if (Date.now() - following.current > 900) lastScroll.current = Date.now();
    };
    window.addEventListener("wheel", onScroll, { passive: true });
    window.addEventListener("touchmove", onScroll, { passive: true });
    window.addEventListener("scroll", onAnyScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onScroll);
      window.removeEventListener("touchmove", onScroll);
      window.removeEventListener("scroll", onAnyScroll);
    };
  }, []);

  useEffect(() => {
    if (active < 0) return;
    // In pages, the page turns to the paragraph being read.
    if (pagedRef.current) {
      if (blockRefs.current[active]) {
        const p = pageOf(active);
        if (p !== pageRef.current) setPage(p);
      }
      return;
    }
    if (Date.now() - lastScroll.current < 4000) return;
    const el = blockRefs.current[active];
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > window.innerHeight - 160) {
      following.current = Date.now();
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [active]);

  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  const liveThis = Boolean(
    article && player.article?.id === article.id && player.status !== "idle",
  );
  const playingThis =
    liveThis && (player.status === "playing" || player.status === "loading");

  // ---- Listening: the bar along the bottom becomes the player -------------------------------------
  const ep = useEpisode();
  const recordingThis = Boolean(info && ep.info?.articleId === info.id);
  // Stopped from More: the bar goes back to reading until Listen is pressed again.
  const [stopped, setStopped] = useState(false);
  const hasRecording = Boolean(sections && info?.chapters?.length);
  const useRecording = hasRecording && voiceKind === "recording";
  /** Where listening starts: the page you're on, else where you left off. */
  const listenFrom = () => {
    if (!article) return 0;
    return firstShown.current >= 0 && (pagedRef.current || sections) ? firstShown.current : startFor(article);
  };
  const playRecording = () => {
    if (!info?.chapters?.length || !sections) return;
    const chapters = info.chapters.map((x) => ({ src: x.src, title: x.title, duration: x.duration }));
    const n = Math.min(
      chapters.length - 1,
      firstShown.current >= 0
        ? recordingChapterFor(sectionOf(firstShown.current), sections.map((x) => x.title ?? ""), chapters.map((x) => x.title ?? ""))
        : (savedChapter(info.id, articleState) ?? 0),
    );
    const first = chapterInfo(
      { src: "", title: "", show: info.title, image: info.image, articleId: info.id, chapters, book: info.title },
      n,
    );
    if (first) episode.play({ ...first, start: articleState?.chapter === n ? articleState?.at : 0 });
  };
  const listen = () => {
    if (!article) return;
    setStopped(false);
    if (onKeep) return onKeep(listenFrom());
    if (useRecording) {
      if (recordingThis && ep.info) return episode.play(ep.info);
      return playRecording();
    }
    if (liveThis) return player.toggle();
    player.listen(article, listenFrom());
  };
  const clock = (t: number) => {
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const sec = Math.floor(t % 60).toString().padStart(2, "0");
    return h ? `${h}:${m.toString().padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  };
  const now: NowPlaying | null =
    recordingThis && ep.info && !(stopped && !ep.playing)
      ? {
          playing: ep.playing,
          busy: ep.playing && ep.waiting,
          progress: ep.duration ? ep.time / ep.duration : 0,
          times: [clock(ep.time), `−${clock(Math.max(0, (ep.duration || 0) - ep.time))}`],
          skips: "seconds",
          onToggle: () => (ep.playing ? episode.pause() : ep.info && episode.play(ep.info)),
          onBack: () => episode.skip(-15),
          onForward: () => episode.skip(30),
        }
      : liveThis && !(stopped && !playingThis)
        ? {
            playing: player.status === "playing",
            busy: player.status === "loading",
            progress: (left?.pct ?? 0) / 100,
            skips: "paragraphs",
            onToggle: player.toggle,
            onBack: player.prev,
            onForward: player.next,
          }
        : null;
  const listening = Boolean(now);
  const barLabel = recordingThis && now
    ? (ep.info?.title ?? "")
    : sections
      ? shortChapter(sections[liveThis && now && player.index >= 0 ? sectionOf(player.index) : chapter]?.title, chapter)
      : left
        ? `${left.pct}%`
        : "";
  const sleepLabel = (() => {
    const sl = recordingThis ? ep.sleep : player.sleep;
    if (sl.kind === "time") return `${Math.max(1, Math.ceil((sl.until - Date.now()) / 60_000))} min`;
    if (sl.kind === "end") return sections ? "End of chapter" : "End";
    return "Off";
  })();
  const SLEEPS: (number | "end" | "off")[] = ["off", 15, 30, 60, "end"];
  const cycleSleep = () => {
    const sl = recordingThis ? ep.sleep : player.sleep;
    const cur: number | "end" | "off" = sl.kind === "time" ? sl.minutes : sl.kind;
    const next = SLEEPS[(SLEEPS.indexOf(cur) + 1) % SLEEPS.length] ?? "off";
    if (recordingThis) episode.setSleep(next);
    else player.setSleep(next);
  };
  const speedNow = recordingThis ? ep.rate : voiceSpeed;
  const cycleSpeed = () => {
    if (recordingThis) return episode.cycleRate();
    const i = SPEEDS.indexOf(voiceSpeed);
    onVoiceSpeed?.(SPEEDS[(i + 1) % SPEEDS.length] ?? 1);
  };
  const switchVoice = () => {
    const next = voiceKind === "recording" ? "ai" : "recording";
    setVoiceKind(next);
    if (!listening || !article) return;
    // Carry on in the other voice from the same place.
    if (next === "ai") {
      episode.pause();
      player.listen(article, listenFrom());
    } else {
      player.pause();
      playRecording();
    }
  };
  const stopListening = () => {
    if (recordingThis) episode.pause();
    if (liveThis) player.pause();
    setStopped(true);
  };

  const share = async () => {
    if (!info) return;
    try {
      if (!info.url)
        return navigator.share?.({ title: info.title, text: info.title });
      if (navigator.share)
        return await navigator.share({ title: info.title, url: info.url });
      await navigator.clipboard.writeText(info.url);
      setShared(true);
      setTimeout(() => setShared(false), 1600);
    } catch {}
  };

  const swipe = useSwipe(
    !selection && speed === null && !onKeep,
    pagedOn ? turn : onSwipe, // in pages, a swipe turns the page
    swiping,
    pagedOn,
  );

  if (!info) return <div ref={ref} />;

  const book =
    info.domain === "gutenberg.org" || info.domain === "librivox.org";
  // The big cover and title: the Listen view, and books too short for chapters (or with no text).
  const bookHeader = book && (listenView || !sections);
  const byline = [
    info.author,
    info.published && !Number.isNaN(Date.parse(info.published))
      ? dateFmt.format(new Date(info.published))
      : null,
    info.video ? "Video" : `${info.minutes} min`,
  ].filter(Boolean);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] },
      }}
      className="pb-48"
    >
      {/* In a book the top bar stays put; in pages it fades with the other controls when you tap the page
          (only fades, so the page underneath doesn't move). */}
      <nav
        ref={topNavRef}
        className={`${book ? "" : "chrome"} sticky top-0 z-20 bg-bg pt-[env(safe-area-inset-top)] transition-opacity duration-200 ${
          pagedOn && !barsShown && !listenView ? "pointer-events-none opacity-0" : ""
        }`}
      >
        <div className="relative mx-auto flex h-14 max-w-[720px] items-center justify-between px-3 sm:px-6">
          <button
            onClick={onBack}
            className="flex items-center gap-0.5 rounded-full py-2 pl-1.5 pr-3 text-[15px] text-ink-2 transition-colors hover:text-ink"
          >
            <CaretLeft size={20} />
            {onKeep ? "Back" : (backTo ?? "Back")}
          </button>
          {onKeep ? (
            <button
              onClick={() => onKeep()}
              className="flex h-9 items-center gap-1.5 rounded-full bg-pill px-4 text-[14px] text-pill-ink"
            >
              <Plus size={16} /> Add
            </button>
          ) : null}
          <div className={`flex items-center ${onKeep ? "hidden" : ""}`}>
            <button
              onClick={() => setListOpen(true)}
              aria-label="Highlights"
              className="hit relative grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
            >
              <Highlighter size={18} />
              {highlights.length ? (
                <span className="absolute right-0.5 top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-pill px-1 text-[10px] font-medium text-pill-ink">
                  {highlights.length}
                </span>
              ) : null}
            </button>
            <button
              onClick={() => setMenu((m) => !m)}
              aria-label="More"
              aria-expanded={menu}
              className="hit grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
            >
              <DotsThree size={20} />
            </button>
          </div>
        </div>
      </nav>

      <AnimatePresence>
        {menu ? (
          <>
            <div
              key="menu-scrim"
              className="fixed inset-0 z-30"
              onClick={() => setMenu(false)}
            />
            <motion.div
              key="menu"
              initial={{ opacity: 0, scale: 0.95, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
              transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
              className="fixed right-3 top-[calc(env(safe-area-inset-top)+52px)] z-30 w-[236px] origin-top-right rounded-2xl bg-surface p-1.5 shadow-float ring-1 ring-line sm:right-[max(12px,calc(50vw-348px))]"
            >
              {listening ? (
                <>
                  <MenuItem icon={<FastForward size={17} />} onClick={cycleSpeed} hint={`${speedNow}×`}>
                    Speed
                  </MenuItem>
                  <MenuItem icon={<Moon size={17} />} onClick={cycleSleep} hint={sleepLabel}>
                    Sleep timer
                  </MenuItem>
                  {hasRecording ? (
                    <MenuItem icon={<Waveform size={17} />} onClick={switchVoice} hint={voiceKind === "recording" ? "Recording" : "AI voice"}>
                      Voice
                    </MenuItem>
                  ) : null}
                  <MenuItem
                    icon={<Stop size={17} />}
                    onClick={() => {
                      setMenu(false);
                      stopListening();
                    }}
                  >
                    Stop listening
                  </MenuItem>
                  <div className="mx-3 my-1 h-px bg-line" />
                </>
              ) : hasRecording ? (
                <MenuItem icon={<Waveform size={17} />} onClick={switchVoice} hint={voiceKind === "recording" ? "Recording" : "AI voice"}>
                  Voice
                </MenuItem>
              ) : null}
              {sections && sections.length > 1 ? (
                <MenuItem
                  icon={<ListBullets size={17} />}
                  onClick={() => {
                    setMenu(false);
                    setContents(true);
                  }}
                >
                  Contents
                </MenuItem>
              ) : null}
              {sections ? (
                <MenuItem
                  icon={pagesPref ? <Scroll size={17} /> : <BookOpenText size={17} />}
                  onClick={() => {
                    setMenu(false);
                    const next = !pagesPref;
                    try {
                      localStorage.setItem("reader:pages", next ? "1" : "0");
                    } catch {}
                    // Keep the same paragraph in view in the other layout.
                    // From scrolling, the first paragraph on screen; from pages, the first on the page.
                    const at = next
                      ? blockRefs.current.findIndex((el) => el && el.getBoundingClientRect().bottom > 90)
                      : firstShown.current;
                    if (next) want.current = at >= 0 ? { block: at } : {};
                    setPagesPref(next);
                    if (!next && at >= 0) requestAnimationFrame(() => requestAnimationFrame(() => showBlockScroll(at)));
                  }}
                >
                  {pagesPref ? "Scroll" : "Pages"}
                </MenuItem>
              ) : null}
              {/* Saving for offline makes the voice's audio; a podcast or video has none to save. */}
              {article && !demo && !media ? (
                <MenuItem
                  icon={
                    download ? null : downloaded ? (
                      <CheckCircle size={17} />
                    ) : (
                      <DownloadSimple size={17} />
                    )
                  }
                  onClick={() =>
                    !download && !downloaded && onDownload(article)
                  }
                  hint={
                    download ? `${download.done}/${download.total}` : undefined
                  }
                >
                  {downloaded
                    ? "Saved for offline"
                    : download
                      ? "Saving for offline"
                      : "Save for offline"}
                </MenuItem>
              ) : null}
              {demo || !info.url ? null : (
                <MenuItem icon={<ArrowUpRight size={17} />} href={info.url}>
                  Open original
                </MenuItem>
              )}
              <MenuItem icon={<Export size={17} />} onClick={share}>
                {shared ? "Copied" : "Share"}
              </MenuItem>
              {onKeep ? null : (
                <MenuItem
                  icon={archived ? <TrayArrowUp size={17} /> : <Archive size={17} />}
                  onClick={() => {
                    setMenu(false);
                    onArchive(info.id);
                  }}
                >
                  {archived ? "Unarchive" : "Archive"}
                </MenuItem>
              )}
              <MenuItem
                icon={<TextAa size={17} />}
                onClick={() => {
                  setMenu(false);
                  onSettings();
                }}
              >
                Text and theme
              </MenuItem>
              <div className="mx-3 my-1 h-px bg-line" />
              <MenuItem
                icon={<Trash size={17} />}
                danger
                onClick={() => (confirm ? onDelete(info.id) : setConfirm(true))}
              >
                {confirm ? "Tap again to delete" : "Delete"}
              </MenuItem>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      <motion.article
        className={`mx-auto max-w-[680px] px-6 sm:px-8 ${listenView ? "pb-40" : ""}`}
        // Swipe sideways for the next or previous article (handled with plain touch events, so the
        // article isn't measured on every render the way a draggable element is).
        {...swipe}
        initial={{ x: enterFrom * 48, opacity: enterFrom ? 0 : 1 }}
        animate={{
          x: 0,
          opacity: 1,
          transition: { type: "spring", bounce: 0, duration: 0.35 },
        }}
      >
        {bookHeader ? (
          <header className="relative pt-8 text-center">
            {/* The cover, blurred and faded, washes the top of the page in its colours. */}
            {info.image ? (
              <div
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-[-120px] h-[640px] w-screen -translate-x-1/2 overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sized(info.image, 256)} alt="" className="size-full scale-125 object-cover opacity-45 blur-3xl saturate-150 dark:opacity-35" />
              </div>
            ) : null}
            <motion.div
              layoutId={`image-${info.id}`}
              className={`relative mx-auto drop-shadow-[0_18px_28px_rgba(0,0,0,0.35)] ${listenView ? "w-[40%] max-w-[180px]" : "w-[54%] max-w-[240px]"}`}
            >
              <BookCover
                title={info.title}
                author={info.author ?? ""}
                image={info.image}
                sizes="210px"
                eager
              />
            </motion.div>
            <motion.h1
              layoutId={`title-${info.id}`}
              className="title-serif relative mt-7 text-[32px] leading-[1.1] [text-wrap:balance] sm:text-[40px]"
            >
              {info.title}
            </motion.h1>
            <p className="relative mt-2 text-[14px] text-ink-2">
              {[info.author, bookTime(info)].filter(Boolean).join(" · ")}
            </p>
          </header>
        ) : book ? null : (
          <header className="pt-8">
            <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
              {usesCoverArt(info) ? (
                <FilePdf size={16} weight="fill" className="shrink-0" />
              ) : (
                <Favicon src={info.favicon} className="size-4 rounded-[3px]" />
              )}
              {info.site}
            </p>
            <motion.h1
              layoutId={`title-${info.id}`}
              className="title-serif mt-3 text-[34px] leading-[1.1] sm:text-[44px]"
            >
              {info.title}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: {
                  delay: 0.08,
                  duration: 0.3,
                  ease: [0.22, 1, 0.36, 1],
                },
              }}
              className="mt-4 text-[14px] text-ink-2"
            >
              {byline.join(" · ")}
            </motion.p>
          </header>
        )}

        {info.chapters?.length && listenView ? (
          <>
            <div role="radiogroup" aria-label="Voice" className="mx-auto mb-8 mt-2 grid w-fit grid-cols-2 rounded-full bg-pill p-[3px] text-[14px]">
              {(["recording", "ai"] as const).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={voiceKind === k}
                  onClick={() => setVoiceKind(k)}
                  className={`h-[34px] rounded-full px-4 transition-colors duration-200 ${voiceKind === k ? "bg-bg text-ink" : "text-pill-ink/70"}`}
                >
                  {k === "recording" ? "Recording" : "AI voice"}
                </button>
              ))}
            </div>
            {voiceKind === "recording" ? (
              <Audiobook
                info={info}
                state={articleState}
                open
                reading={
                  article && sections && firstShown.current >= 0
                    ? recordingChapterFor(
                        sectionOf(firstShown.current),
                        sections.map((s) => s.title ?? ""),
                        (info.chapters ?? []).map((c) => c.title ?? ""),
                      )
                    : undefined
                }
              />
            ) : article ? (
              (() => {
                let at = liveThis && player.index >= 0 ? player.index : firstShown.current >= 0 ? firstShown.current : startFor(article);
                while (article.blocks[at]?.type === "h" && at < article.blocks.length - 1) at++; // the text, not its heading
                const here = sections ? sections[sectionOf(at)] : undefined;
                const text = article.blocks[at]?.text ?? "";
                return (
                  <section aria-label="AI voice" className="mx-auto max-w-[520px] pb-32 text-center"><div className="flex items-center justify-center gap-8">
                      <button aria-label="Previous paragraph" title="Previous paragraph" onClick={() => (liveThis ? player.prev() : player.listen(article, Math.max(0, at - 1)))} className="hit text-ink-2">
                        <SkipBack size={24} weight="fill" />
                      </button>
                      <button
                        aria-label={playingThis ? "Pause" : "Play"}
                        title={playingThis ? "Pause" : "Play"}
                        onClick={() => (liveThis ? player.toggle() : player.listen(article, at))}
                        className="grid size-16 place-items-center rounded-full bg-pill text-pill-ink"
                      >
                        {playingThis ? <Pause size={26} weight="fill" /> : <Play size={26} weight="fill" className="translate-x-0.5" />}
                      </button>
                      <button aria-label="Next paragraph" title="Next paragraph" onClick={() => (liveThis ? player.next() : player.listen(article, at + 1))} className="hit text-ink-2">
                        <SkipForward size={24} weight="fill" />
                      </button>
                    </div>
                  
                    {here?.title ? <p className="mt-8 text-[13px] text-ink-3">{here.title}</p> : null}
                    <p className="mx-auto mt-3 line-clamp-3 font-serif text-[17px] leading-relaxed text-ink-2">{text}</p>
                    </section>
                );
              })()
            ) : null}
          </>
        ) : info.chapters?.length && !sections ? (
          <Audiobook info={info} state={articleState} open={false} />
        ) : info.chapters?.length ? null : info.audio ? (
          <EpisodePlayer
            id={info.id}
            src={info.audio}
            image={info.image}
            title={info.title}
            show={info.site}
            duration={info.duration}
            articleId={info.id}
            start={articleState?.at}
          />
        ) : info.video ? (
          <VideoFrame
            id={info.id}
            video={info.video}
            image={info.image}
            title={info.title}
            onPlay={() =>
              window.dispatchEvent(
                new CustomEvent("reader:media-play", { detail: "video" }),
              )
            }
          />
        ) : usesCoverArt(info) ? (
          <motion.div
            layoutId={`image-${info.id}`}
            className="mt-8 aspect-[16/10] overflow-hidden rounded-2xl"
          >
            <CoverArt seed={info.id} />
          </motion.div>
        ) : book ? null : info.image ? (
          <motion.div
            layoutId={`image-${info.id}`}
            className="img-frame mt-8 aspect-[16/10] overflow-hidden rounded-2xl bg-sunk"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <Img
              layout
              src={info.image}
              alt=""
              loading="eager"
              className="size-full object-cover"
            />
          </motion.div>
        ) : null}

        {listenView ? null : (
        <>
        <div
          ref={boxRef}
          className={pagedOn ? "relative mt-10 overflow-clip" : ""}
          style={pagedOn && boxH ? { height: boxH } : undefined}
          onClick={(e) => {
            if (!pagedOn || swiping.current || !window.getSelection()?.isCollapsed) return;
            if (justMarked() || Date.now() - cleared.current < 400) return; // that tap ended or let go a mark
            if ((e.target as HTMLElement).closest("a, button, [role=link]")) return;
            const r = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            if (x < 0.3) turn(-1);
            else if (x > 0.7) turn(1);
            else toggleChrome();
          }}
        >
        <motion.div
          ref={bodyRef}
          style={
            pagedOn && boxH
              ? { height: boxH, columnWidth: boxRef.current?.clientWidth || 320, columnGap: GAP, columnFill: "auto", translate: `${-page * stride()}px 0` }
              : undefined
          }
          initial={{ opacity: 0, y: 12 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: {
              delay: 0.1,
              duration: 0.3,
              ease: [0.22, 1, 0.36, 1],
            },
          }}
          className={`prose-read touch-manipulation leading-[1.68] ${pagedOn ? "paged" : "mt-10"} ${sections ? "book-text" : ""} ${coarse ? "mark-by-touch" : ""}`}
        >
          {article ? (
            article.blocks.map((b, i) =>
              (sections &&
                (i < sections[chapter].start || i >= sections[chapter].end)) ||
              (b.type === "img" && sameImage(b.src, info.image)) ? null : openingHeads && i >= openingHeads.from && i < openingHeads.to ? (
                i === openingHeads.from ? (
                  <header
                    key={i}
                    ref={(el) => {
                      for (let k = openingHeads.from; k < openingHeads.to; k++) registerBlock(k, el);
                    }}
                    className={openingHeads.label || openingHeads.title ? "mb-10 mt-4 text-center" : ""}
                  >
                    {openingHeads.label ? <p className="font-sans text-[13px] text-ink-3">{openingHeads.label}</p> : null}
                    {openingHeads.title ? (
                      <h2 className="title-serif mx-auto mt-2 max-w-[22ch] text-[1.6em] leading-[1.15] [text-wrap:balance]">{openingHeads.title}</h2>
                    ) : null}
                    {openingHeads.label || openingHeads.title ? <div className="mx-auto mt-6 h-px w-8 bg-ink/20" /> : null}
                  </header>
                ) : null
              ) : (
                <BlockView
                  key={i}
                  index={i}
                  block={b}
                  registerRef={registerBlock}
                  state={active < 0 ? "rest" : i === active ? "active" : "dim"}
                  words={i === active ? player.words : undefined}
                  ranges={rangesByBlock.get(i) ?? NO_RANGES}
                  links={linksByBlock[i]}
                  onHighlightTap={setEditing}
                  onTap={b.type === "img" || pagedOn ? undefined : tapBlock}
                />
              ),
            )
          ) : (
            <Skeleton />
          )}
        </motion.div>
        </div>
        {sections && sections.length > 1 && !pagedOn ? (
          <nav className="mt-14 border-t border-line pt-6 pb-10">
            {chapter < sections.length - 1 ? (
              <button
                onClick={() => goTo(chapter + 1)}
                className="flex w-full items-center justify-between gap-4 rounded-2xl bg-sunk px-5 py-4 text-left ring-1 ring-line active:scale-[0.99]"
              >
                <span className="min-w-0">
                  <span className="block text-[12px] text-ink-3">
                    Next ·{" "}
                    {Math.max(1, Math.round(sections[chapter + 1].words / 230))}{" "}
                    min
                  </span>
                  <span className="mt-0.5 block truncate text-[16px] text-ink">
                    {sections[chapter + 1].title ||
                      `${chapter + 2} of ${sections.length}`}
                  </span>
                </span>
                <CaretRight size={18} className="shrink-0 text-ink-3" />
              </button>
            ) : (
              <p className="text-center text-[14px] text-ink-3">The end</p>
            )}
            <div className="mt-4 flex items-center justify-between text-[13px] text-ink-3">
              {chapter > 0 ? (
                <button
                  onClick={() => goTo(chapter - 1)}
                  className="flex h-10 items-center gap-1"
                >
                  <CaretLeft size={14} /> Previous
                </button>
              ) : (
                <span />
              )}
              <button
                onClick={() => setContents(true)}
                className="flex h-10 items-center gap-1.5"
              >
                <ListBullets size={16} /> Contents
              </button>
            </div>
          </nav>
        ) : null}
        </>
        )}
      </motion.article>

      {/* Kindle-style place line along the bottom: what's left of the chapter, how far through the book. */}
      {sections && left && pagedOn && !barsShown ? (
        <div ref={placeRef} className="pointer-events-none fixed inset-x-0 bottom-0 z-0 mx-auto flex max-w-[680px] justify-between bg-bg px-6 pb-[max(env(safe-area-inset-bottom),10px)] pt-3 text-[11px] text-ink-2 tabular-nums">
          <span className="absolute inset-x-6 top-0 h-[2px] overflow-hidden rounded-full bg-ink/10">
            <span className="block h-full bg-ink/40" style={{ width: `${left.pct}%` }} />
          </span>
          <span className="w-20">{left.pct}%</span>
          <span>{shortChapter(sections[chapter]?.title, chapter)}</span>
          <span className="w-20 text-right">{left.min ? `${left.min} min left` : "End"}</span>
        </div>
      ) : null}

      {sections ? (
        <Sheet
          open={contents}
          onClose={() => setContents(false)}
          title="Contents"
        >
          <ol className="-mx-2 mt-1">
            {sections.map((s, n) => (
              <li key={s.start}>
                <button
                  onClick={() => goTo(n)}
                  aria-current={n === chapter ? "true" : undefined}
                  className={`flex w-full items-baseline gap-3 rounded-xl px-2 py-2.5 text-left text-[15px] ${n === chapter ? "bg-sunk text-ink" : "text-ink-2"}`}
                >
                  <span className="w-6 shrink-0 text-right text-[12px] text-ink-3 tabular-nums">
                    {n + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {s.title || `Part ${n + 1}`}
                  </span>
                  <span className="shrink-0 text-[12px] text-ink-3 tabular-nums">
                    {Math.max(1, Math.round(s.words / 230))} min
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Sheet>
      ) : null}

      <AnimatePresence>
        {selection && !onKeep ? (
          <motion.div
            key="hl"
            initial={{ opacity: 0, y: -4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            onMouseDown={(e) => e.preventDefault()}
            data-mark-bar
            // On a phone the system's own menu (Copy, Look Up) sits beside the selection: keep clear of it,
            // along the bottom of the screen. With a mouse, just under the selection.
            style={
              coarse
                ? { left: "50%", bottom: "calc(max(env(safe-area-inset-bottom), 12px) + 16px)" }
                : {
                    left: Math.min(Math.max(selection.x, 150), window.innerWidth - 150),
                    top: Math.min(selection.y + 12, window.innerHeight - 170),
                  }
            }
            className="fixed z-50 flex h-11 -translate-x-1/2 items-center gap-1 rounded-full bg-pill px-2 shadow-float"
          >
            <Highlighter size={16} className="mx-1.5 text-pill-ink-2" />
            {[lastColor, ...HL_ORDER.filter((c) => c !== lastColor)].map(
              (c) => (
                <button
                  key={c}
                  onClick={() => saveSelection(c)}
                  aria-label={`Highlight ${c}`}
                  className="hit grid size-8 place-items-center rounded-full"
                >
                  <span
                    className="size-[22px] rounded-full ring-2 ring-pill-ink/15"
                    style={{ background: hlEdge(c) }}
                  />
                </button>
              ),
            )}
            {/* Highlight and write a note on it straight away. */}
            <button
              onClick={() => {
                const id = saveSelection(lastColor);
                if (id) setEditing(id);
              }}
              aria-label="Note"
              className="hit ml-0.5 grid size-8 place-items-center rounded-full text-pill-ink"
            >
              <NotePencil size={17} />
            </button>
            <button
              onClick={() => {
                const text = marked()?.toString().trim();
                if (text) navigator.clipboard?.writeText(text).catch(() => {});
                clearMarks();
              }}
              aria-label="Copy"
              title="Copy"
              className="hit grid size-8 place-items-center rounded-full text-pill-ink"
            >
              <Copy size={17} />
            </button>
            {/* Read aloud from the paragraph the selection is in. */}
            <button
              onClick={() => {
                const node = marked()?.startContainer ?? null;
                const i = node ? blockRefs.current.findIndex((el) => el?.contains(node)) : -1;
                clearMarks();
                if (article && i >= 0) player.listen(article, i);
              }}
              aria-label="Play from here"
              title="Play from here"
              className="hit grid size-8 place-items-center rounded-full text-pill-ink"
            >
              <Play size={16} weight="fill" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {media ? (
        onKeep ? (
          <nav aria-label="Article" className="chrome fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[max(env(safe-area-inset-bottom),8px)]">
            <div className="mx-auto flex h-[52px] max-w-[520px] items-center justify-around px-2">
              <ToolButton label="Add" onClick={() => onKeep()}>
                <Plus size={22} />
              </ToolButton>
            </div>
          </nav>
        ) : null
      ) : (
        <ReadingBar
          label={barLabel}
          left={left?.min ? (left.min < 60 ? `${left.min} min left` : `${Math.floor(left.min / 60)} h ${left.min % 60} min left`) : ""}
          progress={(left?.pct ?? 0) / 100}
          hidden={pagedOn && !barsShown}
          onContents={sections && sections.length > 1 ? () => setContents(true) : null}
          onListen={article ? listen : null}
          onSpeedRead={openSpeed}
          now={now}
        />
      )}

      <AnimatePresence>
        {speed !== null && article ? (
          <SpeedReader
            key="speed"
            article={article}
            startBlock={speed.block}
            resume={speed.resume}
            player={player}
            onClose={(block) => {
              setSpeed(null);
              // Listening picks up from where the speed reader stopped.
              if (!liveThis && article) onPosition(article.id, block);
              lastScroll.current = 0;
              if (sections && sectionOf(block) !== chapter) return goTo(sectionOf(block), block);
              // Closed where it opened: stay on the same page.
              if (pagedRef.current && block === firstShown.current) return;
              requestAnimationFrame(() => showBlock(block));
            }}
          />
        ) : null}
      </AnimatePresence>

      <Sheet
        open={Boolean(editingHighlight)}
        onClose={() => setEditing(null)}
        title="Highlight"
      >
        {editingHighlight ? (
          <NoteEditor
            key={editingHighlight.id}
            highlight={editingHighlight}
            onSave={(note) =>
              updateHighlight(editingHighlight.id, { note: note || undefined })
            }
            onColor={(color) => updateHighlight(editingHighlight.id, { color })}
            onRemove={() => {
              updateHighlight(editingHighlight.id, null);
              setEditing(null);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={listOpen}
        onClose={() => setListOpen(false)}
        title="Highlights"
      >
        {highlights.length ? (
          <>
            <ul className="mt-2 space-y-5">
              {[...highlights]
                .sort((a, b) => a.block - b.block || a.start - b.start)
                .map((h) => (
                  <li key={h.id}>
                    <button
                      onClick={() => {
                        setListOpen(false);
                        if (sections && sectionOf(h.block) !== chapter) return goTo(sectionOf(h.block), h.block);
                        setTimeout(() => showBlock(h.block, true), 250);
                      }}
                      className="w-full text-left"
                    >
                      <p
                        className="prose-serif border-l-[3px] pl-3 text-[16px] leading-relaxed"
                        style={{ borderColor: hlEdge(h.color) }}
                      >
                        {h.text}
                      </p>
                      {h.note ? (
                        <p className="mt-1.5 pl-3.5 text-[14px] text-ink-2">
                          {h.note}
                        </p>
                      ) : null}
                    </button>
                  </li>
                ))}
            </ul>
            <div className="mt-8 flex gap-2">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    highlightsMarkdown(info, highlights),
                  );
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
                className="h-11 flex-1 rounded-full bg-pill text-[14px] font-medium text-pill-ink"
              >
                {copied ? "Copied" : "Copy as Markdown"}
              </button>
              {demo ? null : (
                <a
                  href={`/api/highlights?id=${info.id}`}
                  download
                  className="grid h-11 flex-1 place-items-center rounded-full text-[14px] text-ink-2 ring-1 ring-line"
                >
                  Download .md
                </a>
              )}
            </div>
          </>
        ) : (
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            Select any text in the article, then tap Highlight. Tap a highlight
            to add a note.
          </p>
        )}
      </Sheet>
    </motion.div>
  );
});

function NoteEditor({
  highlight,
  onSave,
  onColor,
  onRemove,
}: {
  highlight: Highlight;
  onSave: (note: string) => void;
  onColor: (c: HlColor) => void;
  onRemove: () => void;
}) {
  const [note, setNote] = useState(highlight.note ?? "");
  const current = (highlight.color ?? "yellow") as HlColor;
  return (
    <div className="mt-2">
      <p
        className="prose-serif border-l-[3px] pl-3 text-[16px] leading-relaxed"
        style={{ borderColor: hlEdge(highlight.color) }}
      >
        {highlight.text}
      </p>
      <div className="mt-4 flex gap-2">
        {HL_ORDER.map((c) => (
          <button
            key={c}
            onClick={() => onColor(c)}
            aria-label={c}
            aria-pressed={c === current}
            className={`grid size-9 place-items-center rounded-full ring-2 transition-shadow ${c === current ? "ring-ink" : "ring-transparent"}`}
          >
            <span
              className="size-6 rounded-full"
              style={{ background: hlEdge(c) }}
            />
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => onSave(note.trim())}
        placeholder="Add a note"
        rows={3}
        className="mt-4 w-full resize-none rounded-2xl bg-sunk px-4 py-3 text-[16px] leading-relaxed outline-none ring-line placeholder:text-ink-3 focus:ring-1 sm:text-[14px]"
      />
      <button
        onClick={onRemove}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full text-[14px] text-ink-2 ring-1 ring-line"
      >
        <Trash size={16} /> Remove highlight
      </button>
    </div>
  );
}

type BlockProps = {
  index: number;
  block: Block;
  state: "rest" | "active" | "dim";
  words?: WordStore;
  ranges: Range[];
  links?: Link[];
  registerRef: (i: number, el: HTMLElement | null) => void;
  onHighlightTap?: (id: string) => void;
  onTap?: (i: number) => void;
};

/** The paragraph's text, with highlights and the word being spoken marked. */
function Words({
  text,
  word,
  ranges,
  links = NO_LINKS,
  onHighlightTap,
}: {
  text: string;
  word: number;
  ranges: Range[];
  links?: Link[];
  onHighlightTap?: (id: string) => void;
}) {
  const tokens = useMemo(() => tokenize(text), [text]);
  if (word < 0 && !ranges.length && !links.length) return <>{text}</>;
  const rangeAt = (start: number, len: number) =>
    ranges.find((r) => start < r.end && start + len > r.start);
  const linkAt = (start: number, len: number) =>
    links.find((l) => start < l.end && start + len > l.start);
  const open = (href: string) => (e: React.MouseEvent) => {
    if (!window.getSelection()?.isCollapsed) return;
    e.stopPropagation(); // a link tap shouldn't start the voice
    window.open(href, "_blank", "noopener");
  };
  // A paragraph that isn't being read only needs splitting where a highlight or link starts or ends,
  // not into a span per word: far fewer elements on the page.
  if (word < 0) {
    const cuts = [
      ...new Set([
        0,
        text.length,
        ...ranges.flatMap((r) => [r.start, r.end]),
        ...links.flatMap((l) => [l.start, l.end]),
      ]),
    ]
      .filter((n) => n >= 0 && n <= text.length)
      .sort((a, b) => a - b);
    return (
      <>
        {cuts.slice(0, -1).map((a, k) => {
          const b = cuts[k + 1];
          const piece = text.slice(a, b);
          const r = rangeAt(a, b - a);
          const link = linkAt(a, b - a);
          if (!r && !link) return piece;
          return (
            <span
              key={a}
              role={link && !r ? "link" : undefined}
              onClick={
                r
                  ? (e) => {
                      if (!window.getSelection()?.isCollapsed) return;
                      e.stopPropagation();
                      onHighlightTap?.(r.id);
                    }
                  : link
                    ? open(link.href)
                    : undefined
              }
              style={
                r
                  ? {
                      background: hlWash(r.color),
                      textDecorationColor: r.note ? hlEdge(r.color) : undefined,
                    }
                  : undefined
              }
              className={`cursor-pointer ${
                r?.note
                  ? "underline decoration-2 underline-offset-[5px]"
                  : link
                    ? "underline decoration-ink/30 decoration-1 underline-offset-[5px]"
                    : ""
              }`}
            >
              {piece}
            </span>
          );
        })}
      </>
    );
  }
  return (
    <>
      {tokens.map((t, k) => {
        let r = rangeAt(t.start, t.text.length);
        if (t.word < 0) {
          // Join the gap between two highlighted words of the same highlight.
          const prev = tokens[k - 1];
          const next = tokens[k + 1];
          const a = prev && rangeAt(prev.start, prev.text.length);
          const b = next && rangeAt(next.start, next.text.length);
          r = a && b && a.id === b.id ? a : undefined;
          const gapLink =
            prev &&
            next &&
            linkAt(prev.start, prev.text.length) ===
              linkAt(next.start, next.text.length)
              ? linkAt(prev.start, prev.text.length)
              : undefined;
          return r || gapLink ? (
            <span
              key={k}
              style={r ? { background: hlWash(r.color) } : undefined}
              className={
                gapLink
                  ? "underline decoration-ink/30 decoration-1 underline-offset-[5px]"
                  : ""
              }
            >
              {t.text}
            </span>
          ) : (
            t.text
          );
        }
        const spoken = t.word === word;
        const link = linkAt(t.start, t.text.length);
        return (
          <span
            key={k}
            role={link && !r ? "link" : undefined}
            onClick={
              r
                ? (e) => {
                    if (!window.getSelection()?.isCollapsed) return;
                    e.stopPropagation();
                    onHighlightTap?.(r!.id);
                  }
                : link
                  ? open(link.href)
                  : undefined
            }
            style={
              r && !spoken
                ? {
                    background: hlWash(r.color),
                    textDecorationColor: r.note ? hlEdge(r.color) : undefined,
                  }
                : undefined
            }
            className={`${r || link ? "cursor-pointer" : ""} ${
              spoken ? "rounded-[5px] bg-mark-word" : ""
            } ${
              r?.note
                ? "underline decoration-2 underline-offset-[5px]"
                : link
                  ? "underline decoration-ink/30 decoration-1 underline-offset-[5px]"
                  : ""
            }`}
          >
            {t.text}
          </span>
        );
      })}
    </>
  );
}

/** The paragraph being read: the only part of the page that redraws as each word is spoken. */
function LiveWords({
  store,
  ...rest
}: {
  store: WordStore;
  text: string;
  ranges: Range[];
  links?: Link[];
  onHighlightTap?: (id: string) => void;
}) {
  const word = useSpokenWord(store);
  return <Words word={word} {...rest} />;
}

const BlockView = memo(function BlockView({
  index,
  block,
  state,
  words,
  ranges,
  links = NO_LINKS,
  registerRef,
  onHighlightTap,
  onTap: tapAt,
}: BlockProps) {
  const ref = useCallback(
    (el: HTMLElement | null) => registerRef(index, el),
    [registerRef, index],
  );
  const onTap = tapAt ? () => tapAt(index) : undefined;
  const content =
    state === "active" && words ? (
      <LiveWords
        store={words}
        text={block.text}
        ranges={ranges}
        links={links}
        onHighlightTap={onHighlightTap}
      />
    ) : (
      <Words
        text={block.text}
        word={-1}
        ranges={ranges}
        links={links}
        onHighlightTap={onHighlightTap}
      />
    );
  // Plain colour changes, no transitions: a fade on every paragraph at once is costly on iPhone.
  // The paragraph being read stays full strength; the others fade back a little. No box around it.
  const tone = state === "dim" ? "text-ink/55" : "";
  const common = `relative ${tone} ${onTap ? "cursor-pointer" : ""}`;
  const markClass = "";

  switch (block.type) {
    case "h":
      return (
        <h2
          ref={ref}
          onClick={onTap}
          className={`${common} ${markClass} title-serif leading-[1.2] ${(block.level ?? 2) <= 2 ? "mb-4 mt-12 text-[1.35em]" : "mb-3 mt-9 text-[1.12em]"}`}
        >
          {content}
        </h2>
      );
    case "quote":
      if (block.verse)
        return (
          <p
            ref={ref}
            onClick={onTap}
            data-cont={block.cont ? "" : undefined}
            className={`${common} verse my-6 whitespace-pre-line pl-[1.4em]`}
          >
            {content}
          </p>
        );
      return (
        <blockquote
          ref={ref}
          onClick={onTap}
          className={`${common} ${markClass} my-7 border-l border-ink/20 pl-5 italic text-ink-2`}
        >
          {content}
        </blockquote>
      );
    case "li":
      // Numbered items keep their numbers; an item inside another list steps in.
      return (
        <p
          ref={ref}
          onClick={onTap}
          style={block.depth ? { marginLeft: `${block.depth * 1.4}em` } : undefined}
          className={`${common} ${markClass} mb-3 pl-6 ${
            block.n !== undefined
              ? "before:absolute before:left-0 before:w-5 before:text-right before:font-sans before:text-[0.85em] before:leading-[inherit] before:text-ink-3 before:tabular-nums before:content-[attr(data-n)]"
              : "after:absolute after:left-1 after:top-[0.78em] after:size-[5px] after:rounded-full after:bg-ink-3"
          }`}
          data-n={block.n !== undefined ? `${block.n}.` : undefined}
        >
          {content}
        </p>
      );
    case "table":
      return (
        <div ref={ref} className={`${common} my-7 overflow-x-auto overflow-y-hidden overscroll-x-contain`}>
          <table className="w-full border-collapse font-sans text-[14px] leading-snug">
            <tbody>
              {(block.rows ?? []).map((row, r) => (
                <tr key={r} className="border-b border-line">
                  {row.map((cell, c) =>
                    r === 0 ? (
                      <th key={c} className="py-2 pr-4 text-left align-top font-medium text-ink-2">{cell}</th>
                    ) : (
                      <td key={c} className="py-2 pr-4 align-top">{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "pre":
      return (
        <pre
          ref={ref}
          tabIndex={0} // a wide block scrolls sideways: reachable from the keyboard too
          onClick={onTap}
          style={block.comment ? { marginLeft: block.comment.depth * 12 + (block.comment.depth ? 12 : 0) } : undefined}
          className={`${common} ${block.comment ? "my-3" : "my-6"} overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-xl bg-sunk p-4 font-mono text-[14px] leading-relaxed`}
        >
          {block.text}
        </pre>
      );
    case "img":
      return (
        <figure ref={ref} className={`img-frame ${common} my-8`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Img
            src={block.src}
            alt={block.alt ?? ""}
            className="w-full rounded-xl bg-sunk"
          />
        </figure>
      );
    default:
      if (block.comment) {
        const { depth, by, at } = block.comment;
        // A thread: each reply steps in under a hairline, its author and age above its first paragraph.
        return (
          <div
            ref={ref}
            onClick={onTap}
            style={{ marginLeft: depth ? (depth - 1) * 12 : 0 }}
            className={`${common} text-[0.9em] leading-[1.6] ${depth ? "border-l border-line pl-3" : ""} ${by ? "pt-5" : "pt-2"}`}
          >
            {by ? (
              <p className="mb-1 font-sans text-[12px] text-ink-3">
                <span className="text-ink-2">{by}</span>
                {at ? ` · ${ago(at)}` : ""}
              </p>
            ) : null}
            <p>{content}</p>
          </div>
        );
      }
      if (block.caption)
        return (
          <p ref={ref} onClick={onTap} className={`${common} -mt-5 mb-8 font-sans text-[0.72em] leading-snug text-ink-3`}>
            {content}
          </p>
        );
      if (isSceneBreak(block.text))
        return (
          <p ref={ref} className="scene-break my-8 text-center text-ink-3" aria-label="Section break">
            ⁂
          </p>
        );
      return (
        <p ref={ref} onClick={onTap} data-cont={block.cont ? "" : undefined} className={`${common} ${markClass} mb-6`}>
          {content}
        </p>
      );
  }
});

function MenuItem({
  icon,
  children,
  onClick,
  href,
  hint,
  danger = false,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  hint?: string;
  danger?: boolean;
}) {
  const cls = `flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors hover:bg-mark ${
    danger ? "text-[var(--focus)]" : "text-ink"
  }`;
  const inner = (
    <>
      <span className="grid w-5 place-items-center text-[12px] tabular-nums text-ink-3">
        {icon ?? hint}
      </span>
      <span className="flex-1">{children}</span>
      {icon && hint ? <span className="text-[13px] tabular-nums text-ink-3">{hint}</span> : null}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {inner}
    </a>
  ) : (
    <button onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

function ToolButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="flex min-w-16 flex-col items-center justify-center gap-0.5 text-[11px] text-ink-2 transition-colors hover:text-ink active:scale-95"
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[92, 100, 96, 60, 0, 100, 88, 94, 40].map((w, i) =>
        w ? (
          <div
            key={i}
            className="h-4 animate-pulse rounded-full bg-sunk"
            style={{ width: `${w}%` }}
          />
        ) : (
          <div key={i} className="h-4" />
        ),
      )}
    </div>
  );
}

export default Reader;

/** A saved video: its picture until tapped, then YouTube's player in its place. */
function VideoFrame({
  id,
  video,
  image,
  title,
  onPlay,
}: {
  id: string;
  video: string;
  image?: string;
  title: string;
  onPlay: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (playing)
      return () => void window.dispatchEvent(new Event("reader:video-closed"));
  }, [playing]);
  return (
    <motion.div
      layoutId={`image-${id}`}
      className="relative mt-8 aspect-video overflow-hidden rounded-2xl bg-black"
    >
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`}
          title={title}
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="size-full"
        />
      ) : (
        <button
          onClick={() => {
            onPlay(); // the voice and any episode stop while the video plays
            setPlaying(true);
          }}
          aria-label="Play video"
          className="group absolute inset-0 grid place-items-center"
        >
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <Img
              src={image}
              alt=""
              loading="eager"
              className="absolute inset-0 size-full object-cover"
            />
          ) : null}
          <span className="relative grid size-14 place-items-center rounded-full bg-black/60 text-white transition-transform group-active:scale-95">
            <Play size={22} weight="fill" className="ml-0.5" />
          </span>
        </button>
      )}
    </motion.div>
  );
}

/**
 * Sideways swipes on the article: it follows the finger a little, then moves on to the next or previous
 * article, or settles back. Written straight to the element's style, with no re-render while moving.
 */
function useSwipe(
  enabled: boolean,
  onSwipe: (dir: 1 | -1) => void,
  swiping: React.MutableRefObject<boolean>,
  still = false, // pages turn without the article following the finger
) {
  const start = useRef<{
    x: number;
    y: number;
    t: number;
    axis: "x" | "y" | null;
  } | null>(null);
  const move = (el: HTMLElement, dx: number, animate = false) => {
    el.style.transition = animate
      ? "translate 0.35s cubic-bezier(0.22, 1, 0.36, 1)"
      : "none";
    el.style.translate = dx ? `${dx}px 0` : "";
  };
  if (!enabled) return {};
  return {
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      const t = e.touches[0];
      start.current =
        e.touches.length === 1
          ? { x: t.clientX, y: t.clientY, t: Date.now(), axis: null }
          : null;
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      const s = start.current;
      if (!s) return;
      if (marking.on) {
        start.current = null; // marking words, not swiping
        return;
      }
      const dx = e.touches[0].clientX - s.x;
      const dy = e.touches[0].clientY - s.y;
      if (!s.axis && Math.hypot(dx, dy) > 10)
        s.axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? "x" : "y";
      if (s.axis !== "x") return;
      swiping.current = true;
      if (!still) move(e.currentTarget, dx * 0.32);
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      const s = start.current;
      start.current = null;
      if (!s || s.axis !== "x") return;
      const dx = e.changedTouches[0].clientX - s.x;
      const speed = dx / Math.max(1, Date.now() - s.t); // px per ms
      move(e.currentTarget, 0, true);
      setTimeout(() => (swiping.current = false), 80);
      if (dx < -90 || (dx < -30 && speed < -0.6)) onSwipe(1);
      else if (dx > 90 || (dx > 30 && speed > 0.6)) onSwipe(-1);
    },
    onTouchCancel: (e: React.TouchEvent<HTMLElement>) => {
      start.current = null;
      move(e.currentTarget, 0, true);
      setTimeout(() => (swiping.current = false), 80);
    },
  };
}

/** "3h", "2d": how long ago, for comment threads. */
function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(s) || s < 0) return "";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
