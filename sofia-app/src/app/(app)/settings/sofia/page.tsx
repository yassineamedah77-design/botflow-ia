import type { Metadata } from "next";

import { BookingMode } from "@/components/sofia/booking-mode";
import { SofiaActivation } from "@/components/sofia/sofia-activation";
import { requireTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { getSofiaReadiness, readSofiaBooking } from "@/server/services/sofia";
import { getWidgetChannel } from "@/server/services/widget-settings";

import { setSofiaBookingAction, setSofiaStatusAction } from "./actions";

export const metadata: Metadata = { title: "SOFIA" };

export default async function SofiaSettingsPage() {
  const ctx = await requireTenant();
  const { readiness, widget, booksDirectly } = await withTenant(ctx.organization.id, async (tx) => ({
    readiness: await getSofiaReadiness(tx, ctx.organization.id),
    widget: await getWidgetChannel(tx, ctx.organization),
    booksDirectly: await readSofiaBooking(tx, ctx.organization.id),
  }));

  return (
    <div className="grid max-w-3xl gap-6">
      <SofiaActivation
        status={ctx.organization.sofiaStatus}
        checks={readiness.checks}
        canToggle={ctx.can("sofia:toggle")}
        widget={{ connected: widget.status === "CONNECTED", seenOn: widget.seenOn }}
        action={setSofiaStatusAction}
      />
      <BookingMode direct={booksDirectly} canChange={ctx.can("sofia:toggle")} action={setSofiaBookingAction} />
    </div>
  );
}
