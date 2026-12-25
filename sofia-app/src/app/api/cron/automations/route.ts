import { NextResponse, type NextRequest } from "next/server";

import { runAllAutomations } from "@/server/automations/engine";
import { env } from "@/server/env";
import { logger } from "@/server/observability/logger";
import { constantTimeEqual } from "@/server/security/crypto";

/**
 * GET /api/cron/automations — sends the automatic emails that are due, for
 * every establishment. Called by Vercel Cron (vercel.json) or any scheduler
 * with `Authorization: Bearer $CRON_SECRET`. Closed without that variable.
 */
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const secret = env().CRON_SECRET;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !constantTimeEqual(token, secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const result = await runAllAutomations();
  logger.info("Automation cron pass", { ...result });
  return NextResponse.json(result, { headers });
}
