import "server-only";
import { googleRequest } from "./tts";

// Paragraph audio in Google Cloud Storage, when GCS_BUCKET is set. Each new paragraph is one write;
// Vercel's free Blob plan allows about 2,000 writes a month, which a few long articles a day would use
// up, while Cloud Storage's writes cost a fraction of a cent per thousand. The bucket stays private: the
// app reads the audio with its own Google sign-in and passes it on through /api/audio.

export const bucket = () => process.env.GCS_BUCKET || "";
const API = "https://storage.googleapis.com";
const name = (pathname: string) => encodeURIComponent(pathname);

async function auth(): Promise<Record<string, string>> {
  const g = await googleRequest();
  if (!g?.headers.authorization) throw new Error("No Google sign-in for Cloud Storage");
  const { "content-type": _c, ...rest } = g.headers;
  return rest;
}

/** Whether a file exists (a metadata read). */
export async function gcsExists(pathname: string): Promise<boolean> {
  const res = await fetch(`${API}/storage/v1/b/${bucket()}/o/${name(pathname)}?fields=name`, { headers: await auth() });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Cloud Storage ${res.status}`);
  return true;
}

export async function gcsSave(pathname: string, body: Buffer, contentType: string, cache = "private, max-age=31536000, immutable") {
  const res = await fetch(`${API}/upload/storage/v1/b/${bucket()}/o?uploadType=media&name=${name(pathname)}`, {
    method: "POST",
    headers: { ...(await auth()), "content-type": contentType, "cache-control": cache },
    body: new Uint8Array(body),
  });
  if (!res.ok) throw new Error(`Couldn’t save to Cloud Storage (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

/** A file's bytes, or the part asked for with a Range header. */
export async function gcsRead(pathname: string, range?: string | null): Promise<Response> {
  return fetch(`${API}/storage/v1/b/${bucket()}/o/${name(pathname)}?alt=media`, {
    headers: { ...(await auth()), ...(range ? { range } : {}) },
  });
}

/** Delete every file under a folder. */
export async function gcsRemovePrefix(prefix: string) {
  const headers = await auth();
  let page = "";
  do {
    const res = await fetch(`${API}/storage/v1/b/${bucket()}/o?prefix=${name(prefix)}&fields=items(name),nextPageToken${page ? `&pageToken=${page}` : ""}`, { headers });
    if (!res.ok) return;
    const json = (await res.json()) as { items?: { name: string }[]; nextPageToken?: string };
    await Promise.all((json.items ?? []).map((i) => fetch(`${API}/storage/v1/b/${bucket()}/o/${name(i.name)}`, { method: "DELETE", headers })));
    page = json.nextPageToken ?? "";
  } while (page);
}
