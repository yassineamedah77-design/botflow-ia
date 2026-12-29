import type { Metadata } from "next";

import type { MessageLanguage } from "@/server/automations/messages";
import { findUnsubscribeTarget } from "@/server/automations/unsubscribe";

import { UnsubscribeForm, type UnsubscribeCopy } from "./unsubscribe-form";

export const metadata: Metadata = { title: "Désinscription", referrer: "no-referrer", robots: { index: false } };

const COPY: Record<MessageLanguage, (org: string) => UnsubscribeCopy> = {
  fr: (org) => ({
    title: "Ne plus recevoir de messages ?",
    text: `${org} ne vous enverra plus d'offres ni de relances. Vous continuerez à recevoir les confirmations et rappels de vos propres rendez-vous.`,
    button: "Me désinscrire",
    done: "C'est fait",
    doneText: `Vous ne recevrez plus d'offres ni de relances de ${org}.`,
    failed: "La désinscription n'a pas abouti. Réessayez dans un instant.",
  }),
  pt: (org) => ({
    title: "Deixar de receber mensagens?",
    text: `${org} deixará de lhe enviar ofertas e mensagens de seguimento. Continuará a receber as confirmações e os lembretes das suas próprias marcações.`,
    button: "Cancelar a subscrição",
    done: "Está feito",
    doneText: `Não voltará a receber ofertas nem mensagens de seguimento de ${org}.`,
    failed: "Não foi possível cancelar a subscrição. Tente novamente dentro de instantes.",
  }),
  en: (org) => ({
    title: "Stop receiving messages?",
    text: `${org} will no longer send you offers or follow-ups. You will still receive confirmations and reminders for your own appointments.`,
    button: "Unsubscribe",
    done: "All done",
    doneText: `You will no longer receive offers or follow-ups from ${org}.`,
    failed: "We could not unsubscribe you. Please try again in a moment.",
  }),
};

export default async function UnsubscribePage(props: PageProps<"/desinscription">) {
  const { token } = await props.searchParams;
  const target = await findUnsubscribeTarget(token);
  return (
    <main lang={target?.language ?? "fr"} className="flex min-h-dvh items-center justify-center bg-background px-5 py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8">
        {target ? (
          <UnsubscribeForm token={token as string} copy={COPY[target.language](target.establishment)} alreadyDone={target.alreadyDone} />
        ) : (
          <>
            <h1 className="text-2xl font-semibold">Lien incomplet</h1>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Ouvrez à nouveau le lien reçu par email, ou répondez directement à l&apos;email pour demander à ne plus être contactée.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
