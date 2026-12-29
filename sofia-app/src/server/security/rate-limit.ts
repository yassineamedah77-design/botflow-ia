import "server-only";

import { and, eq, lt, sql } from "drizzle-orm";

import { DEMO_CLINIC_DAILY_REPLIES, DEMO_TRIAL_REPLIES } from "@/lib/demo";
import { getDb, type Database } from "@/server/db/client";
import { rateLimitBuckets } from "@/server/db/schema";
import { logger } from "@/server/observability/logger";

import { sha256Hex } from "./crypto";

/**
 * Fixed-window rate limiting stored in PostgreSQL, so limits hold across
 * every server instance (serverless included) without extra infrastructure.
 * Keys are hashed: emails and IP addresses are never stored in clear.
 */

export interface RateLimitPolicy {
  limit: number;
  windowSeconds: number;
}

export const rateLimitPolicies = {
  /** Login attempts per email address. Cleared after a successful login. */
  loginByEmail: { limit: 5, windowSeconds: 15 * 60 },
  /** Login attempts per IP, across all emails (credential stuffing). */
  loginByIp: { limit: 30, windowSeconds: 15 * 60 },
  signupByIp: { limit: 5, windowSeconds: 60 * 60 },
  passwordResetByEmail: { limit: 3, windowSeconds: 60 * 60 },
  passwordResetByIp: { limit: 10, windowSeconds: 60 * 60 },
  verificationEmailByUser: { limit: 3, windowSeconds: 60 * 60 },
  invitationsByOrganization: { limit: 50, windowSeconds: 24 * 60 * 60 },
  invitationAcceptByIp: { limit: 20, windowSeconds: 60 * 60 },
  /** Client file checks and imports per establishment (each one reads a whole file). */
  contactImportsByOrganization: { limit: 30, windowSeconds: 60 * 60 },
  /** Messages sent to SOFIA from the test console, per establishment: each one is a paid model call. */
  sofiaTestsByOrganization: { limit: 200, windowSeconds: 24 * 60 * 60 },
  /** Test emails of a campaign, sent to the person writing it. */
  campaignTestsByUser: { limit: 10, windowSeconds: 60 * 60 },
  /** Appointments SOFIA writes in one establishment's agenda, per day: past that, the team confirms. */
  sofiaBookingsByOrganization: { limit: 60, windowSeconds: 24 * 60 * 60 },
  /** Agendas linked or checked by hand: each one makes the server open an address. */
  calendarLinksByOrganization: { limit: 30, windowSeconds: 60 * 60 },
  // Website widget (public, untrusted visitors).
  /** New widget conversations per visitor IP. */
  widgetConversationsByIp: { limit: 10, windowSeconds: 60 * 60 },
  /** Widget messages per visitor IP, all establishments together. */
  widgetMessagesByIp: { limit: 60, windowSeconds: 60 * 60 },
  /** Bursts within one conversation. */
  widgetMessagesByConversation: { limit: 8, windowSeconds: 60 },
  widgetContactsByIp: { limit: 10, windowSeconds: 60 * 60 },
  /** Public demo copies created per visitor IP, and in total, per day: each one is a database copy, and its SOFIA calls are paid. */
  demoSandboxesByIp: { limit: 3, windowSeconds: 24 * 60 * 60 },
  demoSandboxesTotal: { limit: 200, windowSeconds: 24 * 60 * 60 },
  /** SOFIA's answers in a visitor's demo copy, for its whole life (24 hours, far shorter than the window). */
  demoAiRepliesByCopy: { limit: DEMO_TRIAL_REPLIES, windowSeconds: 30 * 24 * 60 * 60 },
  /** SOFIA's answers in a clinic prepared for a sales call, per day. */
  demoAiRepliesByClinic: { limit: DEMO_CLINIC_DAILY_REPLIES, windowSeconds: 24 * 60 * 60 },
  /** Paid model calls across every demo copy (widget and test console), per day. */
  demoAiCallsTotal: { limit: 3000, windowSeconds: 24 * 60 * 60 },
  /** Attempts at the demo's clinic-preparation key, per IP. */
  demoAdminByIp: { limit: 10, windowSeconds: 60 * 60 },
  /** SOFIA replies to widget visitors per establishment and per day: bounds the model cost of any abuse. */
  widgetAiRepliesByOrganization: { limit: 1000, windowSeconds: 24 * 60 * 60 },
  /** The same bound for WhatsApp: a flood of messages on the number cannot run up the model bill. */
  whatsappAiRepliesByOrganization: { limit: 1000, windowSeconds: 24 * 60 * 60 },
  /** Connection attempts per establishment: each one calls Meta with the token typed in. */
  whatsappConnectionsByOrganization: { limit: 10, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitPolicyName = keyof typeof rateLimitPolicies;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function bucketKey(policy: RateLimitPolicyName, identifier: string) {
  return sha256Hex(`${policy}:${identifier.trim().toLowerCase()}`);
}

export function windowStartFor(now: Date, windowSeconds: number) {
  const size = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / size) * size);
}

export async function consumeRateLimit(
  policyName: RateLimitPolicyName,
  identifier: string,
  options: { now?: Date; db?: Database } = {},
): Promise<RateLimitResult> {
  const policy = rateLimitPolicies[policyName];
  const now = options.now ?? new Date();
  const db = options.db ?? getDb();
  const windowStart = windowStartFor(now, policy.windowSeconds);
  const windowEnd = new Date(windowStart.getTime() + policy.windowSeconds * 1000);

  const [row] = await db
    .insert(rateLimitBuckets)
    .values({ key: bucketKey(policyName, identifier), windowStart, count: 1, expiresAt: windowEnd })
    .onConflictDoUpdate({
      target: [rateLimitBuckets.key, rateLimitBuckets.windowStart],
      set: { count: sql`${rateLimitBuckets.count} + 1` },
    })
    .returning({ count: rateLimitBuckets.count });

  const count = row?.count ?? 1;

  // Opportunistic cleanup of expired windows; never blocks the request.
  if (Math.random() < 0.02) {
    db.delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.expiresAt, now))
      .catch((error: unknown) => logger.warn("Rate limit cleanup failed", { err: error }));
  }

  return {
    allowed: count <= policy.limit,
    remaining: Math.max(0, policy.limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((windowEnd.getTime() - now.getTime()) / 1000)),
  };
}

/** What is left in the current window, without counting anything. */
export async function readRateLimit(
  policyName: RateLimitPolicyName,
  identifier: string,
  options: { now?: Date; db?: Database } = {},
): Promise<{ limit: number; remaining: number }> {
  const policy = rateLimitPolicies[policyName];
  const windowStart = windowStartFor(options.now ?? new Date(), policy.windowSeconds);
  const [row] = await (options.db ?? getDb())
    .select({ count: rateLimitBuckets.count })
    .from(rateLimitBuckets)
    .where(and(eq(rateLimitBuckets.key, bucketKey(policyName, identifier)), eq(rateLimitBuckets.windowStart, windowStart)))
    .limit(1);
  return { limit: policy.limit, remaining: Math.max(0, policy.limit - (row?.count ?? 0)) };
}

export async function resetRateLimit(policyName: RateLimitPolicyName, identifier: string, db: Database = getDb()) {
  await db.delete(rateLimitBuckets).where(eq(rateLimitBuckets.key, bucketKey(policyName, identifier)));
}

export function formatRetryAfter(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? "une minute" : `${minutes} minutes`;
}
