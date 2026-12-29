import { addIsoDays, parseIsoDay } from "@/lib/appointments";
import type { DateRange } from "@/lib/dashboard";
import { formatIsoDay, isoDayInZone } from "@/lib/knowledge-dates";
import { zonedTimeToUtc } from "@/lib/timezone";

/** Analytics periods: whole days in the establishment's time zone, compared with the same length just before. */

export const ANALYTICS_PRESETS = [
  { key: "30", label: "30 jours", days: 30 },
  { key: "90", label: "90 jours", days: 90 },
  { key: "365", label: "12 mois", days: 365 },
] as const;

export const MAX_ANALYTICS_DAYS = 731;

export interface AnalyticsPeriod {
  /** First and last day, both included. */
  from: string;
  to: string;
  days: number;
  /** Key of the preset, or null for free dates. */
  preset: string | null;
  current: DateRange;
  previous: DateRange;
  label: string;
  comparison: string;
}

type Param = string | string[] | undefined;
const single = (value: Param) => (Array.isArray(value) ? value[0] : value);
const dayNumber = (iso: string) => {
  const { year, month, day } = parseIsoDay(iso)!;
  return Date.UTC(year, month - 1, day) / 86_400_000;
};

export function resolveAnalyticsPeriod(params: { days?: Param; from?: Param; to?: Param }, now: Date, timeZone: string): AnalyticsPeriod {
  const today = isoDayInZone(now, timeZone);
  let preset: string | null = ANALYTICS_PRESETS.find((option) => option.key === single(params.days))?.key ?? "30";
  let to = today;
  let from = addIsoDays(today, 1 - ANALYTICS_PRESETS.find((option) => option.key === preset)!.days);

  const customFrom = single(params.from);
  const customTo = single(params.to);
  if (customFrom && customTo && parseIsoDay(customFrom) && parseIsoDay(customTo)) {
    const [first, last] = customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
    // Nothing has happened yet after today, and two years are enough for one page.
    const end = last > today ? today : last;
    if (first <= end) {
      preset = null;
      to = end;
      from = dayNumber(end) - dayNumber(first) >= MAX_ANALYTICS_DAYS ? addIsoDays(end, 1 - MAX_ANALYTICS_DAYS) : first;
    }
  }

  const days = dayNumber(to) - dayNumber(from) + 1;
  const instant = (iso: string) => zonedTimeToUtc(parseIsoDay(iso)!, timeZone);
  const short: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  return {
    from,
    to,
    days,
    preset,
    current: { from: instant(from), to: instant(addIsoDays(to, 1)) },
    previous: { from: instant(addIsoDays(from, -days)), to: instant(from) },
    label: from === to ? `Le ${formatIsoDay(from, "fr-FR", short)}` : `Du ${formatIsoDay(from, "fr-FR", short)} au ${formatIsoDay(to, "fr-FR", short)}`,
    comparison: days === 1 ? "face à la veille" : `face aux ${days} jours précédents`,
  };
}

/** A cell a spreadsheet will never run as a formula, quoted when needed. */
export function csvCell(value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value).replace(".", ",");
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Semicolons and a BOM: what Excel expects in French and Portuguese. */
export function toCsv(rows: Array<Array<string | number | null>>): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}\r\n`;
}
