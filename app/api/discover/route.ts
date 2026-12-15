import { isAuthed, unauthorized } from "@/lib/auth";
import { buildDiscover, hideFromDiscover, readDiscover } from "@/lib/discover";

export const runtime = "nodejs";
export const maxDuration = 60;

/** GET → the current picks, built now if there are none yet. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const current = (await readDiscover()) ?? (await buildDiscover());
  return Response.json(current, { headers: { "cache-control": "no-store" } });
}

/** POST → rebuild now (pull to refresh). POST { hide: url } → not for me. */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { hide?: string };
  if (typeof body.hide === "string") {
    await hideFromDiscover(body.hide);
    return Response.json({ ok: true });
  }
  return Response.json(await buildDiscover({ fresh: true }), { headers: { "cache-control": "no-store" } });
}
