import { isAuthed } from "@/lib/auth";
import { buildDiscover, readDiscover } from "@/lib/discover";

let building = false;

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Vercel's scheduled job calls this on Monday and Friday mornings (vercel.json). It only rebuilds the
 * picks and returns nothing from them, and does nothing if they were built in the last six hours.
 * With CRON_SECRET set, Vercel sends it and anything without it is turned away; without it, only Vercel's
 * scheduler (by its user agent) or you, signed in, can run it.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const fromVercel = secret
    ? req.headers.get("authorization") === `Bearer ${secret}`
    : (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!fromVercel && !(await isAuthed(req))) return new Response("No", { status: 401 });
  // One build at a time on this server, and none if the last was recent.
  if (building) return Response.json({ ok: true, skipped: true });
  const current = await readDiscover();
  if (current && Date.now() - Date.parse(current.builtAt) < 6 * 3_600_000) return Response.json({ ok: true, skipped: true });
  building = true;
  try {
    await buildDiscover({ fresh: true });
  } finally {
    building = false;
  }
  return Response.json({ ok: true });
}
