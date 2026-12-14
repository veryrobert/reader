import { isAuthed, unauthorized } from "@/lib/auth";
import { readLocal } from "@/lib/storage";

export const runtime = "nodejs";

// Serves files from ./.data when running locally without Vercel Blob.
const TYPES: Record<string, string> = { mp3: "audio/mpeg", json: "application/json" };

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await isAuthed(req))) return unauthorized();
  const { path } = await params;
  const pathname = path.join("/");
  if (pathname.includes("..")) return new Response("Bad path", { status: 400 });
  const file = await readLocal(pathname);
  if (!file) return new Response("Not found", { status: 404 });
  const ext = pathname.split(".").pop() ?? "";
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}
