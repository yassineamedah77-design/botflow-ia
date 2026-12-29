import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { resolveAnalyticsPeriod, toCsv } from "@/lib/analytics";
import { addIsoDays, computeDaySlots, findFreePractitioner, isoWeekStart, layoutDay, parseIsoDay, type BusyInterval } from "@/lib/appointments";
import { buildSofiaSuggestions } from "@/lib/sofia-suggestions";
import { AnthropicProvider } from "@/server/ai/anthropic";
import { LlmNotConfiguredError } from "@/server/ai/provider";

const PARIS = "Europe/Paris";
const at = (value: string) => new Date(value);
const past = at("2026-01-01T00:00:00Z");

describe("test console suggestions", () => {
  const french = /\b(bonjour|combien|votre|vos|rendez-vous|soins?|merci|est-ce)\b/i;
  const portuguese = /\b(bom dia|boa tarde|quanto|vossos|marcação|tratamentos?|obrigad[ao]|queria)\b/i;

  it("never puts a Portuguese clinic's service name in a French sentence", () => {
    const suggestions = buildSofiaSuggestions({ serviceName: "Limpeza de pele", defaultLanguage: "pt", allowedLanguages: ["pt"] });
    expect(suggestions[0]).toBe("Bom dia, qual é o preço deste tratamento: Limpeza de pele?");
    for (const suggestion of suggestions) expect(suggestion).not.toMatch(french);
  });

  it("quotes the service only in the establishment's language, other languages in whole sentences", () => {
    const suggestions = buildSofiaSuggestions({ serviceName: "Peeling doux", defaultLanguage: "fr", allowedLanguages: ["fr", "pt", "en"] });
    for (const suggestion of suggestions.filter((text) => text.includes("Peeling doux"))) expect(suggestion).not.toMatch(portuguese);
    expect(suggestions.filter((text) => portuguese.test(text))).toEqual(["Boa tarde, queria fazer uma marcação para sábado de manhã."]);
  });
});

