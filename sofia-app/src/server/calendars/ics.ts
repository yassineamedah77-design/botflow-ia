import ICAL from "ical.js";

import { isTimeZone, zonedTimeToUtc } from "@/lib/timezone";

import { CalendarError } from "./errors";

/*
 * Reading another agenda from its iCal link: when it is taken, and nothing
 * else. Titles, names and notes are dropped before the file is even parsed.
 *
 * One rule above the others: a file SOFIA cannot fully understand is an
 * error, never an empty agenda. Reading "nothing" would mean "all free".
 */

/** Appointments sent from SOFIA to the other agenda carry this address: read back, they are recognised. */
export const SOFIA_UID_DOMAIN = "agenda.sofia";

export interface ExternalBusy {
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  /** The appointment of the platform this event is a copy of. */
  sofiaUid: string | null;
}

/** Repetitions looked at in one file. A daily event since 2010 needs 6,000. */
const MAX_STEPS = 400_000;
const MAX_BUSY = 20_000;
const DAY = 24 * 3600 * 1000;
/** An appointment noted without its end: Google draws half an hour, and someone is expected at that time. */
const UNKNOWN_LENGTH = 30 * 60 * 1000;

const KEPT = /^(?:DTSTART|DTEND|DURATION|RRULE|RDATE|EXDATE|RECURRENCE-ID|UID|STATUS|TRANSP|X-MICROSOFT-CDO-BUSYSTATUS)[;:]/i;
const REPEATS = /^(?:RRULE|RDATE|RECURRENCE-ID|DURATION)[;:]/im;
const SOFIA_UID = new RegExp(`^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})@${SOFIA_UID_DOMAIN.replace(".", "\\.")}$`, "i");

const firstDay = (block: string, property: "DTSTART" | "DTEND") => {
  const match = new RegExp(`^${property}[^:\\n]*:(\\d{4})(\\d{2})(\\d{2})`, "im").exec(block);
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
};

/** The events that can matter, reduced to their dates. Years of past appointments are left out without being parsed. */
function reduce(text: string, window: { from: Date; to: Date }): string {
  const source = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^BEGIN:VCALENDAR/i.test(source)) throw new CalendarError("not_calendar");
  // Cut short on the way: what is missing could be an appointment.
  if (!/END:VCALENDAR\s*$/i.test(source)) throw new CalendarError("not_calendar", "Truncated file");
  const unfolded = source.replace(/\r?\n[ \t]/g, "");
  if (/^BEGIN:VFREEBUSY/im.test(unfolded)) throw new CalendarError("unsupported", "VFREEBUSY");
  const zones = unfolded.match(/^BEGIN:VTIMEZONE[\s\S]*?^END:VTIMEZONE/gim) ?? [];
  const events: string[] = [];
  for (const [block] of unfolded.matchAll(/^BEGIN:VEVENT[\s\S]*?^END:VEVENT/gim)) {
    if (!REPEATS.test(block)) {
      const start = firstDay(block, "DTSTART");
      const end = firstDay(block, "DTEND") ?? start;
      if (end !== null && end < window.from.getTime() - 2 * DAY) continue;
      if (start !== null && start > window.to.getTime() + 2 * DAY) continue;
    }
    // An alarm has a DURATION of its own.
    const own = block.replace(/^BEGIN:(?!VEVENT)([A-Z-]+)[\s\S]*?^END:\1/gim, "");
    events.push(["BEGIN:VEVENT", ...own.split(/\r?\n/).filter((line) => KEPT.test(line)), "END:VEVENT"].join("\r\n"));
  }
  return ["BEGIN:VCALENDAR", "VERSION:2.0", ...zones, ...events, "END:VCALENDAR"].join("\r\n");
}

/** "Europe/Paris", also behind a prefix ("/mozilla.org/20070129_1/Europe/Paris"). */
function ianaZone(tzid: string): string | null {
  if (isTimeZone(tzid)) return tzid;
  const tail = /([A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)$/.exec(tzid)?.[1];
  return tail && isTimeZone(tail) ? tail : null;
}

const text = (component: ICAL.Component, name: string) => String(component.getFirstPropertyValue(name) ?? "").toUpperCase();

/** Shown as free by its owner, or cancelled: it takes no one's time. */
const isFree = (event: ICAL.Component) =>
  text(event, "transp") === "TRANSPARENT" || text(event, "status") === "CANCELLED" || text(event, "x-microsoft-cdo-busystatus") === "FREE";

const dayKey = (time: ICAL.Time) => `${time.year}-${time.month}-${time.day}`;
/** The wall clock read as if it were UTC: enough to skip the past without a time zone conversion. */
const roughly = (time: ICAL.Time) => Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute);

export function readBusy(file: string, window: { from: Date; to: Date }, timeZone: string): ExternalBusy[] {
  let calendar: ICAL.Component;
  try {
    calendar = new ICAL.Component(ICAL.parse(reduce(file, window)) as unknown as string);
    return collect(calendar, window, timeZone);
  } catch (error) {
    if (error instanceof CalendarError) throw error;
    throw new CalendarError("unsupported", error instanceof Error ? error.message : undefined);
  }
}

