import { z } from "zod";

import { CALENDAR_SOFTWARE } from "@/lib/calendars";

export const calendarLinkSchema = z.object({
  software: z.enum(CALENDAR_SOFTWARE, { error: "Choisissez votre agenda." }),
  address: z.string().trim().min(1, { error: "Collez le lien de votre agenda." }).max(2000, { error: "Ce lien est trop long." }),
  /** Empty: the agenda of the whole team. */
  practitionerId: z.union([z.uuid({ error: "Sélection invalide." }), z.literal("")]).transform((value) => value || null),
});
export type CalendarLinkInput = z.infer<typeof calendarLinkSchema>;
