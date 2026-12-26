import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DEMO_CLINIC_DAILY_REPLIES, DEMO_TRIAL_REPLIES } from "@/lib/demo";
import { readWidgetSettings } from "@/lib/widget";
import { validateSessionToken } from "@/server/auth/sessions";
import { withSystem, withTenant } from "@/server/db/context";
import { appointments, conversations, integrations, leads, memberships, messages, organizations, services, users } from "@/server/db/schema";
import { resetEnvCache } from "@/server/env";
import {
  createPreparedDemo,
  deletePreparedDemo,
  findPreparedDemo,
  listPreparedDemos,
  LUMINA_SLUG,
  openPreparedDemo,
  resetClinicaLumina,
} from "@/server/demo/prepared";
import { createDemoSandbox, deleteExpiredSandboxes, DemoUnavailableError, SANDBOX_TTL_MS } from "@/server/demo/sandbox";
import { consumeDemoAiBudget, readDemoTrial } from "@/server/demo/trial";
import { consumeRateLimit, readRateLimit, resetRateLimit } from "@/server/security/rate-limit";
import { createDemoEstablishment, type DemoUser } from "@/server/seed/maison-eclat";
import { saveWidgetSettings } from "@/server/services/widget-settings";
import { forgetWidgetEmbedding, loadPublicWidget, widgetEmbeddingDomains } from "@/server/widget/public";
import { answerVisitorMessage, listVisitorMessages, postVisitorMessage } from "@/server/widget/visitor";

import { createEstablishment, meta, tenantContextFor, uniqueEmail } from "./helpers";

/*
 * The public prospect demo: every visitor gets a private, fully populated
 * copy of Maison Éclat, signed in as its owner, deleted after 24 hours.
 */

function demoMode(on: boolean) {
  if (on) {
    process.env.DEMO_MODE = "true";
    process.env.SIGNUP_ENABLED = "false";
  } else {
    delete process.env.DEMO_MODE;
    delete process.env.SIGNUP_ENABLED;
  }
  resetEnvCache();
}

const visitor = (ip: string) => ({ ipAddress: ip, userAgent: "vitest-prospect" });

