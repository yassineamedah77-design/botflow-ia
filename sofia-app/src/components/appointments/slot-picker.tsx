"use client";

import { cn } from "cn";
import { Loader2Icon } from "lucide-react";

export type SlotState = { status: "idle" } | { status: "loading" } | { status: "ready"; slots: string[] } | { status: "error"; message: string };

const label = (time: string) => {
  const [hour, minute] = time.split(":");
  return `${Number(hour)} h${minute === "00" ? "" : ` ${minute}`}`;
};

/** Free slots of a day as buttons. Every slot shown was free when the day was loaded. */
export function SlotPicker({ state, value, onChange, idle }: { state: SlotState; value: string; onChange: (time: string) => void; idle: string }) {
  if (state.status === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2Icon className="size-4 animate-spin" aria-hidden />
        Recherche des créneaux libres…
      </p>
    );
  }
  if (state.status === "error") return <p className="text-sm text-destructive">{state.message}</p>;
  if (state.status === "idle") return <p className="text-sm text-muted-foreground">{idle}</p>;
  if (state.slots.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Aucun créneau libre ce jour-là : l&apos;établissement est fermé ou complet. Essayez une autre date.
      </p>
    );
  }
  return (
    <div role="radiogroup" aria-label="Créneaux libres" className="grid max-h-44 grid-cols-4 gap-2 overflow-y-auto p-0.5 sm:grid-cols-6">
      {state.slots.map((time, index) => (
        <button
          key={time}
          type="button"
          role="radio"
          aria-checked={value === time}
          onClick={() => onChange(time)}
          style={{ animationDelay: `${Math.min(index, 14) * 18}ms` }}
          className={cn(
            "motion-pop h-9 rounded-lg border border-border bg-card text-[0.8125rem] font-medium tabular-nums transition-[background-color,border-color,transform] duration-150 outline-none hover:-translate-y-px hover:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/40",
            value === time && "border-primary bg-primary text-primary-foreground hover:border-primary",
          )}
        >
          {label(time)}
        </button>
      ))}
    </div>
  );
}
