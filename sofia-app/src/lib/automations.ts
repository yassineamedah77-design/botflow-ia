import { zonedParts, zonedTimeToUtc } from "@/lib/timezone";

/*
 * Automatic emails: what each automation sends, when, and to whom. Pure
 * rules, shared by the engine (src/server/automations) and the settings page.
 */

/** Automations the establishment switches on and off. Reactivation is launched campaign by campaign. */
export const AUTOMATION_TYPES = ["APPOINTMENT_CONFIRMATION", "APPOINTMENT_REMINDER", "NO_SHOW_RECOVERY", "LEAD_RECOVERY"] as const;
export type AutomationType = (typeof AUTOMATION_TYPES)[number];
export type OutreachType = AutomationType | "REACTIVATION";

/** Delays an establishment may choose from, in minutes: before the visit for reminders, after the event otherwise. */
export const AUTOMATION_DELAYS: Record<AutomationType, readonly number[]> = {
  APPOINTMENT_CONFIRMATION: [],
  APPOINTMENT_REMINDER: [2880, 1440, 180],
  NO_SHOW_RECOVERY: [60, 1440],
  LEAD_RECOVERY: [120, 1440, 4320],
};

export function isAutomationType(value: unknown): value is AutomationType {
  return typeof value === "string" && (AUTOMATION_TYPES as readonly string[]).includes(value);
}

export interface AutomationSettings {
  type: AutomationType;
  isEnabled: boolean;
  /** Nothing that happened before the switch was turned on is ever written about. */
  enabledAt: Date | null;
  delays: number[];
}

/** Reads the stored configuration; anything unknown falls back to the full default list. */
export function readAutomationSettings(type: AutomationType, row: { isEnabled: boolean; config: Record<string, unknown>; updatedAt: Date } | undefined): AutomationSettings {
  const allowed = AUTOMATION_DELAYS[type];
  const steps = Array.isArray(row?.config.steps) ? (row.config.steps as Array<Record<string, unknown>>) : null;
  const chosen = steps?.map((step) => Number(step.minutesBefore ?? step.delayMinutes)) ?? allowed;
  const delays = allowed.filter((delay) => chosen.includes(delay));
  const stored = typeof row?.config.enabledAt === "string" ? new Date(row.config.enabledAt) : null;
  const enabledAt = stored && !Number.isNaN(stored.getTime()) ? stored : (row?.updatedAt ?? null);
  return { type, isEnabled: row?.isEnabled ?? false, enabledAt: row?.isEnabled ? enabledAt : null, delays };
}

export function automationConfig(type: AutomationType, delays: readonly number[], enabledAt: Date | null): Record<string, unknown> {
  const key = type === "APPOINTMENT_REMINDER" ? "minutesBefore" : "delayMinutes";
  return {
    ...(AUTOMATION_DELAYS[type].length ? { steps: AUTOMATION_DELAYS[type].filter((delay) => delays.includes(delay)).map((delay) => ({ [key]: delay })) } : {}),
    ...(enabledAt ? { enabledAt: enabledAt.toISOString() } : {}),
  };
}

export function formatDelay(minutes: number) {
  if (minutes % 1440 === 0) return minutes === 1440 ? "24 h" : `${minutes / 1440} jours`;
  return `${Math.round(minutes / 60)} h`;
}

const MINUTE = 60 * 1000;
/** A reminder is pointless once the client is on her way. */
const REMINDER_MINIMUM_NOTICE = 30 * MINUTE;
/** A late follow-up (server asleep, automation paused) is dropped rather than sent out of the blue. */
export const FOLLOW_UP_MAX_LATENESS = 2 * 1440 * MINUTE;

/**
 * The reminder due now, or null. When several are overdue only the closest to
 * the visit is sent; one whose moment passed before the booking was made, or
 * before reminders were turned on, is not.
 */
export function dueReminder(input: { startsAt: Date; bookedAt: Date; enabledAt: Date; delays: readonly number[]; now: Date }): number | null {
  if (input.startsAt.getTime() - input.now.getTime() < REMINDER_MINIMUM_NOTICE) return null;
  const due = input.delays.filter((delay) => {
    const moment = input.startsAt.getTime() - delay * MINUTE;
    return moment <= input.now.getTime() && moment > input.bookedAt.getTime() && moment >= input.enabledAt.getTime();
  });
  return due.length ? Math.min(...due) : null;
}

/** The follow-up due now after an event (missed visit, unanswered message): the latest step reached, or null. */
export function dueFollowUp(input: { since: Date; delays: readonly number[]; now: Date }): { delay: number; step: number } | null {
  const reached = input.delays
    .map((delay, index) => ({ delay, step: index + 1 }))
    .filter(({ delay }) => input.since.getTime() + delay * MINUTE <= input.now.getTime());
  const last = reached.at(-1);
  if (!last || input.now.getTime() - (input.since.getTime() + last.delay * MINUTE) > FOLLOW_UP_MAX_LATENESS) return null;
  return last;
}

/** Local hours in which a message may leave: nobody is written to at night. Answers to a booking go out at once. */
const SENDING_HOURS: Record<OutreachType, { from: number; to: number } | null> = {
  APPOINTMENT_CONFIRMATION: null,
  APPOINTMENT_REMINDER: { from: 7, to: 21 },
  NO_SHOW_RECOVERY: { from: 9, to: 20 },
  LEAD_RECOVERY: { from: 9, to: 20 },
  REACTIVATION: { from: 9, to: 20 },
};

/** `at`, or the next opening of the sending hours when it falls outside them. */
export function nextSendingTime(type: OutreachType, at: Date, timeZone: string): Date {
  const hours = SENDING_HOURS[type];
  if (!hours) return at;
  const { year, month, day, hour } = zonedParts(at, timeZone);
  if (hour >= hours.from && hour < hours.to) return at;
  return zonedTimeToUtc({ year, month, day: hour >= hours.to ? day + 1 : day, hour: hours.from }, timeZone);
}

type Consent = "UNKNOWN" | "GRANTED" | "DENIED" | "WITHDRAWN";

/**
 * Whether this person may receive this message. Messages about their own
 * visit are part of the service. A prospect is only followed up with their
 * agreement; an existing client may also be written to about similar care
 * unless they objected (France: CPCE L34-5; Portugal: lei 41/2004, 13.º-A),
 * and every such message carries an unsubscribe link.
 */
export function mayContact(type: OutreachType, lead: { marketingConsent: Consent; optedOutAt: Date | null; isExistingClient: boolean }): boolean {
  if (type === "APPOINTMENT_CONFIRMATION" || type === "APPOINTMENT_REMINDER") return true;
  if (lead.optedOutAt || lead.marketingConsent === "DENIED" || lead.marketingConsent === "WITHDRAWN") return false;
  // The visit was theirs: offering another slot answers their own booking.
  if (type === "NO_SHOW_RECOVERY") return true;
  return lead.marketingConsent === "GRANTED" || lead.isExistingClient;
}

export const CAMPAIGN_SEGMENTS = ["never_returned", "lost"] as const;
export type CampaignSegment = (typeof CAMPAIGN_SEGMENTS)[number];
/** Where the client's first name goes in a campaign message. */
export const FIRST_NAME_TOKEN = "{prenom}";
/** One campaign never reaches more people than this. */
export const CAMPAIGN_MAX_RECIPIENTS = 500;

export function fillCampaignText(template: string, firstName: string | null): string {
  if (firstName) return template.replaceAll(FIRST_NAME_TOKEN, firstName);
  // "Bonjour {prenom}," without a name reads "Bonjour,".
  return template.replace(/ ?\{prenom\}/g, "");
}
