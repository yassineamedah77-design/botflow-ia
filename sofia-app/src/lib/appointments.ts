import { formatIsoDay } from "@/lib/knowledge-dates";
import { zonedParts, zonedTimeToUtc } from "@/lib/timezone";

/**
 * SOFIA's own agenda: free slots and the layout of the week. Pure functions,
 * shared by the server (which decides) and the calendar (which shows).
 */

export const SLOT_STEP_MINUTES = 30;
/** Used when a service has no duration: an hour is kept rather than nothing. */
export const DEFAULT_DURATION_MINUTES = 60;
const MINUTE = 60_000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface BusyInterval {
  startsAt: Date;
  endsAt: Date;
  /** NULL: booked without naming anyone, so it takes one person of the team. */
  practitionerId: string | null;
  /** Read in another agenda. Without a practitioner, someone is busy and nobody knows who. */
  external?: boolean;
  /** The whole establishment is taken (closed that day in the team's shared agenda). */
  everyone?: boolean;
}

export interface TeamAvailability {
  /** Everyone who works at the establishment. Empty: one appointment at a time. */
  team: string[];
  /** Those who perform this service (a subset of the team). */
  eligible: string[];
}

/** "2026-10-06" → its calendar parts, or null when it is not a real date. */
export function parseIsoDay(value: string) {
  const match = ISO_DAY.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  const weekday = date.getUTCDay();
  return { year, month, day, weekday: weekday === 0 ? 7 : weekday };
}

export function addIsoDays(value: string, days: number): string {
  const parts = parseIsoDay(value)!;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days)).toISOString().slice(0, 10);
}

/** Monday of the week containing that day. */
export function isoWeekStart(value: string): string {
  return addIsoDays(value, 1 - parseIsoDay(value)!.weekday);
}

export function clockToMinutes(value: string): number {
  const [hours = "0", minutes = "0"] = value.split(":");
  return Number(hours) * 60 + Number(minutes);
}

