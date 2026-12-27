import { cn } from "cn";
import { and, asc, eq } from "drizzle-orm";
import { ClockIcon, MapPinIcon, PhoneIcon, SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ConversationPreview, type PreviewMessage } from "@/components/brand/conversation-preview";
import { WidgetPreview } from "@/components/channels/widget-preview";
import { DEMO_CLINIC_DAILY_REPLIES } from "@/lib/demo";
import { formatCurrency, formatDuration } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { formatClockTime } from "@/lib/pricing";
import { withTenant } from "@/server/db/context";
import { businessHours, businessProfiles, organizations, services } from "@/server/db/schema";
import { findPreparedDemo } from "@/server/demo/prepared";

/*
 * The public page of a prepared prospect clinic (demo deployment): what its
 * manager opens on her phone during the call, with the real widget, in her
 * language. Everything shown comes from what was entered for the clinic.
 */

const TEXTS = {
  pt: {
    banner: (name: string, assistant: string) => `Demonstração · ${assistant} é a assistente virtual da ${name}. Escreva-lhe no canto inferior direito.`,
    kicker: (city: string) => `Clínica de estética · ${city}`,
    title: "Cuidamos da sua pele, ao seu ritmo.",
    intro: (assistant: string) => `Uma pergunta, uma marcação? A ${assistant} responde a qualquer hora, com as informações da clínica.`,
    tryTitle: "Experimente perguntar:",
    prompts: ["Quanto custa a limpeza de pele? Têm vaga esta semana?", "Qual é o vosso horário ao sábado?", "Fiz um peeling e tenho vermelhidão, é normal?", "É um robô?"],
    example: "Exemplo de conversa",
    conversation: (service: string, price: string, assistant: string): PreviewMessage[] => [
      { from: "client", text: `Olá! Qual é o preço deste tratamento: ${service}?` },
      { from: "sofia", text: `Olá, sou a ${assistant}, a assistente virtual. ${service}: ${price}. Quer fazer uma marcação?` },
      { from: "client", text: "Sim, quinta-feira ao fim da tarde." },
      { from: "sofia", text: "Na quinta-feira, tenho livre às 17h30 ou às 18h00. Qual prefere?" },
      { from: "client", text: "Às 18h00. Sou a Joana Silva." },
      { from: "sofia", text: `Está marcado, Joana: ${service}, quinta-feira, às 18h00.` },
    ],
    outcome: "Marcação feita na agenda",
    trial: (limit: number, assistant: string) => `Demonstração gratuita: ${limit} respostas da ${assistant} por dia. O contador aparece no topo da conversa.`,
    services: "Tratamentos",
    onConsultation: "Preço indicado em consulta",
    hours: "Horário",
    closed: "Encerrado",
    contact: "Contactos",
    days: ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"],
    footer: "Página de demonstração criada pela BotFlow IA · Assistente SOFIA",
    locale: "pt-PT",
  },
  fr: {
    banner: (name: string, assistant: string) => `Démonstration · ${assistant} est l'assistante virtuelle de ${name}. Écrivez-lui en bas à droite.`,
    kicker: (city: string) => `Institut et clinique esthétique · ${city}`,
    title: "Prenez soin de votre peau, à votre rythme.",
    intro: (assistant: string) => `Une question, un rendez-vous ? ${assistant} vous répond à toute heure, avec les informations de l'établissement.`,
    tryTitle: "Essayez par exemple :",
    prompts: ["Combien coûte un nettoyage de peau ? Vous avez de la place cette semaine ?", "Vous êtes ouverts le samedi ?", "J'ai des rougeurs depuis mon peeling, c'est normal ?", "Vous êtes un robot ?"],
    example: "Exemple de conversation",
    conversation: (service: string, price: string, assistant: string): PreviewMessage[] => [
      { from: "client", text: `Bonjour, quel est le prix de ce soin : ${service} ?` },
      { from: "sofia", text: `Bonjour, je suis ${assistant}, l'assistante virtuelle. ${service} : ${price}. Souhaitez-vous prendre rendez-vous ?` },
      { from: "client", text: "Oui, jeudi en fin de journée." },
      { from: "sofia", text: "Jeudi, il me reste 17 h 30 ou 18 h. Lequel préférez-vous ?" },
      { from: "client", text: "18 h. Julie Martin, 06 39 98 12 34" },
      { from: "sofia", text: `C'est réservé, Julie : ${service}, jeudi à 18 h.` },
    ],
    outcome: "Rendez-vous inscrit dans l'agenda",
    trial: (limit: number, assistant: string) => `Démonstration gratuite : ${limit} réponses de ${assistant} par jour. Le compteur s'affiche en haut de la conversation.`,
    services: "Nos soins",
    onConsultation: "Prix indiqué en consultation",
    hours: "Horaires",
    closed: "Fermé",
    contact: "Contact",
    days: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"],
    footer: "Page de démonstration créée par BotFlow IA · Assistante SOFIA",
    locale: "fr-FR",
  },
} as const;

async function load(slug: string) {
  const demo = await findPreparedDemo(slug);
  if (!demo) return null;
  const organizationId = demo.organizationId;
  return withTenant(organizationId, async (tx) => ({
    demo,
    organization: (await tx.select().from(organizations).where(eq(organizations.id, organizationId)))[0]!,
    profile: (await tx.select().from(businessProfiles).where(eq(businessProfiles.organizationId, organizationId)).limit(1))[0],
    catalog: await tx
      .select()
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.isActive, true)))
      .orderBy(asc(services.sortOrder)),
    hours: await tx
      .select()
      .from(businessHours)
      .where(eq(businessHours.organizationId, organizationId))
      .orderBy(asc(businessHours.dayOfWeek), asc(businessHours.opensAt)),
  }));
}

