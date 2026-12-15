import { buildDiscover, readDiscover } from "@/lib/discover";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Vercel's scheduled job calls this on Monday and Friday mornings (vercel.json). It only rebuilds the
 * picks and returns nothing from them, and does nothing if they were built in the last six hours.
 * When CRON_SECRET is set, Vercel sends it and anything without it is turned away.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("No", { status: 401 });
  const current = await readDiscover();
  if (current && Date.now() - Date.parse(current.builtAt) < 6 * 3_600_000) return Response.json({ ok: true, skipped: true });
  await buildDiscover();
  return Response.json({ ok: true });
}
