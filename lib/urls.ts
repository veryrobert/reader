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
const COPY_ENDING = /-(?:\d{2,4}x\d{2,4}|\d{3,4}|scaled|social|lede|default|mobile|desktop|hero|featured|share|og|thumb|thumbnail|wide|square|large|medium|small|full)$/;

export function imageKey(src: string | undefined): string {
  if (!src) return "";
  try {
    const u = new URL(src);
    let key = `${u.hostname}${u.pathname}`.toLowerCase().replace(/\.\w+$/, "");
    while (COPY_ENDING.test(key)) key = key.replace(COPY_ENDING, "");
    return key;
  } catch {
    return src;
  }
}
export const sameImage = (a?: string, b?: string) => Boolean(a && b) && imageKey(a) === imageKey(b);

/** A feed's small picture swapped for a bigger one, where the site's addresses allow it. */
export function sharper(src: string): string {
  return src
    .replace(/(ichef\.bbci\.co\.uk\/ace\/(?:standard|ws))\/\d+\//, "$1/976/") // BBC
    .replace(/(thejournal\.ie\/media\/.+)-\d{2,4}x\d{2,4}(\.\w+)$/, "$1$2") // TheJournal
    .replace(/(irishtimes\.com\/resizer\/.+[?&]width=)\d+/, "$11200"); // The Irish Times
}
