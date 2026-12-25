import { cn } from "cn";
import { CalendarCheckIcon } from "lucide-react";

import { SofiaMark } from "./logo";

export interface PreviewMessage {
  from: "client" | "sofia";
  text: string;
}

/** Seconds between two messages, and how long SOFIA "writes" before hers. */
const STEP = 1.25;
const START = 0.5;

/**
 * An illustrative exchange that plays once, message by message. The space is
 * reserved from the start, so nothing moves around it, and the whole exchange
 * is in the page for screen readers.
 */
export function ConversationPreview({
  messages,
  outcome,
  caption,
  tone = "dark",
  className,
}: {
  messages: PreviewMessage[];
  /** What the exchange leads to ("Demande transmise à l'équipe"). */
  outcome: string;
  caption: string;
  tone?: "dark" | "light";
  className?: string;
}) {
  const dark = tone === "dark";
  return (
    <figure className={className} aria-label={caption}>
      <figcaption className={cn("mb-3 text-[0.6875rem] font-medium tracking-wide uppercase", dark ? "text-primary-foreground/45" : "text-[#9a8a80]")}>{caption}</figcaption>
      <div className={cn("space-y-2.5 rounded-2xl border p-4 backdrop-blur-sm", dark ? "border-white/10 bg-white/[0.04]" : "border-[#eadfd6] bg-white/85 shadow-lg")}>
        {messages.map((message, index) => {
          const at = START + index * STEP;
          if (message.from === "client") {
            return (
              <div key={index} className="flex justify-end">
                <p
                  className={cn(
                    "motion-rise max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-[0.8125rem] leading-relaxed",
                    dark ? "bg-white/10 text-primary-foreground/90" : "bg-[#f3e9e0] text-[#2b2522]",
                  )}
                  style={{ animationDelay: `${at}s` }}
                >
                  {message.text}
                </p>
              </div>
            );
          }
          return (
            <div key={index} className="relative flex items-end gap-2">
              <span className="motion-pop" style={{ animationDelay: `${at - 0.95}s` }}>
                <SofiaMark className="size-6 text-[0.625rem]" />
              </span>
              <span
                className={cn("motion-typing absolute bottom-0 left-8 flex gap-1 rounded-2xl rounded-bl-md px-3.5 py-3", dark ? "bg-primary-foreground" : "bg-primary")}
                style={{ animationDelay: `${at - 0.95}s` }}
                aria-hidden
              >
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className={cn("motion-typing-dot size-1.5 rounded-full", dark ? "bg-primary/60" : "bg-primary-foreground/70")} style={{ animationDelay: `${dot * 0.15}s` }} />
                ))}
              </span>
              <p
                className={cn(
                  "motion-rise relative max-w-[80%] rounded-2xl rounded-bl-md px-3.5 py-2 text-[0.8125rem] leading-relaxed",
                  dark ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground",
                )}
                style={{ animationDelay: `${at + 0.05}s` }}
              >
                {message.text}
              </p>
            </div>
          );
        })}
        <div className="flex justify-end pt-1">
          <span
            className={cn(
              "motion-pop inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-medium",
              dark ? "bg-sofia/15 text-sofia" : "bg-sofia-soft text-sofia-strong",
            )}
            style={{ animationDelay: `${START + messages.length * STEP - 0.3}s` }}
          >
            <CalendarCheckIcon className="size-3.5" aria-hidden />
            {outcome}
          </span>
        </div>
      </div>
    </figure>
  );
}
