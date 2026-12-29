import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { findFreePractitioner } from "@/lib/appointments";
import { CALENDAR_ERROR_MESSAGES, CALENDAR_GUIDES, CALENDAR_SOFTWARE, linkErrorMessage, mergeBusyBlocks } from "@/lib/calendars";
import { CALENDAR_ERROR_CODES, CalendarError } from "@/server/calendars/errors";
import { calendarAddress, isPublicAddress } from "@/server/calendars/fetch";
import { readBusy } from "@/server/calendars/ics";
import { calendarMethod, writeCalendar, type CalendarEvent } from "@/server/calendars/write";

const PARIS = "Europe/Paris";
const window = { from: new Date("2026-09-01T00:00:00Z"), to: new Date("2027-03-01T00:00:00Z") };
const file = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//FR", ...events, "END:VCALENDAR", ""].join("\r\n");
const event = (...lines: string[]) => ["BEGIN:VEVENT", `UID:${randomUUID()}`, "DTSTAMP:20260901T000000Z", ...lines, "END:VEVENT"].join("\r\n");
const read = (...events: string[]) => readBusy(file(...events), window, PARIS).map((entry) => `${entry.startsAt.toISOString().slice(0, 16)}/${entry.endsAt.toISOString().slice(0, 16)}${entry.allDay ? " day" : ""}`);
const codeOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return error instanceof CalendarError ? error.code : String(error);
  }
  return null;
};

describe("reading another agenda", () => {
  it("places UTC, zoned and floating times", () => {
    expect(read(event("DTSTART:20261006T080000Z", "DTEND:20261006T090000Z"))).toEqual(["2026-10-06T08:00/2026-10-06T09:00"]);
    expect(read(event("DTSTART;TZID=Europe/Lisbon:20261006T100000", "DTEND;TZID=Europe/Lisbon:20261006T110000"))).toEqual(["2026-10-06T09:00/2026-10-06T10:00"]);
    expect(read(event("DTSTART:20261006T100000", "DURATION:PT45M"))).toEqual(["2026-10-06T08:00/2026-10-06T08:45"]);
  });

  it("understands a zone the file describes itself, as Outlook does", () => {
    const zone = [
      "BEGIN:VTIMEZONE",
      "TZID:Romance Standard Time",
      "BEGIN:STANDARD",
      "DTSTART:16010101T030000",
      "TZOFFSETFROM:+0200",
      "TZOFFSETTO:+0100",
      "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10",
      "END:STANDARD",
      "BEGIN:DAYLIGHT",
      "DTSTART:16010101T020000",
      "TZOFFSETFROM:+0100",
      "TZOFFSETTO:+0200",
      "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3",
      "END:DAYLIGHT",
      "END:VTIMEZONE",
    ].join("\r\n");
    const at = (day: string) => event(`DTSTART;TZID=Romance Standard Time:${day}T100000`, `DTEND;TZID=Romance Standard Time:${day}T110000`);
    expect(read(zone, at("20261006"), at("20261208"))).toEqual(["2026-10-06T08:00/2026-10-06T09:00", "2026-12-08T09:00/2026-12-08T10:00"]);
  });

  it("follows a series across the clock change, without the dates removed or moved", () => {
    const uid = "UID:series";
    const series = ["BEGIN:VEVENT", uid, "DTSTART;TZID=Europe/Paris:20261013T100000", "DTEND;TZID=Europe/Paris:20261013T110000", "RRULE:FREQ=WEEKLY;UNTIL=20261110T090000Z", "EXDATE;TZID=Europe/Paris:20261020T100000", "END:VEVENT"].join("\r\n");
    const moved = ["BEGIN:VEVENT", uid, "RECURRENCE-ID;TZID=Europe/Paris:20261103T100000", "DTSTART;TZID=Europe/Paris:20261104T150000", "DTEND;TZID=Europe/Paris:20261104T160000", "END:VEVENT"].join("\r\n");
    expect(read(series, moved)).toEqual(["2026-10-13T08:00/2026-10-13T09:00", "2026-10-27T09:00/2026-10-27T10:00", "2026-11-04T14:00/2026-11-04T15:00", "2026-11-10T09:00/2026-11-10T10:00"]);
  });

  it("keeps whole days whole, even the day the clocks change", () => {
    expect(read(event("DTSTART;VALUE=DATE:20261025", "DTEND;VALUE=DATE:20261026"))).toEqual(["2026-10-24T22:00/2026-10-25T23:00 day"]);
  });

  it("ignores what takes no one's time", () => {
    const time = ["DTSTART:20261006T080000Z", "DTEND:20261006T090000Z"];
    expect(read(event(...time, "TRANSP:TRANSPARENT"), event(...time, "STATUS:CANCELLED"), event(...time, "X-MICROSOFT-CDO-BUSYSTATUS:FREE"))).toEqual([]);
  });

  it("holds half an hour for an appointment noted without its end", () => {
    const half = ["2026-10-06T08:00/2026-10-06T08:30"];
    expect(read(event("DTSTART:20261006T080000Z", "DTEND:20261006T080000Z"))).toEqual(half);
    expect(read(event("DTSTART:20261006T080000Z"))).toEqual(half);
    expect(read(event("DTSTART:20261006T080000Z", "DURATION:PT0S"))).toEqual(half);
    expect(read(event("DTSTART:20261006T080000Z", "DTEND:20261006T080000Z", "TRANSP:TRANSPARENT"))).toEqual([]);
    expect(read(event("DTSTART;VALUE=DATE:20261006", "DTEND;VALUE=DATE:20261006"))).toEqual(["2026-10-05T22:00/2026-10-06T22:00 day"]);
  });

  it("never takes a file it does not understand for an empty agenda", () => {
    expect(codeOf(() => read())).toBeNull();
    expect(codeOf(() => readBusy("<!doctype html><title>Connexion</title>", window, PARIS))).toBe("not_calendar");
    expect(codeOf(() => readBusy(file(event("DTSTART:20261006T080000Z", "DTEND:20261006T090000Z")).slice(0, -20), window, PARIS))).toBe("not_calendar");
    expect(codeOf(() => read(event("SUMMARY:Sans date")))).toBe("unsupported");
    expect(codeOf(() => read(event("DTSTART:pas-une-date", "DTEND:20261006T090000Z")))).toBe("unsupported");
    expect(codeOf(() => read("BEGIN:VFREEBUSY\r\nFREEBUSY:20261006T080000Z/PT1H\r\nEND:VFREEBUSY"))).toBe("unsupported");
  });

  it("has words for every failure, and a guide for every agenda", () => {
    expect(Object.keys(CALENDAR_ERROR_MESSAGES).sort()).toEqual([...CALENDAR_ERROR_CODES].sort());
    for (const software of CALENDAR_SOFTWARE) expect(CALENDAR_GUIDES[software].steps.length).toBeGreaterThan(0);
  });

  it("points to the right address when Google's public one was pasted", () => {
    const google = (kind: string) => `https://calendar.google.com/calendar/ical/institut%40example.com/${kind}/basic.ics`;
    expect(linkErrorMessage("not_found", google("public"))).toContain("Adresse secrète au format iCal");
    expect(linkErrorMessage("not_found", google("private-0a1b"))).toBe(CALENDAR_ERROR_MESSAGES.not_found);
    expect(linkErrorMessage("unreachable", google("public"))).toBe(CALENDAR_ERROR_MESSAGES.unreachable);
    expect(linkErrorMessage("not_found", "https://agenda.example.com/public/x.ics")).toBe(CALENDAR_ERROR_MESSAGES.not_found);
  });
});

