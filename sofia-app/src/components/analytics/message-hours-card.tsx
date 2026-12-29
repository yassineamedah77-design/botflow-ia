import { MoonStarIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPercent } from "@/lib/format";
import { WEEKDAYS } from "@/lib/pricing";
import type { MessageHours } from "@/server/services/analytics";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** Messages received by weekday and hour: one hue, the darker the busier. */
export function MessageHoursCard({ data }: { data: MessageHours }) {
  const max = Math.max(0, ...data.grid.flat());
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quand vos clientes écrivent</CardTitle>
        <CardDescription>Messages reçus par jour et par heure, tous canaux confondus.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.total === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">Aucun message reçu sur cette période.</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-center">
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[34rem] table-fixed border-separate border-spacing-[3px] text-[0.6875rem] text-muted-foreground">
                <caption className="sr-only">Nombre de messages reçus par jour de la semaine et par heure</caption>
                <thead>
                  <tr>
                    <th className="w-16" scope="col">
                      <span className="sr-only">Jour</span>
                    </th>
                    {HOURS.map((hour) => (
                      <th key={hour} scope="col" className="font-normal tabular-nums">
                        <span aria-hidden>{hour % 3 === 0 ? hour : ""}</span>
                        <span className="sr-only">{hour} h</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {WEEKDAYS.map((day, index) => (
                    <tr key={day}>
                      <th scope="row" className="pr-2 text-left font-normal">
                        {day}
                      </th>
                      {HOURS.map((hour) => {
                        const value = data.grid[index + 1]![hour]!;
                        return (
                          <td key={hour} className="p-0" title={`${day} ${hour} h : ${value} message${value > 1 ? "s" : ""}`}>
                            <span
                              className="motion-pop block h-6 rounded-[4px] bg-muted"
                              style={{
                                animationDelay: `${(index + hour) * 14}ms`,
                                ...(value ? { backgroundColor: `color-mix(in oklab, var(--viz-sofia) ${Math.round(18 + (value / max) * 82)}%, var(--card))` } : {}),
                              }}
                            />
                            <span className="sr-only">{value}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.outsideHours === null ? null : (
              <div className="flex h-full flex-col justify-end rounded-xl bg-wine p-5 text-wine-foreground">
                <MoonStarIcon className="mb-auto size-5 text-wine-accent" aria-hidden />
                <p className="mt-8 text-[2.75rem] leading-none font-semibold tracking-[-0.035em]">{formatPercent(data.outsideHours / data.total)}</p>
                <p className="mt-3 text-sm leading-relaxed text-white/75">des messages arrivent quand vous êtes fermés, soit {data.outsideHours} sur {data.total}.</p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
