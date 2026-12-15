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
