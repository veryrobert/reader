import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { put, del, list, head } from "@vercel/blob";

// Vercel Blob in production. A local ./.data folder when no Blob token is set.

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const LOCAL_ROOT = path.join(process.cwd(), ".data");

export type Stored = { pathname: string; url: string };

export async function save(
  pathname: string,
  body: string | Buffer,
  contentType: string,
  cacheSeconds = 60 * 60 * 24 * 365,
): Promise<Stored> {
  if (useBlob()) {
    const blob = await put(pathname, body, {
      access: "public",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: cacheSeconds,
    });
    return { pathname: blob.pathname, url: blob.url };
  }
  const file = path.join(LOCAL_ROOT, pathname);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  return { pathname, url: `/api/files/${pathname}` };
}

export async function find(pathname: string): Promise<Stored | null> {
  if (useBlob()) {
    try {
      const blob = await head(pathname);
      return { pathname: blob.pathname, url: blob.url };
    } catch {
      return null;
    }
  }
  try {
    await fs.access(path.join(LOCAL_ROOT, pathname));
    return { pathname, url: `/api/files/${pathname}` };
  } catch {
    return null;
  }
}

export async function readText(pathname: string): Promise<string | null> {
  if (useBlob()) {
    const found = await find(pathname);
    if (!found) return null;
    const res = await fetch(found.url, { cache: "no-store" });
    return res.ok ? res.text() : null;
  }
  try {
    return await fs.readFile(path.join(LOCAL_ROOT, pathname), "utf8");
  } catch {
    return null;
  }
}

const knownUrls = new Map<string, string>();

/** Read a file that changes often, skipping the CDN cache. */
export async function readFresh(pathname: string): Promise<string | null> {
  if (!useBlob()) return readText(pathname);
  let url = knownUrls.get(pathname);
  if (!url) {
    const found = await find(pathname);
    if (!found) return null;
    url = found.url;
    knownUrls.set(pathname, url);
  }
  const res = await fetch(`${url}?cache=0&t=${Date.now()}`, { cache: "no-store" });
  if (res.status === 404) {
    knownUrls.delete(pathname);
    return null;
  }
  return res.ok ? res.text() : null;
}

/** Read an item already returned by listPaths without another lookup. */
export async function readStored(item: Stored): Promise<string | null> {
  if (useBlob()) {
    const res = await fetch(item.url, { cache: "no-store" });
    return res.ok ? res.text() : null;
  }
  return readText(item.pathname);
}

export async function readLocal(pathname: string): Promise<Buffer | null> {
  const file = path.join(LOCAL_ROOT, pathname);
  if (!file.startsWith(LOCAL_ROOT)) return null;
  try {
    return await fs.readFile(file);
  } catch {
    return null;
  }
}

export async function listPaths(prefix: string): Promise<Stored[]> {
  if (useBlob()) {
    const out: Stored[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      out.push(...page.blobs.map((b) => ({ pathname: b.pathname, url: b.url })));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  }
  const dir = path.join(LOCAL_ROOT, prefix);
  try {
    const names = await fs.readdir(dir);
    return names.map((n) => ({
      pathname: `${prefix}${n}`,
      url: `/api/files/${prefix}${n}`,
    }));
  } catch {
    return [];
  }
}

export async function removePrefix(prefix: string): Promise<void> {
  if (useBlob()) {
    const items = await listPaths(prefix);
    if (items.length) await del(items.map((i) => i.url));
    return;
  }
  await fs.rm(path.join(LOCAL_ROOT, prefix), { recursive: true, force: true });
}

export async function remove(pathname: string): Promise<void> {
  if (useBlob()) {
    const found = await find(pathname);
    if (found) await del(found.url);
    return;
  }
  await fs.rm(path.join(LOCAL_ROOT, pathname), { force: true });
}
