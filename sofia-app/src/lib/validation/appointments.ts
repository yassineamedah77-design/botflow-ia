import { z } from "zod";

import { parseIsoDay } from "@/lib/appointments";

const optionalId = z.union([z.uuid({ error: "Sélection invalide." }), z.literal("")]).transform((value) => value || null);
const day = z.string().refine((value) => parseIsoDay(value) !== null, { error: "Choisissez une date." });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Choisissez un créneau." });

export const slotQuerySchema = z.object({
  serviceId: z.uuid(),
  practitionerId: optionalId,
  day,
  /** The appointment being moved does not block its own slot. */
  excludeId: optionalId,
});

export const appointmentFormSchema = z.object({
  leadId: z.uuid({ error: "Choisissez une cliente." }),
  serviceId: z.uuid({ error: "Choisissez une prestation." }),
  practitionerId: optionalId,
  day,
  time,
  notes: z
    .string()
    .trim()
    .max(500, { error: "500 caractères maximum." })
    .transform((value) => value || null),
});
export type AppointmentFormInput = z.infer<typeof appointmentFormSchema>;

export const appointmentMoveSchema = z.object({ appointmentId: z.uuid(), day, time });

export const APPOINTMENT_OUTCOMES = ["CONFIRMED", "COMPLETED", "NO_SHOW", "CANCELLED"] as const;
export type AppointmentOutcome = (typeof APPOINTMENT_OUTCOMES)[number];
export const appointmentOutcomeSchema = z.object({ appointmentId: z.uuid(), outcome: z.enum(APPOINTMENT_OUTCOMES) });
