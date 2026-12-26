import { cn } from "cn"

/*
 * Segmented control: a quiet track, the current choice raised on it. The class
 * names are shared because the choices are links here and buttons there.
 */

export const segmentedTrack = "flex rounded-lg bg-muted p-0.5"

export function segmentedItem(selected: boolean, className?: string) {
  return cn(
    "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[0.4375rem] px-3 text-[0.8125rem] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:flex-none",
    selected && "bg-card text-foreground shadow-sm ring-1 ring-foreground/6",
    className,
  )
}
