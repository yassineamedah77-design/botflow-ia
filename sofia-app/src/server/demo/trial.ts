import "server-only";

import { and, eq, like } from "drizzle-orm";

import type { DemoTrial } from "@/lib/demo";
import { withSystem } from "@/server/db/context";
import { memberships, users } from "@/server/db/schema";
import { consumeRateLimit, readRateLimit } from "@/server/security/rate-limit";

import { isDemoMode, SANDBOX_EMAIL_DOMAIN } from "./sandbox";

/*
 * The free answers of a demo. Each one is a paid model call: a visitor's copy
 * has a fixed number for its whole life, a clinic prepared for a sales call has
 * a number per day, and the whole demo has a ceiling per day. Chat window and
 * test console draw on the same count. Real establishments are never concerned.
 */

type TrialPolicy = "demoAiRepliesByCopy" | "demoAiRepliesByClinic";

// What an establishment is never changes: read once per server instance.
const policies = new Map<string, TrialPolicy>();

async function policyOf(organizationId: string): Promise<TrialPolicy> {
  const known = policies.get(organizationId);
  if (known) return known;
  const [copy] = await withSystem((tx) =>
    tx
      .select({ id: users.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.organizationId, organizationId), like(users.email, `%@${SANDBOX_EMAIL_DOMAIN}`)))
      .limit(1),
  );
  const policy = copy ? "demoAiRepliesByCopy" : "demoAiRepliesByClinic";
  if (policies.size > 5000) policies.clear();
  policies.set(organizationId, policy);
  return policy;
}

/** Free answers left, or null outside the demo. */
export async function readDemoTrial(organizationId: string, now = new Date()): Promise<DemoTrial | null> {
  if (!isDemoMode()) return null;
  const { limit, remaining } = await readRateLimit(await policyOf(organizationId), organizationId, { now });
  return { limit, remaining };
}

/**
 * Counts one paid answer. The establishment's own count comes first: a visitor
 * whose trial is over must not eat into the ceiling every visitor shares.
 */
export async function consumeDemoAiBudget(organizationId: string, now = new Date()): Promise<"ok" | "trial_over" | "demo_full"> {
  if (!isDemoMode()) return "ok";
  const own = await consumeRateLimit(await policyOf(organizationId), organizationId, { now });
  if (!own.allowed) return "trial_over";
  return (await consumeRateLimit("demoAiCallsTotal", "all", { now })).allowed ? "ok" : "demo_full";
}
