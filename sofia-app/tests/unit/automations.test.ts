import { describe, expect, it } from "vitest";

import { automationConfig, dueFollowUp, dueReminder, fillCampaignText, formatDelay, mayContact, nextSendingTime, readAutomationSettings } from "@/lib/automations";
import { composeMessage, messageLanguage, renderMessage, type CustomerMessage, type Establishment } from "@/server/automations/messages";

const at = (iso: string) => new Date(iso);

describe("automation settings", () => {
  it("round-trips the chosen delays and ignores unknown ones", () => {
    const enabledAt = at("2026-05-01T10:00:00Z");
    const config = automationConfig("APPOINTMENT_REMINDER", [180, 1440, 7], enabledAt);
    expect(readAutomationSettings("APPOINTMENT_REMINDER", { isEnabled: true, config, updatedAt: at("2026-05-02T10:00:00Z") })).toEqual({
      type: "APPOINTMENT_REMINDER",
      isEnabled: true,
      enabledAt,
      delays: [1440, 180],
    });
    expect(readAutomationSettings("NO_SHOW_RECOVERY", undefined)).toMatchObject({ isEnabled: false, enabledAt: null });
    expect([2880, 1440, 180].map(formatDelay)).toEqual(["2 jours", "24 h", "3 h"]);
  });
});

describe("reminders and follow-ups", () => {
  const startsAt = at("2026-05-10T14:00:00Z");
  const base = { startsAt, bookedAt: at("2026-05-01T10:00:00Z"), enabledAt: at("2026-05-01T09:00:00Z"), delays: [2880, 1440, 180] };

  it("sends the reminder closest to the visit, never one that predates the booking", () => {
    expect(dueReminder({ ...base, now: at("2026-05-08T13:00:00Z") })).toBeNull();
    expect(dueReminder({ ...base, now: at("2026-05-08T14:00:00Z") })).toBe(2880);
    expect(dueReminder({ ...base, now: at("2026-05-10T11:30:00Z") })).toBe(180);
    expect(dueReminder({ ...base, now: at("2026-05-10T13:45:00Z") })).toBeNull();
    // Booked the day before at 18:00: the 24 h reminder has no reason to be.
    expect(dueReminder({ ...base, bookedAt: at("2026-05-09T18:00:00Z"), now: at("2026-05-09T18:05:00Z") })).toBeNull();
    expect(dueReminder({ ...base, enabledAt: at("2026-05-09T18:00:00Z"), now: at("2026-05-09T18:05:00Z") })).toBeNull();
  });

  it("drops a follow-up that comes much too late", () => {
    const since = at("2026-05-01T10:00:00Z");
    expect(dueFollowUp({ since, delays: [60, 1440], now: at("2026-05-01T10:30:00Z") })).toBeNull();
    expect(dueFollowUp({ since, delays: [60, 1440], now: at("2026-05-01T11:00:00Z") })).toEqual({ delay: 60, step: 1 });
    expect(dueFollowUp({ since, delays: [60, 1440], now: at("2026-05-02T10:00:00Z") })).toEqual({ delay: 1440, step: 2 });
    expect(dueFollowUp({ since, delays: [60, 1440], now: at("2026-05-06T10:00:00Z") })).toBeNull();
  });

  it("writes to nobody at night, except about a booking just made", () => {
    const night = at("2026-05-10T21:30:00Z"); // 23:30 in Paris
    expect(nextSendingTime("APPOINTMENT_CONFIRMATION", night, "Europe/Paris")).toEqual(night);
    expect(nextSendingTime("LEAD_RECOVERY", night, "Europe/Paris")).toEqual(at("2026-05-11T07:00:00Z"));
    expect(nextSendingTime("REACTIVATION", at("2026-05-10T03:00:00Z"), "Europe/Lisbon")).toEqual(at("2026-05-10T08:00:00Z"));
    // Across the change to winter time.
    expect(nextSendingTime("LEAD_RECOVERY", at("2026-10-24T20:00:00Z"), "Europe/Paris")).toEqual(at("2026-10-25T08:00:00Z"));
  });

  it("respects consent", () => {
    const person = { marketingConsent: "UNKNOWN" as const, optedOutAt: null, isExistingClient: false };
    expect(mayContact("LEAD_RECOVERY", person)).toBe(false);
    expect(mayContact("LEAD_RECOVERY", { ...person, marketingConsent: "GRANTED" })).toBe(true);
    expect(mayContact("REACTIVATION", { ...person, isExistingClient: true })).toBe(true);
    const out = { ...person, isExistingClient: true, marketingConsent: "GRANTED" as const, optedOutAt: new Date() };
    expect(mayContact("REACTIVATION", out)).toBe(false);
    expect(mayContact("NO_SHOW_RECOVERY", out)).toBe(false);
    expect(mayContact("APPOINTMENT_REMINDER", out)).toBe(true);
  });
});

