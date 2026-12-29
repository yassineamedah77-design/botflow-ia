import "server-only";

import { z } from "zod";

import type { DemoTrial } from "@/lib/demo";
import { getLlmProvider } from "@/server/ai/config";
import { bookedReply, bookingSlot, slotUnavailableReply, toTeamRequest } from "@/server/ai/booking";
import { describeViolation } from "@/server/ai/guards";
import { databaseKnowledgeSearch, loadKnowledgeSnapshot, type KnowledgeSnapshot } from "@/server/ai/knowledge";
import { runSofiaTurn } from "@/server/ai/orchestrator";
import type { SofiaAction, SofiaTurn } from "@/server/ai/reply";
import type { TenantContext } from "@/server/auth/context";
import { consumeDemoAiBudget, readDemoTrial } from "@/server/demo/trial";
import { withTenant } from "@/server/db/context";
import { AppError } from "@/server/errors";
import { recordEventDetached } from "@/server/observability/audit";
import { consumeRateLimit, formatRetryAfter } from "@/server/security/rate-limit";

import { requirePermission } from "./guards";
import { agendasAnswer, checkSofiaSlot, databaseAgenda, type SlotQuery } from "./sofia-bookings";

/*
 * "Tester SOFIA": the team writes as a customer and sees exactly what SOFIA
 * would answer with the establishment's real knowledge base, plus what she
 * understood and what she would do. She reads the real agenda, but nothing is
 * sent, booked or executed: the conversation lives in the browser, only the
 * model usage is logged.
 */

export const consoleTranscriptSchema = z
  .array(z.object({ author: z.enum(["customer", "assistant"]), text: z.string().trim().min(1).max(2000) }))
  .min(1)
  .max(40)
  .refine((turns) => turns.at(-1)?.author === "customer", { error: "Le dernier message doit être celui de la cliente." });

export type ConsoleTranscript = z.infer<typeof consoleTranscriptSchema>;

export type ConsoleAnswer =
  | {
      status: "answered";
      reply: string;
      language: string;
      intent: string;
      intentLevel: string;
      action: SofiaAction;
      /** The model's reply was blocked by a guard and replaced by a neutral message. */
      replaced: boolean;
      originalReply: string | null;
      violations: string[];
      adjustments: string[];
      searches: Array<{ query: string; hits: number }>;
      /** What she looked up in the agenda. */
      slotLookups: SlotQuery[];
      model: string;
      usedFallback: boolean;
      latencyMs: number;
      /** Free answers left, on the public demo only. */
      trial: DemoTrial | null;
    }
  | { status: "unavailable"; message: string };

const UNAVAILABLE_MESSAGES = {
  not_configured: "SOFIA n'a pas accès à son modèle d'intelligence artificielle : vérifiez la clé API Anthropic du serveur et le crédit du compte (console.anthropic.com, Plans & Billing).",
  unavailable: "Le modèle d'intelligence artificielle ne répond pas en ce moment. Réessayez dans un instant : en conversation réelle, la cliente serait transmise à votre équipe.",
  refusal: "Le modèle a refusé de répondre à ce message. En conversation réelle, la cliente serait transmise à votre équipe.",
  invalid_output: "La réponse du modèle était inexploitable. En conversation réelle, la cliente serait transmise à votre équipe.",
  too_long: "La réponse du modèle était trop longue. En conversation réelle, la cliente serait transmise à votre équipe.",
  too_many_tool_calls: "SOFIA a trop cherché sans répondre. En conversation réelle, la cliente serait transmise à votre équipe.",
} as const;

/** What the customer would read once the slot is checked, without writing the appointment. */
async function previewBooking(ctx: TenantContext, snapshot: KnowledgeSnapshot, turn: SofiaTurn, now: Date): Promise<SofiaTurn> {
  if (turn.action.type !== "booking") return turn;
  const { action } = turn;
  const slot = bookingSlot(action)!;
  if (!(await agendasAnswer(ctx.organization.id))) return { ...turn, ...toTeamRequest(action, turn.language) };
  const outcome = await withTenant(ctx.organization.id, (tx) => checkSofiaSlot(tx, ctx.organization, { serviceSlug: action.serviceSlug, ...slot }, now));
  if (outcome.status === "refused") return { ...turn, ...toTeamRequest(action, turn.language) };
  if (outcome.status === "slot_unavailable") return { ...turn, reply: slotUnavailableReply(turn.language, outcome.days, slot.time), action: { type: "none" } };
  const serviceName = snapshot.services.find((service) => service.slug === action.serviceSlug)?.name ?? action.serviceSlug;
  return { ...turn, reply: bookedReply(turn.language, { firstName: action.firstName, serviceName, ...slot }, { emailConfirmation: false, complement: turn.reply }) };
}

export async function testSofia(ctx: TenantContext, transcript: ConsoleTranscript): Promise<ConsoleAnswer> {
  requirePermission(ctx.can("knowledge:write"), "Seuls les propriétaires et administrateurs peuvent tester SOFIA.");
  const limit = await consumeRateLimit("sofiaTestsByOrganization", ctx.organization.id);
  if (!limit.allowed) {
    throw new AppError("RATE_LIMITED", `Limite de tests atteinte pour aujourd'hui. Réessayez dans ${formatRetryAfter(limit.retryAfterSeconds)}.`);
  }
  const demo = await consumeDemoAiBudget(ctx.organization.id);
  if (demo === "trial_over") {
    throw new AppError("RATE_LIMITED", "Votre essai est terminé : vous avez utilisé toutes vos réponses gratuites de SOFIA.");
  }
  if (demo === "demo_full") {
    throw new AppError("RATE_LIMITED", "La démonstration a atteint sa limite de tests pour aujourd'hui. Réessayez demain.");
  }

  const now = new Date();
  const snapshot = await withTenant(ctx.organization.id, (tx) => loadKnowledgeSnapshot(tx, ctx.organization, now));
  const result = await runSofiaTurn({
    provider: getLlmProvider(),
    snapshot,
    conversation: transcript,
    customer: null,
    channel: "TEST",
    search: databaseKnowledgeSearch(ctx.organization.id),
    agenda: databaseAgenda(ctx.organization, now),
    now,
  });

  if (result.status === "failed") {
    if (result.reason !== "not_configured") {
      await recordEventDetached({
        organizationId: ctx.organization.id,
        type: "AI_ERROR",
        level: "WARN",
        message: `SOFIA test console: ${result.reason}`,
        details: { reason: result.reason, detail: result.detail, mode: "test" },
      });
    }
    return { status: "unavailable", message: UNAVAILABLE_MESSAGES[result.reason] };
  }

  await recordEventDetached({
    organizationId: ctx.organization.id,
    type: "AI_RESPONSE",
    message: `SOFIA test console answered (${result.turn.intent}, action ${result.turn.action.type})`,
    durationMs: result.trace.latencyMs,
    details: { mode: "test", userId: ctx.user.id, model: result.trace.model, usage: result.trace.usage, replaced: result.replaced },
  });

  const turn = await previewBooking(ctx, snapshot, result.turn, now);
  return {
    status: "answered",
    reply: turn.reply,
    language: turn.language,
    intent: turn.intent,
    intentLevel: turn.intentLevel,
    action: turn.action,
    replaced: result.replaced,
    originalReply: result.originalReply,
    violations: result.violations.map(describeViolation),
    adjustments: result.adjustments,
    searches: result.searches,
    slotLookups: result.slotLookups,
    model: result.trace.model,
    usedFallback: result.trace.usedFallback,
    latencyMs: result.trace.latencyMs,
    trial: await readDemoTrial(ctx.organization.id),
  };
}
