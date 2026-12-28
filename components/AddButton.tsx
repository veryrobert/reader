"use client";

import { Check, CircleNotch, Plus } from "@phosphor-icons/react";

/** Add to the queue: a plus in a circle, a spinner while it saves, a tick once it's in. */
export default function AddButton({ saved, saving, onAdd, className = "" }: { saved: boolean; saving: boolean; onAdd: () => void; className?: string }) {
  return (
    <button
      onClick={onAdd}
      disabled={saved || saving}
      aria-label={saved ? "In your queue" : saving ? "Adding" : "Add to queue"}
      title={saved ? "In your queue" : "Add to queue"}
      className={`hit grid size-7 shrink-0 place-items-center rounded-full transition-colors ${
        saved ? "bg-ink/[0.07] text-ink-3" : "text-ink-2 ring-1 ring-line hover:text-ink active:scale-95"
      } ${className}`}
    >
      {saved ? <Check size={12} weight="bold" /> : saving ? <CircleNotch size={12} className="animate-spin" /> : <Plus size={12} weight="bold" />}
    </button>
  );
}
