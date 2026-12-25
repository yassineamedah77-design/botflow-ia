import { expect, test } from "@playwright/test";

import { DEMO, login } from "./support";

test.describe("agenda and analytics", () => {
  test("books an appointment from a contact's page, then moves and cancels it", async ({ page }) => {
    await login(page, DEMO.staff);
    await page.waitForURL("**/dashboard");
    await page.goto("/leads");
    await page.getByRole("table").locator("tbody").getByRole("link").first().click();
    await page.waitForURL(/\/leads\/[0-9a-f-]{36}$/);
    const name = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
    await page.getByRole("link", { name: "Rendez-vous", exact: true }).last().click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(name, { exact: true })).toBeVisible();
    await dialog.getByLabel("Prestation").click();
    await page.getByRole("option", { name: /LED thérapie/ }).click();
    // Far enough for the demo agenda to be empty: the first Wednesday from 60 days ahead.
    const day = new Date(Date.now() + 60 * 24 * 3600 * 1000);
    while (day.getUTCDay() !== 3) day.setUTCDate(day.getUTCDate() + 1);
    const iso = day.toISOString().slice(0, 10);
    await dialog.getByLabel("Date").fill(iso);
    await dialog.getByRole("radio").first().click();
    await dialog.getByRole("button", { name: "Enregistrer le rendez-vous" }).click();
    await expect(page.getByText(/Rendez-vous enregistré/).first()).toBeVisible();

    await page.goto(`/appointments?date=${iso}`);
    await page.getByRole("button", { name: new RegExp(name) }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Déplacer" }).click();
    await page.getByRole("dialog").getByLabel("Nouvelle date").fill(iso);
    await page.getByRole("dialog").getByRole("radio").last().click();
    await page.getByRole("dialog").getByRole("button", { name: "Valider le nouveau créneau" }).click();
    await expect(page.getByText(/Nouveau créneau/).first()).toBeVisible();

    await page.getByRole("button", { name: new RegExp(name) }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Annuler", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Annuler le rendez-vous" }).click();
    await expect(page.getByText("Rendez-vous annulé.").first()).toBeVisible();
    await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
  });

  test("shows the analytics of a period and exports them", async ({ page }) => {
    await login(page, DEMO.owner);
    await page.waitForURL("**/dashboard");
    await page.goto("/analytics");
    await expect(page.getByText("Quand vos clientes écrivent")).toBeVisible();
    await page.getByRole("navigation", { name: "Période" }).getByRole("link", { name: "90 jours" }).click();
    await page.waitForURL("**/analytics?days=90");
    await expect(page.getByText("Hydrafacial Signature").first()).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Exporter (Excel)" }).click();
    expect((await download).suggestedFilename()).toMatch(/^sofia-analytics-.*\.csv$/);
  });
});

test.describe("automatic emails", () => {
  test("switches an automation, previews its email, and shows a booking's confirmation", async ({ page }) => {
    await login(page, DEMO.owner);
    await page.waitForURL("**/dashboard");
    await page.goto("/automations");
    const reminder = page.getByTestId("automation-APPOINTMENT_REMINDER");
    const toggle = reminder.getByRole("switch");
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(page.getByText("Rappel avant le rendez-vous : désactivé.")).toBeVisible();
    await page.reload();
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(page.getByText("Rappel avant le rendez-vous : activé.")).toBeVisible();
    await reminder.getByRole("button", { name: "Voir l'email" }).click();
    await expect(page.getByRole("dialog").getByText("Bonjour Marie,")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Vous êtes dans la démonstration")).toBeVisible();
    await expect(page.getByTestId("recent-messages")).toBeVisible();
  });

  test("launches a campaign to inactive clients", async ({ page }) => {
    await login(page, DEMO.owner);
    await page.waitForURL("**/dashboard");
    await page.goto("/reactivation?days=90");
    await page.getByRole("button", { name: "Nouvelle campagne" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nom de la campagne").fill("Retour e2e");
    await dialog.getByRole("button", { name: /Envoyer à \d+ personnes?/ }).click();
    await expect(page.getByText(/Campagne lancée : \d+ destinataire/)).toHaveCount(1);
    await expect(page.getByText("Retour e2e").first()).toBeVisible();
    await expect(async () => {
      await page.reload();
      await expect(page.getByText(/\d+ envoyés sur \d+/).first()).toBeVisible();
    }).toPass({ timeout: 15_000 });
  });

  test("refuses an unknown unsubscribe link and a cron call without its secret", async ({ page, request }) => {
    await page.goto("/desinscription?token=nope");
    await expect(page.getByRole("heading", { name: "Lien incomplet" })).toBeVisible();
    expect((await request.get("/api/cron/automations")).status()).toBe(401);
    expect((await request.post("/api/unsubscribe?token=nope")).status()).toBe(404);
  });
});