describe("messages", () => {
  const establishment: Establishment = {
    name: "Clínica <Lumina>",
    timezone: "Europe/Lisbon",
    phone: "+351 210 000 000",
    email: "ola@lumina.example",
    address: "Rua Exemplo 1, 1000-001 Lisboa",
    websiteUrl: "javascript:alert(1)",
    cancellationPolicy: null,
  };
  const startsAt = at("2026-05-10T14:00:00Z");
  const all: CustomerMessage[] = [
    { type: "APPOINTMENT_CONFIRMATION", news: "booked", startsAt, service: "HydraGlow", practitioner: "Rita" },
    { type: "APPOINTMENT_CONFIRMATION", news: "moved", startsAt, service: "HydraGlow", practitioner: null },
    { type: "APPOINTMENT_CONFIRMATION", news: "cancelled", startsAt, service: "HydraGlow", practitioner: null },
    { type: "APPOINTMENT_REMINDER", startsAt, service: "HydraGlow", practitioner: null },
    ...[1, 2].map((step) => ({ type: "NO_SHOW_RECOVERY" as const, step, startsAt })),
    ...[1, 2, 3].map((step) => ({ type: "LEAD_RECOVERY" as const, step, service: "HydraGlow" })),
  ];

  it("never mixes languages nor names the care in the subject", () => {
    const words = {
      fr: /\b(votre|vous|nous|bonjour|rendez-vous|rappel|pour)\b/i,
      pt: /\b(sua|seu|olá|marcação|para|você|não|consigo|horário)\b/i,
      en: /\b(your|you|hello|appointment|the|would)\b/i,
    };
    for (const language of ["fr", "pt", "en"] as const) {
      for (const message of all) {
        const content = composeMessage(message, { language, firstName: "Ana", establishment });
        const email = renderMessage(content, { type: message.type, language, establishment, unsubscribeUrl: "https://sofia.example/u" });
        expect(content.subject).not.toContain("HydraGlow");
        for (const other of ["fr", "pt", "en"] as const) {
          if (other === language) expect(email.text).toMatch(words[other]);
          else expect(email.text, `${language} ${message.type}`).not.toMatch(words[other]);
        }
      }
    }
  });

  it("escapes what establishments and clients typed, and links only to web addresses", () => {
    const content = composeMessage({ type: "REACTIVATION", subject: "Olá", body: "Olá <b>Ana</b>\n\nAté já" }, { language: "pt", firstName: "Ana", establishment });
    const { html } = renderMessage(content, { type: "REACTIVATION", language: "pt", establishment, unsubscribeUrl: "https://sofia.example/u?token=x" });
    expect(html).toContain("&lt;b&gt;Ana");
    expect(html).not.toContain("<Lumina>");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("https://sofia.example/u?token=x");
  });

  it("shows the visit in the establishment's own time", () => {
    const content = composeMessage(all[0]!, { language: "pt", firstName: null, establishment });
    expect(content.details[0]!.value).toContain("15:00");
    expect(content.paragraphs[0]).toBe("Olá,");
    expect(messageLanguage("es", "pt")).toBe("pt");
    expect(fillCampaignText("Bonjour {prenom},", null)).toBe("Bonjour,");
    expect(fillCampaignText("Bonjour {prenom},", "Ana")).toBe("Bonjour Ana,");
  });
});
