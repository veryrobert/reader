import { after } from "next/server";
import { isAuthed, unauthorized } from "@/lib/auth";
import { buildDiscover, hideFromDiscover, readDiscover } from "@/lib/discover";

export const runtime = "nodejs";
export const maxDuration = 60;

let building = false;

/**
 * GET → the current picks, built now if there are none yet. Picks more than four hours old are sent
 * as they are and picked again straight after, so the news is fresh the next time you look.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const current = (await readDiscover()) ?? (await buildDiscover());
  if (Date.now() - Date.parse(current.builtAt) > 4 * 3_600_000 && !building) {
    building = true;
    after(() => buildDiscover({ fresh: true }).catch(() => {}).finally(() => (building = false)));
  }
  return Response.json({ ...current, shown: undefined }, { headers: { "cache-control": "no-store" } });
}

/** POST → rebuild now with other pieces (pull to refresh). POST { hide: url } → not for me. */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { hide?: string };
  if (typeof body.hide === "string") {
    await hideFromDiscover(body.hide);
    return Response.json({ ok: true });
  }
  return Response.json({ ...(await buildDiscover({ fresh: true, again: true })), shown: undefined }, { headers: { "cache-control": "no-store" } });
}
