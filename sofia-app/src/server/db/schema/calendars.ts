import { boolean, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAt, primaryId, timestamptz, updatedAt } from "./columns";
import { organizationId, organizations, users } from "./identity";
import { practitioners } from "./knowledge";

/*
 * The other agendas of an establishment (Google, Outlook, Fresha…), in both
 * directions: `calendar_links` and `calendar_busy` say when they are taken,
 * `calendar_feeds` and `calendar_invites` send them the platform's
 * appointments.
 */

/** An agenda SOFIA reads through its iCal address, before offering or booking a slot. */
export const calendarLinks = pgTable(
  "calendar_links",
  {
    id: primaryId(),
    organizationId: organizationId(),
    /** Whose agenda it is. NULL: shared by the whole team. */
    practitionerId: uuid().references(() => practitioners.id, { onDelete: "cascade" }),
    /** One of CALENDAR_SOFTWARE (lib/calendars.ts): only for the wording. */
    software: text().notNull(),
    label: text().notNull(),
    /** Whoever has the address reads the agenda: encrypted, never sent to the browser. */
    addressEncrypted: text().notNull(),
    addressHash: text().notNull(),
    /** "calendar.google.com", the only part ever shown. */
    host: text().notNull(),
    /** Last complete reading. */
    readAt: timestamptz(),
    /** What the last reading said, to write only what changed. */
    busyHash: text(),
    lastError: text(),
    lastErrorAt: timestamptz(),
    /** Last time the team was told this agenda cannot be read. */
    alertedAt: timestamptz(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("calendar_links_organization_address_unique").on(t.organizationId, t.addressHash)],
);

/** When a linked agenda is taken. Hours only: no title, no name, no note is ever kept. */
export const calendarBusy = pgTable(
  "calendar_busy",
  {
    id: primaryId(),
    organizationId: organizationId(),
    linkId: uuid()
      .notNull()
      .references(() => calendarLinks.id, { onDelete: "cascade" }),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    /** A whole day or more. In an agenda shared by the team, the establishment is closed. */
    wholeDay: boolean().notNull().default(false),
  },
  (t) => [index("calendar_busy_organization_ends_idx").on(t.organizationId, t.endsAt), index("calendar_busy_link_idx").on(t.linkId)],
);

/** How the platform's appointments reach the establishment's own agenda. */
export const calendarFeeds = pgTable(
  "calendar_feeds",
  {
    organizationId: uuid()
      .primaryKey()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Secret address other agendas subscribe to. NULL: switched off. */
    tokenEncrypted: text(),
    tokenHash: text(),
    lastFetchedAt: timestamptz(),
    /** Member of the team who receives each appointment as a calendar invitation. */
    inviteUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Appointments made before are not sent. */
    inviteSince: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("calendar_feeds_token_unique").on(t.tokenHash)],
);

/** What the invited person's agenda already shows, one line per event. */
export const calendarInvites = pgTable(
  "calendar_invites",
  {
    id: primaryId(),
    organizationId: organizationId(),
    /** The event's stable id: an appointment keeps it when it moves. */
    eventId: text().notNull(),
    /** Whose agenda shows it. */
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** What the last delivered email said ("" before the first one). */
    sentState: text().notNull().default(""),
    /** What is being sent, and how many times it failed. */
    pendingState: text(),
    attempts: integer().notNull().default(0),
    sequence: integer().notNull().default(0),
    claimedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("calendar_invites_event_user_unique").on(t.organizationId, t.eventId, t.userId)],
);
