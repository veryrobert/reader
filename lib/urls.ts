/** A link reduced to what identifies the page: no tracking tags, fragment, "www." or trailing slash. */
export function sameUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, "").toLowerCase();
    const yt = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" ? (u.searchParams.get("v") ?? u.pathname.match(/^\/(shorts|live|embed)\/([\w-]+)/)?.[2]) : null;
    if (yt) return `youtube:${yt}`;
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref$|ref_src|s$|source$|smid|cmpid)/i.test(k)) u.searchParams.delete(k);
    }
    u.searchParams.sort();
    const q = u.searchParams.toString();
    return `${host}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
  } catch {
    return url;
  }
}

/**
 * What identifies a picture whatever size, crop or file type it was served at: its address without
 * the query, the extension, or the endings sites add per copy ("-800x450", "-scaled", "-Social",
 * "-Lede"). Two copies of the same photo give the same key.
 */
const COPY_ENDING = /-(?:\d{2,4}x\d{2,4}|\d{3,4}|scaled|social|lede|default|mobile|desktop|hero|featured|share|og|thumb|thumbnail|wide|square|large|medium|small|full|\d)$/; // "-1", "-2": a second upload of the same file

export function imageKey(src: string | undefined): string {
  if (!src) return "";
  try {
    const u = new URL(src);
    let key = `${u.hostname}${u.pathname}`.toLowerCase().replace(/(\.(jpe?g|png|webp|gif|avif))+$/, "").replace(/\.\w+$/, "");
    while (COPY_ENDING.test(key)) key = key.replace(COPY_ENDING, "");
    return key;
  } catch {
    return src;
  }
}
/** The file's own name, when it's distinctive enough to identify the photo on its own (an id or hash). */
function fileStem(src: string): string {
  const stem = imageKey(src).split("/").pop() ?? "";
  return stem.length >= 16 && /\d/.test(stem) && /[a-z]/.test(stem) ? stem : "";
}
/**
 * Two addresses for the same photo. Image services put the size and crop in the folders
 * ("/news/1024/branded_news/…/abc.jpg" and "/news/480/cpsprodpb/…/abc.jpg") but keep the file name,
 * so a long, id-like file name on the same site counts too.
 */
export function sameImage(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  if (imageKey(a) === imageKey(b)) return true;
  const sa = fileStem(a);
  if (!sa || sa !== fileStem(b)) return false;
  const site = (s: string) => {
    try {
      return new URL(s).hostname.split(".").slice(-2).join(".");
    } catch {
      return s;
    }
  };
  return site(a) === site(b);
}

/** A feed's small picture swapped for a bigger one, where the site's addresses allow it. */
export function sharper(src: string): string {
  return src
    .replace(/(ichef\.bbci\.co\.uk\/ace\/(?:standard|ws))\/\d+\//, "$1/976/") // BBC
    .replace(/(thejournal\.ie\/media\/.+)-\d{2,4}x\d{2,4}(\.\w+)$/, "$1$2") // TheJournal
    .replace(/(irishtimes\.com\/resizer\/.+[?&]width=)\d+/, "$11200"); // The Irish Times
}