export async function generateMetadata({ params }: PageProps<"/d/[slug]">): Promise<Metadata> {
  const demo = await findPreparedDemo((await params).slug);
  return { title: demo ? demo.name : "Démonstration", robots: { index: false } };
}

export default async function PreparedClinicPage({ params }: PageProps<"/d/[slug]">) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { organization, profile, catalog, hours } = data;
  const t = organization.defaultLanguage === "fr" ? TEXTS.fr : TEXTS.pt;
  const assistant = profile?.assistantName ?? "Sofia";
  const city = profile?.city ?? "";
  // The example only quotes a price the clinic publishes.
  const priced = catalog.find((service) => service.priceCents !== null && service.priceType !== "ON_CONSULTATION");
  const address = [profile?.addressLine, [profile?.postalCode, profile?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <div lang={organization.defaultLanguage} className="min-h-dvh bg-background text-foreground">
      <div className="sticky top-0 z-10 border-b border-border bg-muted">
        <p className="mx-auto flex max-w-6xl items-start gap-2 px-4 py-2.5 text-sm sm:items-center sm:px-8">
          <SparklesIcon className="mt-0.5 size-4 shrink-0 text-sofia sm:mt-0" aria-hidden />
          {t.banner(organization.name, assistant)}
        </p>
      </div>

      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
        <p className="font-heading text-xl font-semibold tracking-tight">{organization.name}</p>
        {profile?.phone ? <p className="hidden text-sm text-muted-foreground sm:block">{formatPhone(profile.phone)}</p> : null}
      </header>

      <main>
        <section className={cn("mx-auto max-w-6xl px-4 pt-6 pb-14 sm:px-8 lg:pt-12", priced && "grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center")}>
          <div className="motion-rise">
            <p className="text-[0.9375rem] text-muted-foreground">{t.kicker(city)}</p>
            <h1 className="mt-4 max-w-3xl font-heading text-4xl leading-[1.04] font-semibold tracking-[-0.04em] text-balance sm:text-[3.5rem]">{t.title}</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">{t.intro(assistant)}</p>
            <div className="mt-8 max-w-2xl rounded-xl bg-muted p-5">
              <p className="text-sm font-semibold">{t.tryTitle}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {t.prompts.map((prompt) => (
                  <li key={prompt} className="rounded-full border border-border bg-white px-3 py-1.5 text-sm text-foreground">
                    « {prompt} »
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted-foreground">{t.trial(DEMO_CLINIC_DAILY_REPLIES, assistant)}</p>
            </div>
          </div>
          {priced ? (
            <div
              className="motion-rise relative flex min-h-[28rem] items-center overflow-hidden rounded-2xl bg-wine p-5 sm:p-8"
              style={{ animationDelay: "120ms" }}
            >
              <div className="relative w-full">
                <ConversationPreview
                  caption={t.example}
                  messages={t.conversation(priced.name, formatCurrency(priced.priceCents!, organization.currency, t.locale), assistant)}
                  outcome={t.outcome}
                />
              </div>
            </div>
          ) : null}
        </section>

        <section className="border-t border-border bg-canvas">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
            <h2 className="font-heading text-3xl font-semibold tracking-tight">{t.services}</h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.map((service) => (
                <li key={service.id} className="flex flex-col rounded-xl border border-border bg-card p-5">
                  <p className="font-semibold">{service.name}</p>
                  <p className="mt-3 text-sm font-medium tabular-nums">
                    {service.priceCents !== null && service.priceType !== "ON_CONSULTATION"
                      ? formatCurrency(service.priceCents, organization.currency, t.locale)
                      : t.onConsultation}
                    {service.durationMinutes ? <span className="font-normal text-muted-foreground"> · {formatDuration(service.durationMinutes)}</span> : null}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-8 md:grid-cols-2">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-2xl font-semibold tracking-tight">
              <ClockIcon className="size-5 text-sofia-strong" aria-hidden />
              {t.hours}
            </h2>
            <dl className="mt-5 grid gap-2 text-sm">
              {t.days.map((day, index) => {
                const ranges = hours.filter((range) => range.dayOfWeek === index + 1);
                return (
                  <div key={day} className="flex justify-between gap-4 border-b border-border pb-2">
                    <dt>{day}</dt>
                    <dd className="text-muted-foreground">
                      {ranges.length ? ranges.map((range) => `${formatClockTime(range.opensAt)} – ${formatClockTime(range.closesAt)}`).join(", ") : t.closed}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
          <div>
            <h2 className="font-heading text-2xl font-semibold tracking-tight">{t.contact}</h2>
            <ul className="mt-5 grid gap-3 text-sm text-foreground">
              {address ? (
                <li className="flex gap-2">
                  <MapPinIcon className="size-4 shrink-0 text-sofia-strong" aria-hidden />
                  {address}
                </li>
              ) : null}
              {profile?.phone ? (
                <li className="flex gap-2">
                  <PhoneIcon className="size-4 shrink-0 text-sofia-strong" aria-hidden />
                  {formatPhone(profile.phone)}
                </li>
              ) : null}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-8 pb-28 text-center text-xs text-muted-foreground">{t.footer}</footer>

      <WidgetPreview publicId={organization.widgetPublicId} />
    </div>
  );
}
