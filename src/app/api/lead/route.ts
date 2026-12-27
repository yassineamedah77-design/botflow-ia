import { NextResponse } from "next/server";

/**
 * Lead intake — secondary conversion path (primary = Calendly).
 *
 * Every request goes to the agency inbox by email, through FormSubmit (needs a
 * one-time activation click on the first submission).
 * Every lead is also logged so Vercel function logs keep a trace.
 */

const INBOX = "contact.botflow@gmail.com";
/** Always the public site, so one activation covers every deployment. */
const SITE = "https://www.botflow-ia.fr";

type Lead = {
  name?: string;
  email?: string;
  establishment?: string;
  practitioners?: string;
  topic?: string;
  message?: string;
  company_website?: string; // honeypot
};

export async function POST(req: Request) {
  let body: Lead;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  // Honeypot filled → pretend success, drop silently.
  if (body.company_website) return NextResponse.json({ ok: true });

  const { name, email, establishment, practitioners, topic, message } = body;
  if (!name || !email || !message) {
    return NextResponse.json({ ok: false, error: "missing fields" }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ ok: false, error: "invalid email" }, { status: 400 });
  }

  const lead = {
    name: String(name).slice(0, 200),
    email: String(email).slice(0, 200),
    establishment: String(establishment ?? "").slice(0, 200),
    practitioners: String(practitioners ?? "").slice(0, 50),
    topic: String(topic ?? "").slice(0, 200),
    message: String(message).slice(0, 3000),
    source: "landing-botflow-ia",
    receivedAt: new Date().toISOString(),
  };

  console.log("[lead]", JSON.stringify(lead));

  if (await viaEmail(lead)) return NextResponse.json({ ok: true });
  // The lead is in the function logs; the UI shows the direct-email fallback.
  return NextResponse.json({ ok: false, error: "delivery failed" }, { status: 502 });
}

type StoredLead = Record<"name" | "email" | "establishment" | "practitioners" | "topic" | "message" | "source" | "receivedAt", string>;

async function viaEmail(lead: StoredLead): Promise<boolean> {
  try {
    const res = await fetch(`https://formsubmit.co/ajax/${INBOX}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        // A server call sends neither by default; FormSubmit identifies the form by its site.
        Origin: SITE,
        Referer: `${SITE}/`,
      },
      body: JSON.stringify({
        _subject: `Nouveau lead BotFlow IA — ${lead.establishment || lead.topic || lead.name}`,
        _replyto: lead.email,
        ...lead,
      }),
      signal: AbortSignal.timeout(8000),
    });
    // FormSubmit answers 200 with success "false" while the inbox is not activated.
    const reply = (await res.json().catch(() => ({}))) as { success?: string | boolean; message?: string };
    if (!res.ok || String(reply.success) !== "true") throw new Error(`formsubmit ${res.status} ${reply.message ?? ""}`);
    return true;
  } catch (err) {
    console.error("[lead] email failed", err);
    return false;
  }
}
