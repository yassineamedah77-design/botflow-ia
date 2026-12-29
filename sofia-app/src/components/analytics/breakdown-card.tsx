import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { BreakdownRow } from "@/server/services/analytics";

/** Revenue and appointments by service or practitioner, the largest first. */
export function BreakdownCard({ title, description, rows, missing, currency }: { title: string; description: string; rows: BreakdownRow[]; missing: string; currency: string }) {
  const largest = Math.max(0, ...rows.map((row) => row.revenueCents));
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">Aucun rendez-vous sur cette période.</p>
        ) : (
          <ol className="space-y-4">
            {rows.slice(0, 8).map((row, index) => {
              const closed = row.honoured + row.noShows;
              return (
                <li key={row.id ?? "none"}>
                  <div className="flex items-baseline justify-between gap-4 text-sm">
                    <span className="min-w-0 truncate font-medium">{row.name ?? missing}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(row.revenueCents, currency)}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                    <div
                      className="motion-grow-x h-full rounded-full bg-viz-ink"
                      style={{ animationDelay: `${index * 70}ms`, width: `${largest && row.revenueCents ? Math.max(2, (row.revenueCents / largest) * 100) : 0}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {row.appointments} rendez-vous, {row.honoured} honoré{row.honoured > 1 ? "s" : ""}
                    {row.noShows ? `, ${row.noShows} no-show${row.noShows > 1 ? "s" : ""} (${formatPercent(row.noShows / closed)})` : ""}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
