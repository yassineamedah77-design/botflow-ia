import type { Metadata } from "next";

import { LinkedCalendars } from "@/components/calendars/linked-calendars";
import { OutgoingCalendars } from "@/components/calendars/outgoing-calendars";
import { formatRelativeTime } from "@/lib/format";
import { requireTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { getAgendaSettings } from "@/server/services/appointments";
import { getOutgoingCalendar, listLinkedCalendars } from "@/server/services/calendars";
import { readSofiaBooking } from "@/server/services/sofia";

export const metadata: Metadata = { title: "Agendas" };

export default async function CalendarsSettingsPage() {
  const ctx = await requireTenant();
  const { links, outgoing, team, booksDirectly } = await withTenant(ctx.organization.id, async (tx) => ({
    links: await listLinkedCalendars(tx, ctx.organization.id),
    outgoing: await getOutgoingCalendar(tx, ctx),
    team: (await getAgendaSettings(tx, ctx.organization.id)).practitioners,
    booksDirectly: await readSofiaBooking(tx, ctx.organization.id),
  }));
  const now = new Date();
  const canEdit = ctx.can("integrations:manage");
  const demo = ctx.organization.isDemo;

  return (
    <div className="grid max-w-3xl gap-6">
      <LinkedCalendars
        links={links.map(({ readAt, ...link }) => ({ ...link, readLabel: readAt ? formatRelativeTime(readAt, now) : null }))}
        team={team}
        booksDirectly={booksDirectly}
        canEdit={canEdit}
        demo={demo}
      />
      <OutgoingCalendars
        feedUrl={outgoing.feedUrl}
        feedReadLabel={outgoing.feedReadAt ? formatRelativeTime(outgoing.feedReadAt, now) : null}
        inviteUserId={outgoing.inviteUserId}
        members={outgoing.members}
        team={team}
        canEdit={canEdit}
        demo={demo}
      />
    </div>
  );
}
