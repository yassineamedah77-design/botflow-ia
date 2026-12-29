import "server-only";

import { after } from "next/server";

import { env } from "@/server/env";
import { logger } from "@/server/observability/logger";

import { runAllAutomations, runAutomations } from "./engine";

/*
 * What sets the engine going. The hosting plan wakes it by itself only once a
 * day (vercel.json), far too rarely for a reminder three hours before a
 * visit: activity does the rest. Passes are safe to overlap, the clocks below
 * only spare the database.
 */

const ESTABLISHMENT_EVERY_MS = 60_000;
const ALL_EVERY_MS = 5 * 60_000;

const lastPass = new Map<string, number>();
let lastFullPass = 0;

/** Right after something changed (a booking, a cancelled visit, a campaign launched): the email leaves with the answer. */
export function runAutomationsSoon(organizationId: string) {
  after(async () => {
    lastPass.set(organizationId, Date.now());
    await runAutomations(organizationId).catch((error: unknown) => logger.error("Automation pass failed", { err: error, organizationId }));
  });
}

/** Team at work (the app asks for its notifications every few seconds): at most one pass a minute. */
export function runAutomationsWhileActive(organizationId: string) {
  if (Date.now() - (lastPass.get(organizationId) ?? 0) < ESTABLISHMENT_EVERY_MS) return;
  if (lastPass.size > 1000) lastPass.clear();
  runAutomationsSoon(organizationId);
  // Marked before the response ends, so concurrent requests do not all start one.
  lastPass.set(organizationId, Date.now());
}

/** Visitors on any establishment's website keep everyone's messages on time, evenings and days off included. */
export function runAllAutomationsWhileActive() {
  if (env().DEMO_MODE || Date.now() - lastFullPass < ALL_EVERY_MS) return;
  lastFullPass = Date.now();
  after(() => runAllAutomations(new Date(), 20_000).catch((error: unknown) => logger.error("Automation passes failed", { err: error })));
}
