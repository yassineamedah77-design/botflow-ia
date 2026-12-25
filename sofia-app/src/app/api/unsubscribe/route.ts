import type { NextRequest } from "next/server";

import { unsubscribe } from "@/server/automations/unsubscribe";

/**
 * POST /api/unsubscribe?token=… — the "Unsubscribe" button that Gmail, Apple
 * Mail and others show next to the sender (RFC 8058). GET does nothing on
 * purpose: mail scanners open every link.
 */
export async function POST(request: NextRequest) {
  const target = await unsubscribe(request.nextUrl.searchParams.get("token"), "email_one_click");
  return new Response(null, { status: target ? 200 : 404, headers: { "Cache-Control": "no-store" } });
}
