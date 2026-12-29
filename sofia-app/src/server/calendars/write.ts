import { SOFIA_UID_DOMAIN } from "./ics";

/*
 * The platform's appointments as an iCal file (RFC 5545), for the agendas
 * that subscribe to it or receive an invitation by email.
 */

export interface CalendarEvent {
  /** Stable across moves: the other agenda updates the event instead of adding one. */
  eventId: string;
  sequence: number;
  startsAt: Date;
  endsAt: Date;
  title: string;
  description: string;
  url: string;
  status: "CONFIRMED" | "TENTATIVE" | "CANCELLED";
}

export interface CalendarFile {
  name: string;
  /** An invitation adds the event to the person's own agenda; a feed is only subscribed to. */
  invitation?: { organizer: string; organizerName: string; attendee: string };
  events: CalendarEvent[];
  now: Date;
}

/** Text values: separators escaped, line breaks written "\n", control characters dropped. */
const escape = (value: string) =>
  value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/([\\;,])/g, "\\$1")
    .replace(/\n/g, "\\n");
/** Parameter values cannot be escaped: what would end one is removed. */
const parameter = (value: string) => `"${value.replace(/[\u0000-\u001f\u007f"]/g, " ").trim()}"`;
const stamp = (date: Date) => `${date.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

/** Lines of 75 bytes at most, never cut inside a character. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (size + bytes > 74) {
      parts.push(current);
      current = " ";
      size = 1;
    }
    current += character;
    size += bytes;
  }
  return [...parts, current].join("\r\n");
}

export type CalendarMethod = "PUBLISH" | "REQUEST" | "CANCEL";

export function calendarMethod(file: CalendarFile): CalendarMethod {
  if (!file.invitation) return "PUBLISH";
  return file.events.every((event) => event.status === "CANCELLED") ? "CANCEL" : "REQUEST";
}

export function writeCalendar(file: CalendarFile): string {
  const { invitation } = file;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BotFlow IA//SOFIA//FR", "CALSCALE:GREGORIAN", `METHOD:${calendarMethod(file)}`];
  if (!invitation) lines.push(`X-WR-CALNAME:${escape(file.name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M");
  for (const event of file.events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.eventId}@${SOFIA_UID_DOMAIN}`,
      `DTSTAMP:${stamp(file.now)}`,
      `SEQUENCE:${event.sequence}`,
      `DTSTART:${stamp(event.startsAt)}`,
      `DTEND:${stamp(event.endsAt)}`,
      `SUMMARY:${escape(event.title)}`,
      `DESCRIPTION:${escape(event.description)}`,
      `URL:${event.url}`,
      `STATUS:${event.status}`,
      "TRANSP:OPAQUE",
    );
    if (invitation) {
      lines.push(
        `ORGANIZER;CN=${parameter(invitation.organizerName)}:mailto:${invitation.organizer}`,
        `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${invitation.attendee}`,
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