function collect(calendar: ICAL.Component, window: { from: Date; to: Date }, timeZone: string): ExternalBusy[] {
  /** Exact instant of a time written in the file; a time without zone is the establishment's. */
  const instant = (time: ICAL.Time, property: ICAL.Property): number => {
    const wall = { year: time.year, month: time.month, day: time.day, hour: time.hour, minute: time.minute };
    if (time.isDate) return zonedTimeToUtc({ ...wall, hour: 0, minute: 0 }, timeZone).getTime();
    if (time.zone === ICAL.Timezone.utcTimezone) return roughly(time);
    const tzid = property.getFirstParameter("tzid");
    const zone = tzid ? ianaZone(tzid) : null;
    if (zone) return zonedTimeToUtc(wall, zone).getTime();
    // A zone described in the file itself ("Romance Standard Time").
    if (tzid && time.zone && time.zone !== ICAL.Timezone.localTimezone) return time.toUnixTime() * 1000;
    return zonedTimeToUtc(wall, timeZone).getTime();
  };
  const times = (event: ICAL.Component, name: string) =>
    event.getAllProperties(name).flatMap((property) =>
      (property.getValues() as unknown[]).map((value) => ({ time: value instanceof ICAL.Period ? value.start : (value as ICAL.Time), property })),
    );

  const events = calendar.getAllSubcomponents("vevent");
  // One date of a series changed on its own replaces the date the series gives.
  const replaced = new Map<string, Set<number | string>>();
  for (const event of events) {
    const property = event.getFirstProperty("recurrence-id");
    if (!property) continue;
    if (property.getFirstParameter("range")) throw new CalendarError("unsupported", "RECURRENCE-ID;RANGE");
    const time = property.getFirstValue() as unknown as ICAL.Time;
    const uid = text(event, "uid");
    if (!replaced.has(uid)) replaced.set(uid, new Set());
    replaced.get(uid)!.add(time.isDate ? dayKey(time) : instant(time, property));
  }

  const busy: ExternalBusy[] = [];
  let steps = 0;
  for (const event of events) {
    if (isFree(event)) continue;
    const startProperty = event.getFirstProperty("dtstart");
    if (!startProperty) throw new CalendarError("unsupported", "VEVENT without DTSTART");
    const start = startProperty.getFirstValue() as unknown as ICAL.Time;
    const endProperty = event.getFirstProperty("dtend");
    const startsAt = instant(start, startProperty);
    const written = endProperty
      ? instant(endProperty.getFirstValue() as unknown as ICAL.Time, endProperty) - startsAt
      : event.getFirstProperty("duration")
        ? (event.getFirstPropertyValue("duration") as unknown as ICAL.Duration).toSeconds() * 1000
        : 0;
    const length = written > 0 ? written : start.isDate ? DAY : UNKNOWN_LENGTH;
    const sofiaUid = SOFIA_UID.exec(String(event.getFirstPropertyValue("uid") ?? ""))?.[1]?.toLowerCase() ?? null;

    const add = (time: ICAL.Time, property: ICAL.Property) => {
      const from = instant(time, property);
      // Whole days end at midnight, even when the clocks change in between.
      const to = time.isDate ? zonedTimeToUtc({ year: time.year, month: time.month, day: time.day + Math.round(length / DAY) }, timeZone).getTime() : from + length;
      if (to <= window.from.getTime() || from >= window.to.getTime()) return;
      busy.push({ startsAt: new Date(from), endsAt: new Date(to), allDay: time.isDate, sofiaUid });
      if (busy.length > MAX_BUSY) throw new CalendarError("too_large");
    };

    const rules = event.getAllProperties("rrule");
    if (event.getFirstProperty("recurrence-id") || (rules.length === 0 && !event.getFirstProperty("rdate"))) {
      add(start, startProperty);
      continue;
    }

    const excluded = new Set<number | string>(replaced.get(text(event, "uid")));
    for (const { time, property } of times(event, "exdate")) excluded.add(time.isDate ? dayKey(time) : instant(time, property));
    const seen = new Set<number>();
    const occurrence = (time: ICAL.Time, property: ICAL.Property) => {
      const at = instant(time, property);
      if (seen.has(at) || excluded.has(at) || excluded.has(dayKey(time))) return;
      seen.add(at);
      add(time, property);
    };

    if (rules.length === 0) occurrence(start, startProperty);
    for (const rule of rules) {
      const recur = (rule.getFirstValue() as unknown as ICAL.Recur).clone();
      // The end is compared here, instant to instant: the library would mix a local time with a UTC one.
      const until = recur.until;
      recur.until = null as unknown as ICAL.Time;
      const last = !until ? Infinity : until.isDate ? instant(until, rule) + DAY - 1 : instant(until, rule);
      const iterator = recur.iterator(start);
      for (let time = iterator.next(); time; time = iterator.next()) {
        steps += 1;
        if (steps > MAX_STEPS) throw new CalendarError("too_large", "Too many repetitions");
        const rough = roughly(time);
        if (rough > window.to.getTime() + 2 * DAY || rough > last + 2 * DAY) break;
        if (rough + length < window.from.getTime() - 2 * DAY) continue;
        if (instant(time, startProperty) > last) break;
        occurrence(time.clone(), startProperty);
      }
    }
    for (const { time, property } of times(event, "rdate")) occurrence(time, property);
  }
  return busy.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.endsAt.getTime() - b.endsAt.getTime());
}