describe("agenda slots", () => {
  const base = { day: "2026-10-06", timeZone: PARIS, hours: [{ opensAt: "10:00:00", closesAt: "12:00:00" }], durationMinutes: 60, now: past };
  const alone = { team: [], eligible: [] };

  it("keeps the whole appointment inside opening hours", () => {
    expect(computeDaySlots({ ...base, busy: [], availability: alone }).map((slot) => slot.time)).toEqual(["10:00", "10:30", "11:00"]);
    expect(computeDaySlots({ ...base, hours: [], busy: [], availability: alone })).toEqual([]);
  });

  it("offers nothing in the past", () => {
    // 10:15 in Paris.
    expect(computeDaySlots({ ...base, now: at("2026-10-06T08:15:00Z"), busy: [], availability: alone }).map((slot) => slot.time)).toEqual(["10:30", "11:00"]);
  });

  it("stores wall-clock times correctly on both sides of a clock change", () => {
    const [summer] = computeDaySlots({ ...base, day: "2026-10-24", busy: [], availability: alone });
    const [winter] = computeDaySlots({ ...base, day: "2026-10-26", busy: [], availability: alone });
    expect(summer!.startsAt.toISOString()).toBe("2026-10-24T08:00:00.000Z");
    expect(winter!.startsAt.toISOString()).toBe("2026-10-26T09:00:00.000Z");
  });

  it("counts who is free, including appointments booked without naming anyone", () => {
    const start = at("2026-10-06T08:00:00Z");
    const end = at("2026-10-06T09:00:00Z");
    const busy = (practitionerId: string | null): BusyInterval => ({ startsAt: start, endsAt: end, practitionerId });
    const team = { team: ["ana", "bea"], eligible: ["ana", "bea"] };
    expect(findFreePractitioner(start, end, [busy("ana")], team)).toBe("bea");
    expect(findFreePractitioner(start, end, [busy("ana")], team, "ana")).toBe(false);
    expect(findFreePractitioner(start, end, [busy("ana"), busy(null)], team)).toBe(false);
    // Only Ana performs this service.
    expect(findFreePractitioner(start, end, [busy("ana")], { ...team, eligible: ["ana"] })).toBe(false);
    // Back to back is not an overlap.
    expect(findFreePractitioner(end, at("2026-10-06T10:00:00Z"), [busy("ana")], team, "ana")).toBe("ana");
    expect(findFreePractitioner(start, end, [], alone)).toBeNull();
    expect(findFreePractitioner(start, end, [busy(null)], alone)).toBe(false);
  });

  it("reads calendar days strictly", () => {
    expect(parseIsoDay("2026-02-30")).toBeNull();
    expect(isoWeekStart("2026-10-11")).toBe("2026-10-05");
    expect(addIsoDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("places overlapping appointments side by side", () => {
    const item = (startsAt: string, endsAt: string) => ({ startsAt: at(startsAt), endsAt: at(endsAt) });
    const placed = layoutDay(
      [item("2026-10-06T08:00:00Z", "2026-10-06T09:00:00Z"), item("2026-10-06T08:30:00Z", "2026-10-06T09:30:00Z"), item("2026-10-06T12:00:00Z", "2026-10-06T13:00:00Z")],
      PARIS,
    );
    expect(placed.map(({ startMinute, column, columns }) => [startMinute, column, columns])).toEqual([
      [600, 0, 2],
      [630, 1, 2],
      [840, 0, 1],
    ]);
  });
});

describe("analytics periods and export", () => {
  const now = at("2026-10-06T10:00:00Z");

  it("uses whole local days, compared with the same length before", () => {
    const period = resolveAnalyticsPeriod({ days: "30" }, now, PARIS);
    expect(period).toMatchObject({ from: "2026-09-07", to: "2026-10-06", days: 30, preset: "30" });
    expect(period.current.from.toISOString()).toBe("2026-09-06T22:00:00.000Z");
    expect(period.previous.to).toEqual(period.current.from);
  });

  it("accepts free dates, in any order, never in the future nor without limit", () => {
    expect(resolveAnalyticsPeriod({ from: "2026-09-30", to: "2026-09-01" }, now, PARIS)).toMatchObject({ from: "2026-09-01", to: "2026-09-30", preset: null });
    expect(resolveAnalyticsPeriod({ from: "2026-10-01", to: "2030-01-01" }, now, PARIS).to).toBe("2026-10-06");
    expect(resolveAnalyticsPeriod({ from: "2000-01-01", to: "2026-10-06" }, now, PARIS).days).toBe(731);
    expect(resolveAnalyticsPeriod({ from: "hier", to: "2026-10-06" }, now, PARIS).preset).toBe("30");
  });

  it("writes a file a spreadsheet opens and never executes", () => {
    expect(toCsv([["=HYPERLINK(1)", 95.5], ['Soin "Éclat"; visage', null]])).toBe('\uFEFF\'=HYPERLINK(1);95,5\r\n"Soin ""Éclat""; visage";\r\n');
  });
});

describe("an Anthropic account without credit", () => {
  it("is reported as a configuration problem, not a crash", async () => {
    const error = Anthropic.APIError.generate(
      400,
      { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } },
      undefined,
      new Headers(),
    );
    const client = { beta: { messages: { create: () => Promise.reject(error) } } } as unknown as Anthropic;
    const provider = new AnthropicProvider({ apiKey: "test", model: "test-model", effort: "low", client });
    const request = {
      platformPrompt: "",
      establishmentPrompt: "",
      turnContext: "",
      conversation: [{ author: "customer" as const, text: "Bonjour" }],
      tools: [],
      output: z.object({ reply: z.string() }),
    };
    await expect(provider.generate(request)).rejects.toBeInstanceOf(LlmNotConfiguredError);
  });
});
