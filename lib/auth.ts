import "server-only";
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";

export const COOKIE = "reader_session";

const digest = (value: string) => createHash("sha256").update(value).digest();

function matches(candidate: string | undefined | null): boolean {
  const token = process.env.APP_TOKEN;
  if (!token) return process.env.NODE_ENV !== "production"; // open locally if unset
  if (!candidate) return false;
  return timingSafeEqual(digest(candidate), digest(token));
}

/** Session value stored in the cookie: a hash, so the token itself never sits in the browser. */
export function sessionValue(): string {
  return createHash("sha256")
    .update(`reader:${process.env.APP_TOKEN ?? "dev"}`)
    .digest("hex");
}

export function checkToken(token: string | undefined | null) {
  return matches(token);
}

export async function isAuthed(req?: Request): Promise<boolean> {
  if (!process.env.APP_TOKEN && process.env.NODE_ENV !== "production") return true;
  const header = req?.headers.get("authorization");
  if (header?.startsWith("Bearer ") && matches(header.slice(7).trim())) return true;
  const jar = await cookies();
  return jar.get(COOKIE)?.value === sessionValue();
}

export const unauthorized = () =>
  Response.json({ error: "Not signed in" }, { status: 401 });
