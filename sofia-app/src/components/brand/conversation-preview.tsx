import { CalendarCheckIcon } from "lucide-react";

import { keepTogether } from "@/lib/format";

import { SofiaMark } from "./logo";

export interface PreviewMessage {
  from: "client" | "sofia";
  text: string;
}

/** Seconds between two messages, and how long SOFIA "writes" before hers. */
const STEP = 1.1;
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
  className,
}: {
  messages: PreviewMessage[];
  /** What the exchange leads to ("Rendez-vous réservé"). */
  outcome: string;
  caption: string;
  className?: string;
}) {
  return (
    <figure className={className} aria-label={caption}>
      <figcaption className="mb-3 text-[0.8125rem] text-white/65">{caption}</figcaption>
      <div className="space-y-2.5 rounded-2xl bg-white/8 p-4">
        {messages.map((message, index) => {
          const at = START + index * STEP;
          if (message.from === "client") {
            return (
              <div key={index} className="flex justify-end">
                <p
                  className="motion-rise max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-[0.8125rem] leading-relaxed bg-white/12 text-white"
                  style={{ animationDelay: `${at}s` }}
                >
                  {keepTogether(message.text)}
                </p>
              </div>
            );
          }
          return (
            <div key={index} className="relative flex items-end gap-2">
              <span className="motion-pop" style={{ animationDelay: `${at - 0.95}s` }}>
                <SofiaMark className="size-6" />
              </span>
              <span
                className="motion-typing absolute bottom-0 left-8 flex gap-1 rounded-2xl rounded-bl-md px-3.5 py-3 bg-white"
                style={{ animationDelay: `${at - 0.95}s` }}
                aria-hidden
              >
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className="motion-typing-dot size-1.5 rounded-full bg-wine/60" style={{ animationDelay: `${dot * 0.15}s` }} />
                ))}
              </span>
              <p
                className="motion-rise relative max-w-[80%] rounded-2xl rounded-bl-md px-3.5 py-2 text-[0.8125rem] leading-relaxed bg-white text-foreground"
                style={{ animationDelay: `${at + 0.05}s` }}
              >
                {keepTogether(message.text)}
              </p>
            </div>
          );
        })}
        <div className="flex justify-end pt-1">
          <span
            className="motion-pop inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-medium bg-wine-accent text-wine"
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