describe("public demo", () => {
  beforeEach(async () => {
    demoMode(true);
    await resetRateLimit("demoSandboxesTotal", "all");
  });
  afterEach(() => demoMode(false));

  it("gives each visitor a private, populated copy, signed in as its owner", async () => {
    const first = await createDemoSandbox(visitor("198.51.100.10"));
    const second = await createDemoSandbox(visitor("198.51.100.11"));
    expect(first.organizationId).not.toBe(second.organizationId);

    const session = await validateSessionToken(first.token);
    expect(session).toMatchObject({ activeOrganizationId: first.organizationId });
    expect(session!.user.email).toMatch(/^camille-[0-9a-f]{10}@visite\.maison-eclat\.example$/);

    const copy = await withTenant(first.organizationId, async (tx) => ({
      organization: (await tx.select().from(organizations).where(eq(organizations.id, first.organizationId)))[0]!,
      team: await tx.select({ role: memberships.role }).from(memberships).where(eq(memberships.organizationId, first.organizationId)),
      widget: (
        await tx
          .select()
          .from(integrations)
          .where(and(eq(integrations.organizationId, first.organizationId), eq(integrations.provider, "WEBSITE_WIDGET")))
      )[0]!,
      leads: await tx.select({ id: leads.id }).from(leads).where(eq(leads.organizationId, first.organizationId)),
    }));
    expect(copy.organization).toMatchObject({ name: "Maison Éclat", isDemo: true });
    expect(copy.team.map((member) => member.role).sort()).toEqual(["ADMIN", "OWNER", "STAFF"]);
    // Three months of activity, and the widget already installed on the demo's own website.
    expect(copy.leads.length).toBeGreaterThan(50);
    expect(copy.widget).toMatchObject({ status: "CONNECTED", displayName: "localhost" });
    expect(readWidgetSettings(copy.widget.config)).toMatchObject({ enabled: true, allowedDomains: ["localhost"] });
  });

  it("shows believable no-shows, a little fewer than the month before, whatever the day", async () => {
    const DAY = 86_400_000;
    for (let offset = 0; offset < 7; offset += 1) {
      const now = new Date(Date.now() + offset * DAY);
      const { organizationId } = await createDemoSandbox(visitor(`198.51.100.${60 + offset}`), now);
      const dates = await withTenant(organizationId, (tx) => tx.select({ at: appointments.startsAt }).from(appointments).where(eq(appointments.status, "NO_SHOW")));
      const between = (from: number, to: number) => dates.filter(({ at }) => at.getTime() >= now.getTime() - from * DAY && at.getTime() < now.getTime() - to * DAY).length;
      const [recent, before] = [between(30, 0), between(60, 30)];
      expect(recent, `day +${offset}: ${recent} vs ${before}`).toBeGreaterThanOrEqual(3);
      expect(recent, `day +${offset}: ${recent} vs ${before}`).toBeLessThanOrEqual(before);
    }
  });

  it("limits how many copies one visitor can create in a day", async () => {
    const ip = "198.51.100.20";
    await resetRateLimit("demoSandboxesByIp", ip);
    for (let index = 0; index < 3; index++) await createDemoSandbox(visitor(ip));
    const refused = await createDemoSandbox(visitor(ip)).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(DemoUnavailableError);
    expect(refused).toMatchObject({ reason: "rate_limited" });
  });

  it("deletes copies and their accounts after 24 hours, and only those", async () => {
    const old = await createDemoSandbox(visitor("198.51.100.30"));
    const fresh = await createDemoSandbox(visitor("198.51.100.31"));
    const oldSession = await validateSessionToken(old.token);
    // Created as on the production app: signup is closed in the demo.
    demoMode(false);
    const real = await createEstablishment("Institut Bien Réel");
    demoMode(true);
    const backdated = new Date(Date.now() - SANDBOX_TTL_MS - 60_000);
    await withSystem(async (tx) => {
      await tx.update(organizations).set({ createdAt: backdated }).where(eq(organizations.id, real.organizationId));
      await tx.update(users).set({ createdAt: backdated }).where(eq(users.id, real.ctx.user.id));
      await tx.update(organizations).set({ createdAt: backdated }).where(eq(organizations.id, old.organizationId));
      const team = await tx.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.organizationId, old.organizationId));
      await tx.update(users).set({ createdAt: backdated }).where(inArray(users.id, team.map((member) => member.userId)));
    });

    expect(await deleteExpiredSandboxes()).toBeGreaterThanOrEqual(1);
    const remaining = await withSystem((tx) =>
      tx.select({ id: organizations.id }).from(organizations).where(inArray(organizations.id, [old.organizationId, fresh.organizationId])),
    );
    expect(remaining.map((row) => row.id)).toEqual([fresh.organizationId]);
    expect(await validateSessionToken(old.token)).toBeNull();
    expect(await withSystem((tx) => tx.select().from(users).where(eq(users.id, oldSession!.userId)))).toEqual([]);
    expect(await validateSessionToken(fresh.token)).not.toBeNull();
    // A real establishment and its account, however old, are never touched.
    expect(await withSystem((tx) => tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, real.organizationId)))).toHaveLength(1);
    expect(await withSystem((tx) => tx.select({ id: users.id }).from(users).where(eq(users.id, real.ctx.user.id)))).toHaveLength(1);
  });

  it("does not exist outside the demo deployment", async () => {
    demoMode(false);
    const refused = await createDemoSandbox(visitor("198.51.100.40")).catch((error: unknown) => error);
    expect(refused).toMatchObject({ reason: "disabled" });
    // And the demo's own AI limits never apply to real establishments.
    const real = await createEstablishment("Institut Sans Limite");
    expect(await readDemoTrial(real.organizationId)).toBeNull();
    expect(await consumeDemoAiBudget(real.organizationId)).toBe("ok");
  });
});