describe("the address of an agenda", () => {
  it("accepts what agendas give", () => {
    expect(calendarAddress(" webcal://p01-calendars.icloud.com/published/2/abc ").toString()).toBe("https://p01-calendars.icloud.com/published/2/abc");
    expect(calendarAddress("http://calendar.google.com/calendar/ical/x/basic.ics").protocol).toBe("https:");
  });

  it.each([
    "",
    "agenda",
    "ftp://calendar.google.com/x.ics",
    "file:///etc/passwd",
    "https://localhost/x.ics",
    "https://127.0.0.1/x.ics",
    "https://2130706433/x.ics",
    "https://0x7f.1/x.ics",
    "https://[::1]/x.ics",
    "https://169.254.169.254/latest/meta-data",
    "https://metadata.google.internal/x",
    "https://user:pass@calendar.google.com/x.ics",
    "https://calendar.google.com:8080/x.ics",
  ])("refuses %s", (address) => {
    expect(codeOf(() => calendarAddress(address))).toBe("address");
  });

  it("only connects to public machines", () => {
    for (const address of ["8.8.8.8", "142.250.75.238", "2a00:1450:4007:80e::200e"]) expect(isPublicAddress(address)).toBe(true);
    for (const address of ["10.0.0.1", "172.20.0.1", "192.168.1.1", "127.0.0.1", "169.254.169.254", "100.100.100.200", "0.0.0.0", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "64:ff9b::7f00:1", "2002:7f00:1::", "pas-une-ip"]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });
});

describe("who is free, with the other agendas", () => {
  const startsAt = new Date("2026-10-06T08:00:00Z");
  const endsAt = new Date("2026-10-06T09:00:00Z");
  const taken = (practitionerId: string | null, extra: { everyone?: boolean } = {}) => ({ startsAt, endsAt, practitionerId, external: true, ...extra });
  const team = { team: ["ana", "bea", "cléo"], eligible: ["ana", "bea"] };

  it("skips the person whose agenda is taken", () => {
    expect(findFreePractitioner(startsAt, endsAt, [taken("ana")], team)).toBe("bea");
    expect(findFreePractitioner(startsAt, endsAt, [taken("ana"), taken("bea")], team)).toBe(false);
  });

  it("names nobody when the shared agenda does not say who is busy", () => {
    expect(findFreePractitioner(startsAt, endsAt, [taken(null)], team)).toBeNull();
    // Two unnamed events may be with the two people who perform this service.
    expect(findFreePractitioner(startsAt, endsAt, [taken(null), taken(null)], team)).toBe(false);
    // The team decides for itself.
    expect(findFreePractitioner(startsAt, endsAt, [taken(null)], team, "bea")).toBe("bea");
  });

  it("closes the establishment on a day off noted in the shared agenda", () => {
    expect(findFreePractitioner(startsAt, endsAt, [taken(null, { everyone: true })], team)).toBe(false);
    expect(findFreePractitioner(startsAt, endsAt, [taken(null, { everyone: true })], team, "bea")).toBe(false);
  });
});

describe("the blocks of a day", () => {
  it("draws overlapping times once and leaves the others apart", () => {
    expect(
      mergeBusyBlocks([
        { startMinute: 600, endMinute: 660, labels: ["Google"] },
        { startMinute: 540, endMinute: 610, labels: ["Fresha"] },
        { startMinute: 660, endMinute: 690, labels: ["Google"] },
      ]),
    ).toEqual([
      { startMinute: 540, endMinute: 660, labels: ["Fresha", "Google"] },
      { startMinute: 660, endMinute: 690, labels: ["Google"] },
    ]);
  });
});

describe("writing our appointments for another agenda", () => {
  const eventId = randomUUID();
  const appointment = (overrides: Partial<CalendarEvent> = {}): CalendarEvent => ({
    eventId,
    sequence: 3,
    startsAt: new Date("2026-10-06T08:00:00Z"),
    endsAt: new Date("2026-10-06T09:00:00Z"),
    title: "Soin visage · Léa",
    description: "",
    url: "https://sofia.test/appointments",
    status: "CONFIRMED",
    ...overrides,
  });
  const now = new Date("2026-10-01T00:00:00Z");
  const invitation = { organizer: "agenda@sofia.test", organizerName: 'Institut "Léa"', attendee: "gerante@sofia.test" };

  it("is read back as ours, at the same hour", () => {
    const written = writeCalendar({ name: "Institut", events: [appointment()], now });
    expect(readBusy(written, window, PARIS)).toEqual([{ startsAt: new Date("2026-10-06T08:00:00Z"), endsAt: new Date("2026-10-06T09:00:00Z"), allDay: false, sofiaUid: eventId }]);
  });

  it("keeps lines short without cutting a character, and cannot be broken by a name", () => {
    const title = `Épilation 👩‍🦰, ${"é".repeat(120)}; fin\r\nEND:VEVENT\r\nBEGIN:VEVENT`;
    const written = writeCalendar({ name: "Institut", events: [appointment({ title })], now });
    for (const line of written.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(written).not.toContain("\uFFFD");
    expect(written.match(/^BEGIN:VEVENT\r$/gm)).toHaveLength(1);
    expect(written.replace(/\r\n /g, "")).toContain(`SUMMARY:Épilation 👩‍🦰\\, ${"é".repeat(120)}\\; fin\\nEND:VEVENT\\nBEGIN:VEVENT`);
  });

  it("asks, then takes back", () => {
    const asked = { name: "Institut", invitation, events: [appointment()], now };
    expect(calendarMethod(asked)).toBe("REQUEST");
    const flat = writeCalendar(asked).replace(/\r\n /g, "");
    expect(flat).toContain('ORGANIZER;CN="Institut  Léa":mailto:agenda@sofia.test');
    expect(flat).toContain(":mailto:gerante@sofia.test");
    expect(calendarMethod({ ...asked, events: [appointment({ status: "CANCELLED" })] })).toBe("CANCEL");
    expect(calendarMethod({ name: "Institut", events: [], now })).toBe("PUBLISH");
  });
});
