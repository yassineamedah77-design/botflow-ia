import { and, asc, eq } from "drizzle-orm";
import { LockIcon } from "lucide-react";
import type { Metadata } from "next";

import { SofiaConsole } from "@/components/knowledge/sofia-console";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buildSofiaSuggestions } from "@/lib/sofia-suggestions";
import { describeAiConfiguration } from "@/server/ai/config";
import { requireTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { businessProfiles, services } from "@/server/db/schema";
import { readDemoTrial } from "@/server/demo/trial";

import { testSofiaAction } from "../actions";

export const metadata: Metadata = { title: "Tester SOFIA · Knowledge Base" };

export default async function KnowledgeTestPage() {
  const ctx = await requireTenant();
  if (!ctx.can("knowledge:write")) {
    return (
      <Alert>
        <LockIcon aria-hidden />
        <AlertTitle>Réservé aux propriétaires et administrateurs</AlertTitle>
        <AlertDescription>Chaque test interroge le modèle d&apos;intelligence artificielle : demandez à un administrateur de votre établissement.</AlertDescription>
      </Alert>
    );
  }

  const { profile, serviceRows } = await withTenant(ctx.organization.id, async (tx) => ({
    profile: (await tx.select({ assistantName: businessProfiles.assistantName }).from(businessProfiles).where(eq(businessProfiles.organizationId, ctx.organization.id)).limit(1))[0],
    serviceRows: await tx
      .select({ slug: services.slug, name: services.name, priceCents: services.priceCents })
      .from(services)
      .where(and(eq(services.organizationId, ctx.organization.id), eq(services.isActive, true)))
      .orderBy(asc(services.sortOrder), asc(services.name)),
  }));
  const ai = describeAiConfiguration();
  const firstPriced = serviceRows.find((service) => service.priceCents !== null) ?? serviceRows[0] ?? null;

  return (
    <SofiaConsole
      assistantName={profile?.assistantName ?? "SOFIA"}
      suggestions={buildSofiaSuggestions({
        serviceName: firstPriced?.name ?? null,
        defaultLanguage: ctx.organization.defaultLanguage,
        allowedLanguages: ctx.organization.allowedLanguages,
      })}
      serviceNames={Object.fromEntries(serviceRows.map((service) => [service.slug, service.name]))}
      available={ai.configured}
      simulated={ai.provider === "scripted"}
      trial={await readDemoTrial(ctx.organization.id)}
      send={testSofiaAction}
    />
  );
}