export function minutesToClock(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

/**
 * Who can take an appointment on [startsAt, endsAt): a practitioner's id,
 * NULL when someone can but no name can be given (the establishment has not
 * listed its team, or its shared agenda does not say who is busy), or false
 * when nobody can.
 */
export function findFreePractitioner(
  startsAt: Date,
  endsAt: Date,
  busy: BusyInterval[],
  availability: TeamAvailability,
  practitionerId: string | null = null,
): string | null | false {
  const overlapping = busy.filter((interval) => interval.startsAt < endsAt && interval.endsAt > startsAt);
  if (availability.team.length === 0) return overlapping.length === 0 ? null : false;
  if (overlapping.some((interval) => interval.everyone)) return false;
  const taken = new Set(overlapping.map((interval) => interval.practitionerId));
  const free = availability.team.filter((id) => !taken.has(id));
  // Each unassigned appointment will need one of the people still free.
  const unassigned = overlapping.filter((interval) => interval.practitionerId === null);
  if (free.length <= unassigned.length) return false;
  // Named by the team, who knows who is really there.
  if (practitionerId) return free.includes(practitionerId) ? practitionerId : false;
  const able = availability.eligible.filter((id) => free.includes(id));
  // The unassigned ones may all be with the few people who perform this service.
  if (able.length <= unassigned.length) return false;
  return unassigned.some((interval) => interval.external) ? null : able[0]!;
}

export interface DaySlot {
  /** "14:30", in the establishment's time zone. */
  time: string;
  startsAt: Date;
}

/** Bookable starts of a day: inside opening hours, in the future, with someone free for the whole duration. */
export function computeDaySlots(input: {
  day: string;
  timeZone: string;
  hours: Array<{ opensAt: string; closesAt: string }>;
  durationMinutes: number;
  busy: BusyInterval[];
  availability: TeamAvailability;
  practitionerId?: string | null;
  now: Date;
}): DaySlot[] {
  const parts = parseIsoDay(input.day);
  if (!parts) return [];
  const slots = new Map<string, DaySlot>();
  for (const range of input.hours) {
    const closes = clockToMinutes(range.closesAt);
    for (let start = clockToMinutes(range.opensAt); start + input.durationMinutes <= closes; start += SLOT_STEP_MINUTES) {
      const startsAt = zonedTimeToUtc({ year: parts.year, month: parts.month, day: parts.day, hour: 0, minute: start }, input.timeZone);
      if (startsAt <= input.now) continue;
      const endsAt = new Date(startsAt.getTime() + input.durationMinutes * MINUTE);
      if (findFreePractitioner(startsAt, endsAt, input.busy, input.availability, input.practitionerId ?? null) === false) continue;
      slots.set(minutesToClock(start), { time: minutesToClock(start), startsAt });
    }
  }
  return [...slots.values()].sort((a, b) => a.time.localeCompare(b.time));
}

// ─── Several days at once (SOFIA) ───────────────────────────────────────────

export type DayPeriod = "morning" | "afternoon" | "any";

/** A day with at least one bookable start. */
export interface OpenDay {
  day: string;
  /** "14:30", in the establishment's time zone. */
  times: string[];
}

export interface OpenDaysInput {
  /** First and last day wanted, included. */
  from: string;
  to: string;
  /** Last day anyone may book. */
  horizon: string;
  period: DayPeriod;
  timeZone: string;
  hours: Array<{ dayOfWeek: number; opensAt: string; closesAt: string }>;
  closures: Array<{ startsOn: string; endsOn: string }>;
  durationMinutes: number;
  busy: BusyInterval[];
  availability: TeamAvailability;
  /** No start before this instant. */
  earliest: Date;
}

export interface OpenDays {
  days: OpenDay[];
  /** Other days are free in the range, beyond those returned. */
  more: boolean;
  /** Nothing free in the range: the first days free after it. */
  next: OpenDay[];
}

const OPEN_DAYS_LIMIT = 6;
const NEXT_DAYS_LIMIT = 2;
const NOON = 12 * 60;

/** The free starts of a range of days; when it has none, the first days that do. */
export function findOpenDays(input: OpenDaysInput): OpenDays {
  const result: OpenDays = { days: [], more: false, next: [] };
  for (let day = input.from; day <= input.horizon; day = addIsoDays(day, 1)) {
    const inRange = day <= input.to;
    if (!inRange && result.days.length > 0) break;
    if (input.closures.some((closure) => closure.startsOn <= day && day <= closure.endsOn)) continue;
    const weekday = parseIsoDay(day)!.weekday;
    const times = computeDaySlots({
      day,
      timeZone: input.timeZone,
      hours: input.hours.filter((range) => range.dayOfWeek === weekday),
      durationMinutes: input.durationMinutes,
      busy: input.busy,
      availability: input.availability,
      now: input.earliest,
    })
      .map((slot) => slot.time)
      .filter((time) => input.period === "any" || (input.period === "morning") === clockToMinutes(time) < NOON);
    if (times.length === 0) continue;
    if (inRange) {
      if (result.days.length === OPEN_DAYS_LIMIT) {
        result.more = true;
        break;
      }
      result.days.push({ day, times });
    } else {
      result.next.push({ day, times });
      if (result.next.length === NEXT_DAYS_LIMIT) break;
    }
  }
  return result;
}

// ─── Wording ────────────────────────────────────────────────────────────────

export type SlotLanguage = "fr" | "pt" | "en";

const SLOT_LOCALES: Record<SlotLanguage, string> = { fr: "fr-FR", pt: "pt-PT", en: "en-GB" };

/** "14 h 30", "14h30", "14:30". */
export function describeTime(time: string, language: SlotLanguage) {
  const minutes = clockToMinutes(time);
  const hour = Math.floor(minutes / 60);
  const rest = String(minutes % 60).padStart(2, "0");
  if (language === "en") return `${String(hour).padStart(2, "0")}:${rest}`;
  if (language === "pt") return `${hour}h${rest}`;
  return rest === "00" ? `${hour} h` : `${hour} h ${rest}`;
}

/** "jeudi 15 octobre", "quinta-feira, 15 de outubro", "Thursday 15 October". */
export const describeDay = (day: string, language: SlotLanguage) => formatIsoDay(day, SLOT_LOCALES[language], { weekday: "long", day: "numeric", month: "long" });

/** "jeudi 15 octobre à 14 h". */
export function describeSlot(day: string, time: string, language: SlotLanguage) {
  const when = describeTime(time, language);
  if (language === "pt") return `${describeDay(day, "pt")}, às ${when}`;
  return `${describeDay(day, language)} ${language === "en" ? "at" : "à"} ${when}`;
}

// ─── Week layout ────────────────────────────────────────────────────────────

export interface PlacedAppointment<T> {
  item: T;
  /** Minutes since local midnight. */
  startMinute: number;
  endMinute: number;
  /** Side-by-side position among the appointments that overlap. */
  column: number;
  columns: number;
}

/** Appointments of one day, side by side when they overlap. */
export function layoutDay<T extends { startsAt: Date; endsAt: Date }>(items: T[], timeZone: string): PlacedAppointment<T>[] {
  const placed = items
    .map((item) => {
      const start = zonedParts(item.startsAt, timeZone);
      const startMinute = start.hour * 60 + start.minute;
      return { item, startMinute, endMinute: startMinute + Math.round((item.endsAt.getTime() - item.startsAt.getTime()) / MINUTE), column: 0, columns: 1 };
    })
    .sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute);

  let group: typeof placed = [];
  let groupEnd = -1;
  const close = () => {
    const columns = Math.max(1, ...group.map((entry) => entry.column + 1));
    for (const entry of group) entry.columns = columns;
    group = [];
  };
  for (const entry of placed) {
    if (entry.startMinute >= groupEnd) {
      close();
      groupEnd = -1;
    }
    const taken = new Set(group.filter((other) => other.endMinute > entry.startMinute).map((other) => other.column));
    while (taken.has(entry.column)) entry.column++;
    group.push(entry);
    groupEnd = Math.max(groupEnd, entry.endMinute);
  }
  close();
  return placed;
}