describe("a prospect cannot take the demo home", () => {
  let ip = 0;
  beforeEach(async () => {
    demoMode(true);
    await resetRateLimit("demoSandboxesTotal", "all");
    await resetRateLimit("demoAiCallsTotal", "all");
  });
  afterEach(() => demoMode(false));

  async function prospect() {
    const copy = await createDemoSandbox(visitor(`198.51.100.${(ip += 1) + 150}`));
    await withTenant(copy.organizationId, (tx) => tx.update(organizations).set({ sofiaStatus: "ACTIVE" }).where(eq(organizations.id, copy.organizationId)));
    const session = await validateSessionToken(copy.token);
    const ctx = await tenantContextFor(session!.userId, copy.organizationId);
    const widget = async () => {
      forgetWidgetEmbedding();
      return (await loadPublicWidget(ctx.organization.widgetPublicId))!;
    };
    return { ctx, widget, organizationId: copy.organizationId };
  }
  const spend = async (organizationId: string, count: number) => {
    for (let used = 0; used < count; used += 1) expect(await consumeDemoAiBudget(organizationId)).toBe("ok");
  };

  it("keeps SOFIA on the demo's own website, whatever is saved or stored", async () => {
    const { ctx, widget, organizationId } = await prospect();
    await expect(saveWidgetSettings(ctx, { allowedDomains: ["institut-pirate.fr"] }, meta)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(saveWidgetSettings(ctx, { allowedDomains: ["localhost", "institut-pirate.fr"] }, meta)).rejects.toMatchObject({ code: "CONFLICT" });

    // Her colour is hers to choose, and the site does not move with it.
    await saveWidgetSettings(ctx, { accentColor: "#224466" }, meta);
    expect((await widget()).settings).toMatchObject({ accentColor: "#224466", allowedDomains: ["localhost"] });

    // A copy whose stored settings already name another site, saved before the lock existed.
    await withTenant(organizationId, (tx) =>
      tx
        .update(integrations)
        .set({ config: { enabled: true, allowedDomains: ["institut-pirate.fr"] } })
        .where(and(eq(integrations.organizationId, organizationId), eq(integrations.provider, "WEBSITE_WIDGET"))),
    );
    expect((await widget()).settings.allowedDomains).toEqual(["localhost"]);
    expect(await widgetEmbeddingDomains(ctx.organization.widgetPublicId)).toEqual(["localhost"]);
  });

  it("gives a copy a fixed number of answers, then says the trial is over", async () => {
    const { widget, organizationId } = await prospect();
    expect(await readDemoTrial(organizationId)).toEqual({ limit: DEMO_TRIAL_REPLIES, remaining: DEMO_TRIAL_REPLIES });
    const posted = await postVisitorMessage(await widget(), { token: null, body: "Bonjour, vous êtes ouverts lundi ?", language: "fr" }, visitor("198.51.100.201"));
    await spend(organizationId, DEMO_TRIAL_REPLIES);
    expect((await listVisitorMessages(await widget(), { token: posted.token })).state.trial).toEqual({ limit: DEMO_TRIAL_REPLIES, remaining: 0 });

    // One more answer, from anywhere: refused, and the ceiling shared by every visitor is left alone.
    const shared = await readRateLimit("demoAiCallsTotal", "all");
    expect(await consumeDemoAiBudget(organizationId)).toBe("trial_over");
    expect(await answerVisitorMessage(await widget(), posted.conversationId, { provider: null })).toMatchObject({ status: "skipped" });
    expect(await readRateLimit("demoAiCallsTotal", "all")).toEqual(shared);

    // A new conversation is refused before anything is stored.
    const count = async () => (await withTenant(organizationId, (tx) => tx.select({ id: conversations.id }).from(conversations))).length;
    const before = await count();
    await expect(postVisitorMessage(await widget(), { token: null, body: "Et le mardi ?", language: "fr" }, visitor("198.51.100.202"))).rejects.toMatchObject({
      code: "trial_over",
      status: 403,
    });
    expect(await count()).toBe(before);

    // The dashboard half of the demo goes on: a person who took over can still be written to.
    await withTenant(organizationId, (tx) => tx.update(conversations).set({ handlingMode: "HUMAN_ACTIVE" }).where(eq(conversations.id, posted.conversationId)));
    expect(await postVisitorMessage(await widget(), { token: posted.token, body: "Merci !", language: "fr" }, visitor("198.51.100.201"))).toMatchObject({ answer: false });

    // Another prospect starts with her own full count.
    const other = await prospect();
    expect(await readDemoTrial(other.organizationId)).toEqual({ limit: DEMO_TRIAL_REPLIES, remaining: DEMO_TRIAL_REPLIES });
  });

  it("does not refill a copy at midnight", async () => {
    const { organizationId } = await prospect();
    // Mid-month of the 30-day window, away from its edge.
    const evening = new Date(Math.floor(Date.now() / (30 * 86_400_000)) * 30 * 86_400_000 + 10 * 86_400_000 - 60_000);
    for (let used = 0; used < DEMO_TRIAL_REPLIES; used += 1) await consumeRateLimit("demoAiRepliesByCopy", organizationId, { now: evening });
    expect((await readDemoTrial(organizationId, new Date(evening.getTime() + 2 * 60_000)))!.remaining).toBe(0);
  });

  it("counts a prepared clinic by the day", async () => {
    const clinic = await resetClinicaLumina();
    const today = new Date();
    expect(await readDemoTrial(clinic.organizationId, today)).toEqual({ limit: DEMO_CLINIC_DAILY_REPLIES, remaining: DEMO_CLINIC_DAILY_REPLIES });
    await spend(clinic.organizationId, DEMO_CLINIC_DAILY_REPLIES);
    expect(await consumeDemoAiBudget(clinic.organizationId)).toBe("trial_over");
    expect((await readDemoTrial(clinic.organizationId, new Date(today.getTime() + 86_400_000)))!.remaining).toBe(DEMO_CLINIC_DAILY_REPLIES);
  });
});

describe("prospect clinics prepared for sales calls", () => {
  beforeEach(() => demoMode(true));
  afterEach(() => demoMode(false));

  const sorriso = {
    name: "Clínica Sorriso",
    city: "Porto",
    addressLine: "Rua de Santa Catarina 210",
    postalCode: "4000-442",
    phone: "22 000 0000",
    language: "pt" as const,
    weekdayOpens: "09:30",
    weekdayCloses: "19:00",
    saturdayOpens: null,
    saturdayCloses: null,
    services: [
      { name: "Limpeza de pele", price: 6_000, duration: 60 },
      { name: "Consulta de medicina estética", price: null, duration: null },
    ],
  };

  it("sets up a clinic SOFIA answers for in Portuguese, with only the prices given", async () => {
    const created = await createPreparedDemo(sorriso);
    expect(created.slug).toMatch(/^clinica-sorriso/);
    const found = await findPreparedDemo(created.slug);
    expect(found).toMatchObject({ name: "Clínica Sorriso", city: "Porto", language: "pt", conversations: 0 });

    const clinic = await withTenant(created.organizationId, async (tx) => ({
      organization: (await tx.select().from(organizations).where(eq(organizations.id, created.organizationId)))[0]!,
      services: await tx.select().from(services).where(eq(services.organizationId, created.organizationId)),
      widget: (
        await tx
          .select()
          .from(integrations)
          .where(and(eq(integrations.organizationId, created.organizationId), eq(integrations.provider, "WEBSITE_WIDGET")))
      )[0]!,
    }));
    expect(clinic.organization).toMatchObject({ isDemo: true, defaultLanguage: "pt", allowedLanguages: ["pt"], timezone: "Europe/Lisbon", country: "PT" });
    const byName = Object.fromEntries(clinic.services.map((service) => [service.name, service]));
    expect(byName["Limpeza de pele"]).toMatchObject({ priceType: "FIXED", priceCents: 6_000 });
    // No price on the website: on consultation, never an invented one.
    expect(byName["Consulta de medicina estética"]).toMatchObject({ priceType: "ON_CONSULTATION", priceCents: null });
    expect(clinic.widget).toMatchObject({ status: "CONNECTED" });

    // The founder opens its dashboard as the manager.
    const session = await openPreparedDemo(created.organizationId, visitor("198.51.100.50"));
    expect(await validateSessionToken(session!.token)).toMatchObject({ activeOrganizationId: created.organizationId });
  });

  it("keeps prepared clinics past 24 hours, and deletes only what it is asked to", async () => {
    const kept = await createPreparedDemo({ ...sorriso, name: "Clínica Duradoura" });
    await withSystem((tx) => tx.update(organizations).set({ createdAt: new Date(Date.now() - 3 * SANDBOX_TTL_MS) }).where(eq(organizations.id, kept.organizationId)));
    await deleteExpiredSandboxes();
    expect(await findPreparedDemo(kept.slug)).not.toBeNull();

    // A visitor copy is not a prepared clinic: deleting it by this path does nothing.
    const copy = await createDemoSandbox(visitor("198.51.100.51"));
    await deletePreparedDemo(copy.organizationId);
    expect(await withSystem((tx) => tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, copy.organizationId)))).toHaveLength(1);

    await deletePreparedDemo(kept.organizationId);
    expect(await findPreparedDemo(kept.slug)).toBeNull();
  });

  it("recreates Clínica Lumina from scratch, at the same address", async () => {
    const first = await resetClinicaLumina();
    const second = await resetClinicaLumina();
    expect(first.slug).toBe(LUMINA_SLUG);
    expect(second.slug).toBe(LUMINA_SLUG);
    expect(second.organizationId).not.toBe(first.organizationId);
    expect((await listPreparedDemos()).filter((demo) => demo.slug === LUMINA_SLUG)).toHaveLength(1);
  });

  it("does not exist outside the demo deployment", async () => {
    demoMode(false);
    expect(await findPreparedDemo(LUMINA_SLUG)).toBeNull();
    await expect(createPreparedDemo(sorriso)).rejects.toThrow();
  });
});

describe("demo conversations", () => {
  it("never names a French service in a Portuguese or English conversation", async () => {
    const { organizationId } = await createDemoEstablishment({
      users: (["OWNER", "ADMIN", "STAFF"] as const).map((role) => ({ email: uniqueEmail("langue"), name: `Langue ${role}`, role })) as [DemoUser, DemoUser, DemoUser],
      passwordHash: "unused",
      now: new Date(),
    });
    const rows = await withTenant(organizationId, (tx) =>
      tx
        .select({ language: conversations.language, body: messages.body })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(and(eq(messages.organizationId, organizationId), inArray(conversations.language, ["pt", "en"]), eq(messages.authorType, "AI"))),
    );
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) expect(row.body).not.toMatch(/épilation|aisselles|jambes|soin visage|doux|massage drainant|consultation médecine|injections d'acide|toxine botulique|thérapie/i);
  }, 60_000);
});
