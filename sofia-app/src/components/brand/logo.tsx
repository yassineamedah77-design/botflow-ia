import { cn } from "cn";

/**
 * SOFIA's symbol: a client's message and SOFIA's answer, one under the other,
 * tails facing. The answer is the coral one.
 */
export function LogoSymbol({ className, tone = "ink" }: { className?: string; tone?: "ink" | "paper" }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden className={cn("size-7 shrink-0", className)}>
      <path
        d="M3 9.25A5.25 5.25 0 0 1 8.25 4h7.5a4.75 4.75 0 0 1 0 9.5H4A1 1 0 0 1 3 12.5V9.25Z"
        className={tone === "ink" ? "fill-foreground" : "fill-white"}
      />
      <path d="M25 18.75A5.25 5.25 0 0 1 19.75 24h-7.5a4.75 4.75 0 0 1 0-9.5H24a1 1 0 0 1 1 1v3.25Z" className="fill-sofia" />
    </svg>
  );
}

/** SOFIA wordmark, with its symbol. */
export function Logo({
  className,
  size = "md",
  tone = "ink",
  withTagline = false,
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
  tone?: "ink" | "paper";
  withTagline?: boolean;
}) {
  const text = { sm: "text-base", md: "text-[1.0625rem]", lg: "text-2xl" }[size];
  const symbol = { sm: "size-6", md: "size-[1.625rem]", lg: "size-9" }[size];
  return (
    <span className={cn("inline-flex items-center gap-2 leading-none", className)}>
      <LogoSymbol className={symbol} tone={tone} />
      <span className={cn("font-heading font-semibold tracking-[-0.01em]", text, tone === "ink" ? "text-foreground" : "text-white")}>SOFIA</span>
      {withTagline ? (
        <span className={cn("border-l pl-2.5 text-[0.8125rem] font-normal", tone === "ink" ? "border-input text-muted-foreground" : "border-white/20 text-white/65")}>
          par BotFlow IA
        </span>
      ) : null}
    </span>
  );
}

/** Round avatar standing for SOFIA in conversations and status chips. */
export function SofiaMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-wine", className)}>
      <LogoSymbol className="size-[62%]" tone="paper" />
    </span>
  );
}
