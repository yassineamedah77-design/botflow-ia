import { NextResponse, type NextRequest } from "next/server";

import { resolveAnalyticsPeriod, toCsv } from "@/lib/analytics";
import { LEAD_SOURCE_LABELS } from "@/lib/crm";
import { getActionTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { isAppError } from "@/server/errors";
import { logger } from "@/server/observability/logger";
import { getPractitionerBreakdown, getServiceBreakdown, getSourceBreakdown, type BreakdownRow } from "@/server/services/analytics";
import { requirePermission } from "@/server/services/guards";

/** GET /api/analytics/export?from&to — the page's figures as CSV. No personal data. */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getActionTenant();
    requirePermission(ctx.can("analytics:read"));
    const organizationId = ctx.organization.id;
    const params = request.nextUrl.searchParams;
    const period = resolveAnalyticsPeriod({ from: params.get("from") ?? undefined, to: params.get("to") ?? undefined }, new Date(), ctx.organization.timezone);
    const data = await withTenant(organizationId, async (tx) => ({
      services: await getServiceBreakdown(tx, organizationId, period.current),
      practitioners: await getPractitionerBreakdown(tx, organizationId, period.current),
      sources: await getSourceBreakdown(tx, organizationId, period.current),
    }));

    const header = (label: string) => [label, "Rendez-vous", "Honorés", "No-shows", `CA honoré (${ctx.organization.currency})`];
    const line = (missing: string) => (row: BreakdownRow) => [row.name ?? missing, row.appointments, row.honoured, row.noShows, row.revenueCents / 100];
    const csv = toCsv([
      [ctx.organization.name, period.label],
      [],
      header("Prestation"),
      ...data.services.map(line("Prestation non précisée")),
      [],
      header("Praticienne"),
      ...data.practitioners.map(line("Non précisée")),
      [],
      ["Origine des nouveaux contacts", "Contacts", "Ont réservé"],
      ...data.sources.map((row) => [LEAD_SOURCE_LABELS[row.source], row.leads, row.booked]),
    ]);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sofia-analytics-${period.from}-${period.to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.code === "UNAUTHENTICATED" ? 401 : 403, headers: { "Cache-Control": "no-store" } });
    }
    logger.error("Analytics export failed", { err: error });
    return NextResponse.json({ error: "Export impossible. Réessayez dans un instant." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
