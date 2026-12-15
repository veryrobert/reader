import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { listArticles } from "@/lib/articles";
import { readState } from "@/lib/state";
import App from "@/components/App";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await isAuthed())) {
    // Keep every value, so a link with several ?feed= or ?save= survives signing in.
    const params = new URLSearchParams(
      Object.entries(await searchParams).flatMap(([k, v]) =>
        (Array.isArray(v) ? v : [v]).filter((x): x is string => Boolean(x)).map((x) => [k, x] as [string, string]),
      ),
    ).toString();
    redirect(`/login?next=${encodeURIComponent(params ? `/?${params}` : "/")}`);
  }
  // If the state can't be read, open anyway; the app fetches it again as soon as it starts.
  const [articles, state] = await Promise.all([
    listArticles().catch((err) => (console.error("Library read failed:", err), [])),
    readState().catch(() => undefined),
  ]);
  return <App initialArticles={articles} initialState={state} renderedAt={Date.now()} />;
}
