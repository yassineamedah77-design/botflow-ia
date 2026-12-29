import { and, asc, eq } from "drizzle-orm";
import { ArrowRightIcon, ClockIcon, MapPinIcon, PhoneIcon, SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ConversationPreview } from "@/components/brand/conversation-preview";
import { WidgetPreview } from "@/components/channels/widget-preview";
import { buttonVariants } from "@/components/ui/button";
import { formatDuration } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { describePrice, formatClockTime, WEEKDAYS } from "@/lib/pricing";
import { getCurrentTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { businessHours, businessProfiles, services } from "@/server/db/schema";
import { findPreparedDemo } from "@/server/demo/prepared";
import { isDemoMode } from "@/server/demo/sandbox";
import { readDemoTrial } from "@/server/demo/trial";

export const metadata: Metadata = { title: "Maison Éclat — Institut de beauté (démo)" };

const PROMPTS = [
  "Combien coûte un Hydrafacial ?",
  "Je voudrais un rendez-vous samedi matin",
  "J'ai des rougeurs depuis mon peeling, c'est normal ?",
  "Vous êtes un robot ?",
];

/**
 * The demo establishment's own website, as its clients see it, with the real
 * widget installed. Everything shown comes from the establishment's data.
 */
export default async function DemoInstitutePage() {
  if (!isDemoMode()) redirect("/login");
  const ctx = await getCurrentTenant();
  if (!ctx?.organization.isDemo) redirect("/demo");
  const organizationId = ctx.organization.id;
  // A prepared clinic has its own website, with its own city and treatments: never dressed as Maison Éclat.
  if (await findPreparedDemo(ctx.organization.slug)) redirect(`/d/${ctx.organization.slug}`);

  const { profile, catalog, hours } = await withTenant(organizationId, async (tx) => ({
    profile: (await tx.select().from(businessProfiles).where(eq(businessProfiles.organizationId, organizationId)).limit(1))[0],
    catalog: await tx
      .select()
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.isActive, true)))
      .orderBy(asc(services.sortOrder))
      .limit(9),
    hours: await tx.select().from(businessHours).where(eq(businessHours.organizationId, organizationId)).orderBy(asc(businessHours.dayOfWeek), asc(businessHours.opensAt)),
  }));
  const assistant = profile?.assistantName ?? "SOFIA";
  const trial = await readDemoTrial(organizationId);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="sticky top-0 z-10 border-b border-border bg-muted">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="flex items-start gap-2 sm:items-center">
            <SparklesIcon className="mt-0.5 size-4 shrink-0 text-sofia sm:mt-0" aria-hidden />
            <span>
              <strong className="font-medium">Démo SOFIA.</strong> Vous êtes une visiteuse du site de {ctx.organization.name}. Écrivez à{" "}
              {assistant} en bas à droite.
            </span>
          </p>
          <Link href="/dashboard" className={buttonVariants({ size: "sm", className: "self-start sm:self-auto" })}>
            Ouvrir le tableau de bord
            <ArrowRightIcon aria-hidden />
          </Link>
        </div>
      </div>

      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
        <p className="font-heading text-xl font-semibold tracking-tight">{ctx.organization.name}</p>
        <nav className="hidden gap-6 text-sm text-muted-foreground sm:flex" aria-label="Site de l'institut">
          <a href="#soins">Soins</a>
          <a href="#horaires">Horaires</a>
          <a href="#contact">Contact</a>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-8 pb-16 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:pt-14">
          <div className="motion-rise">
            <p className="text-[0.9375rem] text-muted-foreground">Institut de beauté · Paris 4e</p>
            <h1 className="mt-4 font-heading text-4xl leading-[1.04] font-semibold tracking-[-0.04em] text-balance sm:text-[3.5rem]">
              Révélez l&apos;éclat naturel de votre peau.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">
              Soins du visage, épilation laser, soins du corps et médecine esthétique, au cœur du Marais. Une question, un
              rendez-vous ? Notre assistante vous répond à toute heure.
            </p>
            <div className="mt-8 rounded-xl bg-muted p-5">
              <p className="text-sm font-semibold">Essayez par exemple :</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {PROMPTS.map((prompt) => (
                  <li key={prompt} className="rounded-full border border-border bg-white px-3 py-1.5 text-sm text-foreground">
                    « {prompt} »
                  </li>
                ))}
              </ul>
              {trial ? (
                <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted-foreground">
                  Votre essai gratuit comprend {trial.limit} réponses de {assistant}. Le compteur s&apos;affiche en haut de la conversation.
                </p>
              ) : null}
            </div>
          </div>
          <div className="motion-rise relative flex min-h-[30rem] items-center overflow-hidden rounded-2xl bg-wine p-6 sm:p-9" style={{ animationDelay: "120ms" }}>
            <div className="relative w-full">
              <ConversationPreview
                caption="Exemple de conversation"
                messages={[
                  { from: "client", text: "Bonjour, combien coûte un Hydrafacial ?" },
                  { from: "sofia", text: "L'Hydrafacial Signature est à 180 € pour 1 heure. Souhaitez-vous prendre rendez-vous ?" },
                  { from: "client", text: "Oui, samedi matin si possible" },
                  { from: "sofia", text: "Samedi matin, je peux vous proposer 10 h ou 11 h 30. Lequel préférez-vous ?" },
                  { from: "client", text: "10 h, parfait. Julie Martin, 06 39 98 12 34" },
                  { from: "sofia", text: "C'est réservé, Julie : Hydrafacial Signature, samedi à 10 h." },
                ]}
                outcome="Rendez-vous inscrit dans l'agenda"
              />
            </div>
          </div>
        </section>

        <section id="soins" className="border-t border-border bg-canvas">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="font-heading text-3xl font-semibold tracking-tight">Nos soins</h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.map((service) => (
                <li key={service.id} className="flex flex-col rounded-xl border border-border bg-card p-5">
                  <p className="text-[0.8125rem] text-muted-foreground">{service.category}</p>
                  <p className="mt-1.5 font-semibold">{service.name}</p>
                  {service.description ? <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{service.description}</p> : null}
                  <p className="mt-4 text-sm font-medium tabular-nums">
                    {describePrice(service.priceType, service.priceCents).label}
                    {service.durationMinutes ? <span className="font-normal text-muted-foreground"> · {formatDuration(service.durationMinutes)}</span> : null}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-8 md:grid-cols-2">
          <div id="horaires">
            <h2 className="flex items-center gap-2 font-heading text-2xl font-semibold tracking-tight">
              <ClockIcon className="size-5 text-sofia-strong" aria-hidden />
              Horaires
            </h2>
            <dl className="mt-5 grid gap-2 text-sm">
              {WEEKDAYS.map((day, index) => {
                const ranges = hours.filter((range) => range.dayOfWeek === index + 1);
                return (
                  <div key={day} className="flex justify-between gap-4 border-b border-border pb-2">
                    <dt>{day}</dt>
                    <dd className="text-muted-foreground">
                      {ranges.length ? ranges.map((range) => `${formatClockTime(range.opensAt)} – ${formatClockTime(range.closesAt)}`).join(", ") : "Fermé"}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
          <div id="contact">
            <h2 className="font-heading text-2xl font-semibold tracking-tight">Nous trouver</h2>
            <ul className="mt-5 grid gap-3 text-sm text-foreground">
              <li className="flex gap-2">
                <MapPinIcon className="size-4 shrink-0 text-sofia-strong" aria-hidden />
                {[profile?.addressLine, [profile?.postalCode, profile?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
              </li>
              {profile?.phone ? (
                <li className="flex gap-2">
                  <PhoneIcon className="size-4 shrink-0 text-sofia-strong" aria-hidden />
                  {formatPhone(profile.phone)}
                </li>
              ) : null}
            </ul>
            {profile?.importantInfo ? <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{profile.importantInfo}</p> : null}
          </div>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-8 text-center text-xs text-muted-foreground">
        Site fictif de démonstration · {ctx.organization.name} n&apos;existe pas · Assistante propulsée par SOFIA
      </footer>

      <WidgetPreview publicId={ctx.organization.widgetPublicId} />
    </div>
  );
}
