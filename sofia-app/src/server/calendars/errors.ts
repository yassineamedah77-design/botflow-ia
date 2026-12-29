/** Why another agenda could not be read. Stored on the link; the wording for the team is in lib/calendars.ts. */
export const CALENDAR_ERROR_CODES = [
  /** Not an address SOFIA may open: not https, an internal machine, a password inside. */
  "address",
  /** The other side answers that this link does not exist (any more). */
  "not_found",
  /** The link exists but is not open to whoever has it. */
  "denied",
  "unreachable",
  "not_calendar",
  "too_large",
  /** A calendar SOFIA cannot fully understand: better no answer than a wrong one. */
  "unsupported",
] as const;
export type CalendarErrorCode = (typeof CALENDAR_ERROR_CODES)[number];

export class CalendarError extends Error {
  constructor(
    readonly code: CalendarErrorCode,
    detail?: string,
  ) {
    super(detail ? `Calendar ${code}: ${detail}` : `Calendar ${code}`);
    this.name = "CalendarError";
  }
}
