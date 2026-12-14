"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordField() {
  const [show, setShow] = useState(false);
  return (
    <>
      <input
        name="token"
        type={show ? "text" : "password"}
        autoFocus
        autoComplete="current-password"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="Password"
        className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-ink-3 sm:text-[15px]"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="grid size-10 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:text-ink"
      >
        {show ? <EyeOff size={18} strokeWidth={1.6} /> : <Eye size={18} strokeWidth={1.6} />}
      </button>
    </>
  );
}
