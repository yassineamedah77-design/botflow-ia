import { ArrowRightIcon, FlaskConicalIcon, MailIcon, RefreshCcwIcon, TriangleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { AutomationCard } from "@/components/automations/automation-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OutreachType } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import { requireTenant } from "@/server/auth/dal";
import { withTenant } from "@/server/db/context";
import { getAutomationsOverview, type AutomationsOverview } from "@/server/services/automations";

export const metadata: Metadata = { title: "Automatisations" };

const TYPE_LABELS: Record<OutreachType, string> = {
  APPOINTMENT_CONFIRMATION: "Confirmation",
  APPOINTMENT_REMINDER: "Rappel",
  NO_SHOW_RECOVERY: "Relance après absence",
  LEAD_RECOVERY: "Relance d'une demande",
  REACTIVATION: "Campagne",
};

const STATUS: Record<AutomationsOverview["recent"][number]["status"], { label: string; variant: "success" | "muted" | "destructive" | "info" }> = {
  SENT: { label: "Envoyé", variant: "success" },
  SCHEDULED: { label: "Prévu", variant: "info" },
  PROCESSING: { label: "En cours", variant: "info" },
  SKIPPED: { label: "Non envoyé", variant: "muted" },
  CANCELLED: { label: "Annulé", variant: "muted" },
  FAILED: { label: "Échec", variant: "destructive" },
};

export default async function AutomationsPage() {
  const ctx = await requireTenant();
  const overview = await withTenant(ctx.organization.id, (tx) => getAutomationsOverview(tx, ctx.organization.id));
  const canManage = ctx.can("automations:manage");

  return (
    <>
      <PageHeader title="Automatisations" description="Les emails que SOFIA envoie à votre place, au bon moment et au nom de votre établissement. Activez ce qui vous est utile." />

      <div className="grid gap-8">
        {ctx.organization.isDemo ? (
          <Alert variant="sofia">
            <FlaskConicalIcon aria-hidden />
            <AlertTitle>Vous êtes dans la démonstration</AlertTitle>
            <AlertDescription>
              Tout fonctionne comme en vrai, mais aucun email ne part : les clientes sont fictives. Prenez un rendez-vous pour une
              cliente qui a une adresse email, puis revenez ici : sa confirmation apparaît dans les derniers messages.
            </AlertDescription>
          </Alert>
        ) : !overview.canSend ? (
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>Il manque un moyen de vous joindre</AlertTitle>
            <AlertDescription>
              Vos clientes doivent pouvoir répondre.{" "}
              <Link href="/knowledge" className="font-medium underline underline-offset-4">
                Ajoutez l&apos;email ou le téléphone de l&apos;établissement
              </Link>{" "}
              pour activer les envois.
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-2">
          {overview.automations.map((automation, index) => (
            <AutomationCard
              key={automation.type}
              index={index}
              type={automation.type}
              isEnabled={automation.isEnabled}
              delays={automation.delays}
              sent={automation.sent}
              failed={automation.failed}
              preview={automation.preview}
              sender={ctx.organization.name}
              canManage={canManage}
            />
          ))}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Card>
            <CardHeader>
              <CardTitle>Derniers messages</CardTitle>
              <CardDescription>Ce qui est parti, ce qui est prévu, et pourquoi un message a été retenu.</CardDescription>
            </CardHeader>
            <CardContent>
              {overview.recent.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun message pour l&apos;instant. Le premier apparaîtra ici.</p>
              ) : (
                <ul className="divide-y divide-border" data-testid="recent-messages">
                  {overview.recent.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-4 py-3 text-sm first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <Link href={`/leads/${item.leadId}`} className="font-medium hover:underline">
                          {item.name}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {TYPE_LABELS[item.type]} · {formatDateTime(item.at, { timeZone: ctx.organization.timezone })}
                          {item.reason && item.status !== "SENT" ? ` · ${item.reason}` : ""}
                        </p>
                      </div>
                      <Badge variant={STATUS[item.status].variant}>{STATUS[item.status].label}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MailIcon className="size-4 text-muted-foreground" aria-hidden />
                  Qui reçoit ces emails
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm leading-relaxed text-muted-foreground">
                <p>
                  <span className="font-medium text-foreground tabular">
                    {overview.contactsWithEmail.toLocaleString("fr-FR")} sur {overview.contacts.toLocaleString("fr-FR")}
                  </span>{" "}
                  de vos contacts ont une adresse email. Sans adresse, rien ne part.
                </p>
                <p>
                  Les réponses arrivent {overview.replyTo ? <>à <span className="font-medium break-all text-foreground">{overview.replyTo}</span></> : "par téléphone : ajoutez un email à la fiche de l'établissement pour les recevoir par écrit"}.
                </p>
                <p>Les relances partent entre 9 h et 20 h, avec un lien de désinscription. Une personne qui se désinscrit n&apos;est plus jamais relancée.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <RefreshCcwIcon className="size-4 text-muted-foreground" aria-hidden />
                  Clientes inactives
                </CardTitle>
                <CardDescription>Pour écrire aux clientes que vous n&apos;avez plus vues depuis des mois, lancez une campagne.</CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" asChild>
                  <Link href="/reactivation">
                    Ouvrir la réactivation
                    <ArrowRightIcon aria-hidden />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
