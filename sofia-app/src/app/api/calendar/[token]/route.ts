import type { NextRequest } from "next/server";

import { readFeed } from "@/server/calendars/outgoing";

/**
 * GET /api/calendar/<token>.ics — the establishment's appointments, or one
 * person's (/<token>.<practitioner>.ics), for the agendas that subscribe to
 * them. The secret address is the only key: it is
 * created, replaced and removed in the settings.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/calendar/[token]">) {
  const { token } = await ctx.params;
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  const file = await readFeed(token);
  if (!file) return new Response(null, { status: 404, headers });
  return new Response(file, { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="sofia.ics"' } });
}
