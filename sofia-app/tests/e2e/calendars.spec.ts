import { expect, test } from "@playwright/test";

import { DEMO, linkIn, login, uniqueEmail, waitForEmail } from "./support";

test.describe("other agendas", () => {
  test("guides an owner to her agenda's link, and hands out the one of SOFIA", async ({ page }) => {
    const email = uniqueEmail("agendas");
    await page.goto("/signup");
    await page.getByLabel("Votre prénom et nom").fill("Marta Relier");
    await page.getByLabel("Nom de l'établissement").fill("Institut Marta");
    await page.getByLabel("Email professionnel").fill(email);
    await page.getByLabel("Mot de passe", { exact: true }).fill("une phrase de passe solide");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Créer mon espace SOFIA" }).click();
    await page.waitForURL("**/onboarding/welcome");
    const verification = await waitForEmail(email, "email_verification");

    // The steps follow the agenda chosen; a link that is not one is refused in plain words.
    await page.goto("/settings/calendars");
    await page.getByRole("radio", { name: "Google Agenda" }).check();
    await expect(page.getByTestId("calendar-guide")).toContainText("Un menu s'ouvre sous ce nom");
    await expect(page.getByTestId("calendar-guide")).toContainText("Adresse secrète au format iCal");
    await page.getByLabel("Lien de votre agenda").fill("https://localhost/agenda.ics");
    await page.getByRole("button", { name: "Relier cet agenda" }).click();
    await expect(page.getByText("Ce n'est pas un lien d'agenda.").first()).toBeVisible();
    await expect(page.getByLabel("Lien de votre agenda")).toHaveValue("https://localhost/agenda.ics");
    await expect(page.getByRole("radio", { name: "Google Agenda" })).toBeChecked();

    // No link to be had: the team keeps the last word, in one click.
    await page.getByRole("radio", { name: "Planity" }).check();
    await page.getByRole("button", { name: "Laisser mon équipe confirmer" }).click();
    await expect(page.getByText("votre équipe confirme chaque rendez-vous").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Laisser mon équipe confirmer" })).toHaveCount(0);

    // The secret address works, then stops the moment it is removed.
    await page.getByRole("button", { name: "Créer mon lien" }).click();
    const feed = new URL(await page.getByTestId("calendar-feed").innerText()).pathname;
    const served = await page.request.get(feed);
    expect(served.headers()["content-type"]).toContain("text/calendar");
    expect(await served.text()).toMatch(/^BEGIN:VCALENDAR/);
    await page.getByRole("button", { name: "Supprimer le lien" }).click();
    await expect(page.getByRole("button", { name: "Créer mon lien" })).toBeVisible();
    expect((await page.request.get(feed)).status()).toBe(404);

    // Invitations only go to an address its owner has confirmed.
    const recipient = page.getByLabel("Qui reçoit les invitations ?");
    await recipient.click();
    await expect(page.getByRole("option")).toHaveText(["Personne"]);
    await page.goto(linkIn(verification, "/verify-email"));
    await page.getByRole("button", { name: "Confirmer mon adresse" }).click();
    await expect(page.getByText("Adresse email confirmée")).toBeVisible();
    await page.goto("/settings/calendars");
    await recipient.click();
    await page.getByRole("option", { name: new RegExp(email) }).click();
    await expect(page.getByText(`Les prochains rendez-vous arriveront dans l'agenda de ${email}.`).first()).toBeVisible();
    await page.reload();
    await expect(recipient).toContainText(email);
  });

  test("never shows a choice made too early as taken into account", async ({ page }) => {
    await login(page, DEMO.owner);
    await page.waitForURL("**/dashboard");
    let release = () => {};
    let loaded = Promise.resolve();
    await page.route("**/_next/static/**/*.js*", async (route) => {
      await loaded;
      await route.continue();
    });
    /** Clicks a choice while the page's code is still on its way, then lets it arrive. */
    const chooseTooEarly = async (path: string, name: string) => {
      loaded = new Promise<void>((resolve) => (release = resolve));
      await page.goto(path, { waitUntil: "commit" });
      const choice = page.getByRole("radio", { name });
      await choice.click({ force: true });
      release();
      await page.waitForLoadState("load");
      await expect(choice).toBeEnabled();
      return choice;
    };

    const team = await chooseTooEarly("/settings/sofia", "Votre équipe confirme");
    await expect(team).not.toBeChecked();

    const fresha = await chooseTooEarly("/settings/calendars", "Fresha");
    await fresha.check();
    await expect(page.getByTestId("calendar-guide")).toContainText("Agendas liés");
  });

  test("shows a demonstration the steps, and links nothing", async ({ page }) => {
    await login(page, DEMO.owner);
    await page.waitForURL("**/dashboard");
    await page.goto("/settings/calendars");
    await expect(page.getByText("Dans cette démo, aucun vrai agenda n'est relié.")).toBeVisible();
    await page.getByRole("radio", { name: "Fresha" }).check();
    await expect(page.getByTestId("calendar-guide")).toContainText("Agendas liés");
    await expect(page.getByLabel("Lien de votre agenda")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Relier cet agenda" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Créer mon lien" })).toBeDisabled();
  });
});
