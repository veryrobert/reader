import { ArrowRight } from "lucide-react";
import PasswordField from "@/components/PasswordField";

export const dynamic = "force-dynamic";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center px-6">
      <form action="/api/login" method="post" className="w-full max-w-sm">
        <p className="title-serif text-[40px] leading-none">Reader</p>
        <p className="mt-3 text-[15px] text-ink-2">Enter your password to open your library.</p>
        <input type="hidden" name="next" value={next ?? "/"} />
        <div className="mt-8 flex items-center gap-1 rounded-full bg-surface p-1.5 pl-5 shadow-float ring-1 ring-line">
          <PasswordField />
          <button
            aria-label="Sign in"
            className="grid size-10 place-items-center rounded-full bg-pill text-pill-ink transition-transform duration-150 active:scale-95"
          >
            <ArrowRight size={18} strokeWidth={1.75} />
          </button>
        </div>
        {error ? <p className="mt-4 pl-5 text-[14px] text-ink-2">That password didn’t match.</p> : null}
      </form>
    </main>
  );
}
