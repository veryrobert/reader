import { redirect } from "next/navigation";
import { isAuthed } from "@/lib/auth";
import { listArticles } from "@/lib/articles";
import { readState } from "@/lib/state";
import App from "@/components/App";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (!(await isAuthed())) {
    const params = new URLSearchParams(
      Object.entries(await searchParams).filter((e): e is [string, string] => Boolean(e[1])),
    ).toString();
    redirect(`/login?next=${encodeURIComponent(params ? `/?${params}` : "/")}`);
  }
  // If the state can't be read, open anyway; the app fetches it again as soon as it starts.
  const [articles, state] = await Promise.all([listArticles(), readState().catch(() => undefined)]);
  return <App initialArticles={articles} initialState={state} />;
}
