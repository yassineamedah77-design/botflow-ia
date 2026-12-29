import { cn } from "cn";
import { ArrowDownRightIcon, ArrowUpRightIcon, InfoIcon, MoveRightIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { deltaTone, formatDelta, type Delta } from "@/lib/dashboard";

const TONE_CLASS = {
  good: "text-success",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
  none: "text-muted-foreground",
} as const;

/** Change against the previous period: arrow + signed value, never colour alone. */
export function DeltaBadge({ delta, comparison, className }: { delta: Delta; comparison: string; className?: string }) {
  const tone = deltaTone(delta);
  if (delta.fromZero) {
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>
        0 avant
      </span>
    );
  }
  if (tone === "none") return <span className={cn("text-xs text-muted-foreground", className)}>Sans comparaison</span>;
  const Icon = tone === "neutral" ? MoveRightIcon : (delta.value ?? 0) > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
  const meaning = tone === "good" ? "en progrès" : tone === "bad" ? "en recul" : "stable";
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", TONE_CLASS[tone], className)}>
      <Icon className="size-3.5" aria-hidden />
      {formatDelta(delta)}
      <span className="sr-only">
        {" "}
        ({meaning}, {comparison})
      </span>
    </span>
  );
}

export interface KpiItem {
  key: string;
  label: string;
  value: string;
  /** How the figure is computed, in plain words. */
  hint: string;
  delta: Delta;
}

/** How a figure is computed. Appears on hover and focus, always there on touch screens. */
function KpiHint({ item }: { item: KpiItem }) {
  return (
    <Tooltip>
      <TooltipTrigger className="-m-1 rounded-full p-1 text-muted-foreground opacity-0 transition-opacity outline-none group-hover/kpi:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:opacity-100">
        <InfoIcon className="size-3.5" aria-hidden />
        <span className="sr-only">Comment « {item.label} » est calculé</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 leading-relaxed">{item.hint}</TooltipContent>
    </Tooltip>
  );
}

/** A few headline figures side by side, on one sheet divided by hairlines. */
export function KpiStrip({ title, items, comparison }: { title: string; items: KpiItem[]; comparison: string }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-xl border border-border bg-border">
      <div className="grid grid-cols-2 gap-px lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.key} className="group/kpi bg-card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[0.8125rem] leading-snug font-normal tracking-normal text-muted-foreground">{item.label}</h3>
              <KpiHint item={item} />
            </div>
            <p className="mt-2 text-[1.75rem] leading-none font-semibold tracking-[-0.035em] text-foreground">{item.value}</p>
            <DeltaBadge delta={item.delta} comparison={comparison} className="mt-3" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The twelve indicators of the dashboard (specification §12) as a ledger:
 * three subjects, four lines each. Figures line up, so a column reads at a
 * glance where twelve tiles would each ask for attention.
 */
export function KpiLedger({ groups, comparison }: { groups: Array<{ title: string; items: KpiItem[] }>; comparison: string }) {
  return (
    <div className="grid overflow-hidden rounded-xl border border-border bg-card max-xl:divide-y xl:grid-cols-3 xl:divide-x">
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title} className="px-5 pt-5 pb-2">
          <h3 className="text-[0.9375rem] font-semibold">{group.title}</h3>
          <ul className="mt-2 divide-y divide-border">
            {group.items.map((item) => (
              <li key={item.key} className="group/kpi flex min-h-14 items-center gap-3 py-2">
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <h4 className="text-sm leading-snug font-normal tracking-normal text-muted-foreground">{item.label}</h4>
                  <KpiHint item={item} />
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-lg leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums">{item.value}</span>
                  <DeltaBadge delta={item.delta} comparison={comparison} className="leading-none" />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
