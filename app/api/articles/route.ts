import { isAuthed, unauthorized } from "@/lib/auth";
import { extract, newId, splitLong } from "@/lib/extract";
import { save } from "@/lib/storage";
import type { Article, Block } from "@/lib/types";
import { getArticle, listArticles, saveArticle } from "@/lib/articles";
import { sameUrl } from "@/lib/urls";
import { youTubeArticle } from "@/lib/youtube";
import { hackerNewsArticle } from "@/lib/hn";
import { podcastArticle } from "@/lib/podcast";
import { gutenbergArticle, librivoxArticle, withRecording } from "@/lib/library/sources";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  return Response.json(await listArticles());
}

/** Save a link. Body: { url, html? }. The Shortcut can also send plain text containing a URL. */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();

  let url = "";
  let html: string | undefined;
  let body: { url?: string; html?: string; feed?: string; cover?: string; title?: string; author?: string; librivox?: string | number; document?: UploadedDocument } | null = null;
  let text = "";
  // The Shortcut may send the page as JSON under any content type, as a form, or as a file in a form.
  const type = req.headers.get("content-type") ?? "";
  if (/multipart\/form-data/.test(type)) {
    const form = await req.formData().catch(() => null);
    for (const value of form?.values() ?? []) {
      const part = typeof value === "string" ? value : await value.text();
      if (part.trim()) {
        text = part;
        break;
      }
    }
  } else {
    text = await req.text();
    // A real form (not JSON sent with a form's type): its url and html fields.
    if (/x-www-form-urlencoded/.test(type) && !/^\s*[{[]/.test(text)) {
      const form = new URLSearchParams(text);
      if (form.get("url") || form.get("html")) body = { url: form.get("url") ?? "", html: form.get("html") ?? "" };
    }
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") body = parsed;
  } catch {}
  if (body?.document) return saveDocument(body.document);
  if (body) {
    url = body.url ?? "";
    html = typeof body.html === "string" && body.html.length > 200 ? body.html : undefined;
  }
  // No address given: the first link in what was sent, or the page's own canonical address.
  if (!url) {
    const plain = text.replace(/\\\//g, "/");
    url =
      plain.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i)?.[1] ??
      plain.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)/i)?.[1] ??
      plain.match(/https?:\/\/[^\s"'<>]+/)?.[0] ??
      "";
    if (!html && /<html[\s>]/i.test(plain) && plain.length > 200) html = plain;
  }

  try {
    url = new URL(url.trim()).toString();
  } catch {
    // Say what arrived, so a Shortcut that's set up wrong shows why.
    const got = text ? `${text.length} characters of ${type || "unknown type"}` : `nothing (${type || "no type"})`;
    return Response.json({ error: `That isn’t a link. Reader got ${got}.` }, { status: 400 });
  }

  // The same link sent twice at once (a double tap, the share sheet and a paste): the second waits for
  // the first and then finds it saved, rather than both saving a copy.
  const key = sameUrl(url);
  const earlier = saving.get(key);
  let done = () => {};
  if (earlier) await earlier;
  else saving.set(key, new Promise<void>((r) => (done = r)));

  try {
    // Already saved: hand back the copy you have rather than adding it again.
    const library = await listArticles(); // read once for both checks
    const findSaved = (u: string) => library.find((m) => m.url && sameUrl(m.url) === sameUrl(u)) ?? null;
    const before = findSaved(url);
    // A book saved earlier as text only, now asked for with its recording: add the recording to it.
    if (before && !before.chapters && Number(body?.librivox) && before.domain === "gutenberg.org") {
      const saved = await getArticle(before.id);
      const upgraded = saved ? await withRecording(saved, Number(body?.librivox)) : null;
      if (upgraded?.chapters) {
        await saveArticle(upgraded);
        const { blocks: _b, ...meta } = upgraded;
        return Response.json({ ...meta, existing: true });
      }
    }
    if (before) return Response.json({ ...before, existing: true });
    // From a feed: a podcast episode comes with its audio. Otherwise a video, or a page to read.
    const fromFeed = typeof body?.feed === "string" ? await podcastArticle(url, body.feed).catch(() => null) : null;
    // From the Library: a book's text from Project Gutenberg, or its LibriVox recording.
    const cover = typeof body?.cover === "string" && /^https:\/\//.test(body.cover) ? body.cover : undefined;
    const text = fromFeed ? null : await gutenbergArticle(url);
    const recording = Number(body?.librivox) || 0; // the same book's recording, played above its text
    const fromLibrary = fromFeed ?? (text && recording ? await withRecording(text, recording) : text) ?? (await librivoxArticle(url, cover));
    // The Library's own title and author read better than the catalogue's ("Frankenstein; or, The modern Prometheus").
    if (fromLibrary && !fromFeed) {
      if (typeof body?.title === "string" && body.title.trim()) fromLibrary.title = body.title.trim().slice(0, 300);
      if (typeof body?.author === "string" && body.author.trim()) fromLibrary.author = body.author.trim().slice(0, 200);
      if (cover) fromLibrary.image = cover;
    }
    const article = fromLibrary ?? (await youTubeArticle(url)) ?? (await hackerNewsArticle(url)) ?? (await extract(url, html));
    if (!article.blocks.length) {
      return Response.json({ error: "Couldn’t find an article on that page." }, { status: 422 });
    }
    // The page may name itself differently from the link that led to it.
    const after = article.url && article.url !== url ? findSaved(article.url) : null;
    if (after) return Response.json({ ...after, existing: true });
    await saveArticle(article);
    const { blocks: _b, ...meta } = article;
    return Response.json(meta, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save that page.";
    return Response.json({ error: message }, { status: 422 });
  } finally {
    if (!earlier) {
      saving.delete(key);
      done();
    }
  }
}

const saving = new Map<string, Promise<void>>();

type UploadedDocument = {
  title?: string;
  author?: string;
  name?: string;
  blocks?: { type?: string; text?: string; level?: number }[];
  cover?: string;
};

/** A document read in the browser (a PDF): its title and paragraphs arrive ready, with the first page as a cover. */
async function saveDocument(doc: UploadedDocument) {
  const blocks: Block[] = [];
  for (const b of (doc.blocks ?? []).slice(0, 5000)) {
    const text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim() : "";
    if (!text) continue;
    if (b.type === "h") blocks.push({ type: "h", text: text.slice(0, 300), level: b.level === 1 ? 1 : 2 });
    else for (const part of splitLong(text)) blocks.push({ type: "p", text: part });
  }
  if (!blocks.some((b) => b.type === "p")) {
    return Response.json({ error: "There’s no text to read in that PDF. It may be a scan." }, { status: 422 });
  }

  const id = newId();
  let image: string | undefined;
  const cover = doc.cover?.match(/^data:image\/jpeg;base64,(.+)$/)?.[1];
  if (cover && cover.length < 1_500_000) {
    image = (await save(`images/${id}.jpg`, Buffer.from(cover, "base64"), "image/jpeg")).url;
  }

  const wordCount = blocks.map((b) => b.text).join(" ").split(/\s+/).length;
  const article: Article = {
    id,
    url: "",
    title: (doc.title || doc.name || "Untitled PDF").replace(/\s+/g, " ").trim().slice(0, 300),
    site: "PDF",
    domain: "pdf",
    author: doc.author?.slice(0, 200) || undefined,
    image,
    wordCount,
    minutes: Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    blocks,
  };
  await saveArticle(article);
  const { blocks: _b, ...meta } = article;
  return Response.json(meta, { status: 201 });
}
