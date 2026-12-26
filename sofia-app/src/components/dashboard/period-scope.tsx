"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type * as React from "react";

import { segmentedItem, segmentedTrack } from "@/components/ui/segmented";
import { DASHBOARD_PERIOD_LABELS, DASHBOARD_PERIODS, type DashboardPeriod } from "@/lib/dashboard";

/**
 * Period selector of the dashboard and everything it scopes. While the new
 * period loads, the current figures stay in place, dimmed: no blank state,
 * no layout jump.
 */
export function PeriodScope({
  period,
  heading,
  children,
}: {
  period: DashboardPeriod;
  heading: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <section aria-labelledby="results-title" aria-busy={pending}>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {heading}
        <nav aria-label="Période" className={segmentedTrack}>
          {DASHBOARD_PERIODS.map((option) => {
            const href = option === "month" ? "/dashboard" : `/dashboard?period=${option}`;
            const selected = option === period;
            return (
              <Link
                key={option}
                href={href}
                scroll={false}
                aria-current={selected ? "page" : undefined}
                onClick={(event) => {
                  // Plain clicks navigate in a transition, to dim the figures meanwhile.
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  startTransition(() => router.push(href, { scroll: false }));
                }}
                className={segmentedItem(selected, "px-2.5 sm:px-3")}
              >
                {DASHBOARD_PERIOD_LABELS[option]}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className={cn("transition-opacity duration-200", pending && "pointer-events-none opacity-55")}>{children}</div>
    </section>
  );
}
