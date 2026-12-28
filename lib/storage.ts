import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { put, del, list, head, get, BlobPreconditionFailedError } from "@vercel/blob";
import { createHash } from "node:crypto";
import { bucket, gcsExists, gcsRead, gcsRemovePrefix, gcsSave } from "./gcs";

// Vercel Blob in production. A local ./.data folder when no Blob token is set.

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const LOCAL_ROOT = path.resolve(process.env.READER_DATA_DIR || path.join(process.cwd(), ".data")); // the tests use their own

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
    // One read through the CDN (free when it's cached) rather than a lookup and then a read.
    const r = await get(pathname, { access: "public" }).catch(() => null);
    return r?.statusCode === 200 ? new Response(r.stream).text() : null;
  }
  try {
    return await fs.readFile(path.join(LOCAL_ROOT, pathname), "utf8");
  } catch {
    return null;
  }
}

/** The address of a stored file if it exists, read through the CDN (free when cached). */
export async function exists(pathname: string): Promise<Stored | null> {
  if (!useBlob()) return find(pathname);
  const r = await get(pathname, { access: "public" }).catch(() => null);
  if (!r) return null;
  r.stream?.cancel().catch(() => {});
  return { pathname: r.blob.pathname, url: r.blob.url };
}

/** Read a file that changes often, straight from storage rather than the CDN. */
export async function readFresh(pathname: string): Promise<string | null> {
  return (await readDoc(pathname)).text;
}

/** A file read fresh, with the tag that says which version it is. */
export async function readDoc(pathname: string): Promise<{ text: string | null; etag: string | null }> {
  if (useBlob()) {
    // The SDK's useCache:false only skips the CDN for private stores, so for this public one the
    // address is asked for directly with the cache bypassed; otherwise a copy up to a minute old (and
    // its old version tag) comes back, and every conditional write after a change fails.
    try {
      const res = await fetch(freshUrl(pathname), { cache: "no-store" });
      if (res.status === 404) return { text: null, etag: null };
      if (res.ok) return { text: await res.text(), etag: res.headers.get("etag") };
      console.error(`Fresh read of ${pathname} failed: ${res.status}`);
    } catch (err) {
      console.error(`Fresh read of ${pathname} failed:`, err);
    }
    // Fall back to the SDK's read, which may be a little stale but works.
    const r = await get(pathname, { access: "public", useCache: false });
    if (!r || r.statusCode !== 200) return { text: null, etag: null };
    return { text: await new Response(r.stream).text(), etag: r.blob.etag };
  }
  try {
    const text = await fs.readFile(path.join(LOCAL_ROOT, pathname), "utf8");
    return { text, etag: createHash("sha1").update(text).digest("hex") };
  } catch {
    return { text: null, etag: null };
  }
}

/**
 * Read a JSON file, change it, and write it back only if nobody else wrote it in between; if they
 * did, read it again and redo the change. One read and one write, and no change is ever lost.
 */
/** The store's own address for a file, with the CDN cache bypassed. */
function freshUrl(pathname: string) {
  const storeId = (process.env.BLOB_READ_WRITE_TOKEN ?? "").split("_")[3] ?? "";
  return `https://${storeId}.public.blob.vercel-storage.com/${pathname}?cache=0&t=${Date.now()}`;
}

const locks = new Map<string, Promise<unknown>>();

export async function updateDoc<T>(pathname: string, start: () => Promise<T>, change: (value: T) => void): Promise<T> {
  // Changes from this server go one at a time; ones from elsewhere are caught by the conditional write.
  const before = locks.get(pathname) ?? Promise.resolve();
  const run = before.catch(() => {}).then(() => updateOnce(pathname, start, change));
  locks.set(pathname, run);
  try {
    return await run;
  } finally {
    if (locks.get(pathname) === run) locks.delete(pathname);
  }
}

async function updateOnce<T>(pathname: string, start: () => Promise<T>, change: (value: T) => void): Promise<T> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { text, etag } = await readDoc(pathname);
    const value = text ? (JSON.parse(text) as T) : await start();
    change(value);
    const body = JSON.stringify(value);
    if (!useBlob()) {
      await save(pathname, body, "application/json");
      return value;
    }
    try {
      await put(pathname, body, {
        access: "public",
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 60,
        // The last try writes regardless, rather than lose the change.
        ...(etag && attempt < 5 ? { ifMatch: etag } : {}),
      });
      return value;
    } catch (err) {
      if (!(err instanceof BlobPreconditionFailedError)) throw err;
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
    }
  }
  throw new Error("Couldn’t save: too many changes at once");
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
    await del(pathname).catch(() => {}); // deletes are free and need no lookup first
    return;
  }
  await fs.rm(path.join(LOCAL_ROOT, pathname), { force: true });
}

// ---- Audio --------------------------------------------------------------------------------------
// Paragraph audio goes to Google Cloud Storage when GCS_BUCKET is set (see lib/gcs.ts), and is served
// through /api/audio. Audio made before that stays in Blob storage and is still used.


const audioUrl = (pathname: string) => `/api/audio/${pathname.split("/").map(encodeURIComponent).join("/")}`;

/** Where a paragraph's audio is, if it has been made. */
export async function findAudio(pathname: string): Promise<Stored | null> {
  if (bucket() && (await gcsExists(pathname).catch(() => false))) return { pathname, url: audioUrl(pathname) };
  return exists(pathname);
}

/**
 * Small files written often (word timings, Discover's picks): kept in Cloud Storage beside the audio when
 * there's a bucket, because Vercel Blob's free plan allows only 2,000 writes a month and then shuts the
 * store, library and all. Files written before this are still read from Blob.
 */
export async function saveData(pathname: string, text: string) {
  if (bucket()) return gcsSave(pathname, Buffer.from(text), "application/json", "no-store");
  await save(pathname, text, "application/json", 60);
}

export async function readData(pathname: string): Promise<string | null> {
  if (bucket()) {
    const res = await gcsRead(pathname).catch(() => null);
    if (res?.ok) return res.text();
  }
  return readFresh(pathname);
}

export async function saveAudio(pathname: string, body: Buffer): Promise<Stored> {
  if (bucket()) {
    await gcsSave(pathname, body, "audio/mpeg");
    return { pathname, url: audioUrl(pathname) };
  }
  return save(pathname, body, "audio/mpeg");
}

/** The bytes of a paragraph's audio, wherever it is. */
export async function readAudio(found: Stored): Promise<Buffer | null> {
  if (found.url.startsWith("/api/audio/")) {
    const res = await gcsRead(found.pathname);
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  }
  if (found.url.startsWith("http")) return Buffer.from(await (await fetch(found.url)).arrayBuffer());
  return readLocal(found.pathname);
}

/** Audio and timings for an article. With a bucket they live there; listing Blob for old copies too would
 * count two of its 2,000 monthly writes against every deletion, so old ones there are left. */
export async function removeAudio(prefix: string) {
  if (bucket()) await gcsRemovePrefix(prefix).catch(() => {});
  else await removePrefix(prefix);
}
