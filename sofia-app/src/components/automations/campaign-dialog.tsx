"use client";

import { MegaphoneIcon, SendIcon } from "lucide-react";
import { cn } from "cn";
import { useActionState, useEffect, useEffectEvent, useState, useTransition } from "react";
import { toast } from "sonner";

import { launchCampaignAction, sendCampaignTestAction, stopCampaignAction } from "@/app/(app)/automations/actions";
import { FormField } from "@/components/forms/form-field";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CAMPAIGN_MAX_RECIPIENTS, FIRST_NAME_TOKEN, type CampaignSegment } from "@/lib/automations";
import { fieldError, idleState } from "@/lib/forms/action-state";

type Audience = Record<CampaignSegment, { consenting: number; withClients: number }>;

interface Props {
  days: number;
  audience: Audience;
  establishment: string;
  language: "fr" | "pt" | "en";
  isDemo: boolean;
}

const SEGMENTS: Array<{ key: CampaignSegment; label: string; text: string }> = [
  { key: "never_returned", label: "Jamais revenues", text: "Venues une seule fois" },
  { key: "lost", label: "Clientes perdues", text: "Venues plusieurs fois" },
];

/** First draft of the message, in the language of the establishment's clients. */
const DRAFTS: Record<Props["language"], (org: string) => { subject: string; message: string }> = {
  fr: (org) => ({
    subject: `Des nouvelles de ${org}`,
    message: `Bonjour ${FIRST_NAME_TOKEN},\n\nVotre dernière visite chez ${org} remonte à quelque temps déjà, et nous serions heureux de vous retrouver.\n\nEnvie de prendre un moment pour vous ? Répondez simplement à cet email et nous vous proposerons un créneau.\n\nÀ bientôt,\nL'équipe ${org}`,
  }),
  pt: (org) => ({
    subject: `Novidades da ${org}`,
    message: `Olá ${FIRST_NAME_TOKEN},\n\nJá passou algum tempo desde a sua última visita à ${org} e gostaríamos muito de voltar a contar consigo.\n\nQue tal um momento só para si? Responda a este email e propomos-lhe um horário.\n\nAté breve,\nA equipa ${org}`,
  }),
  en: (org) => ({
    subject: `News from ${org}`,
    message: `Hello ${FIRST_NAME_TOKEN},\n\nIt has been a while since your last visit to ${org}, and we would love to see you again.\n\nTime for a moment to yourself? Simply reply to this email and we will suggest a time.\n\nSee you soon,\nThe ${org} team`,
  }),
};

export function CampaignDialog(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <MegaphoneIcon aria-hidden />
          Nouvelle campagne
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouvelle campagne par email</DialogTitle>
          <DialogDescription>
            Clientes sans visite depuis {props.days} jours. {props.isDemo ? "Dans la démo, l'envoi est simulé : aucun email ne part." : "Les réponses arrivent dans la boîte email de votre établissement."}
          </DialogDescription>
        </DialogHeader>
        <CampaignForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CampaignForm({ days, audience, establishment, language, isDemo, onDone }: Props & { onDone: () => void }) {
  const [state, action] = useActionState(launchCampaignAction, idleState);
  const draft = DRAFTS[language](establishment);
  const [segment, setSegment] = useState<CampaignSegment>(audience.lost.withClients > 0 ? "lost" : "never_returned");
  const [includeClients, setIncludeClients] = useState(false);
  const [name, setName] = useState(`Réactivation ${days} jours`);
  const [subject, setSubject] = useState(draft.subject);
  const [message, setMessage] = useState(draft.message);
  const [testing, startTest] = useTransition();
  const size = (key: CampaignSegment) => Math.min(CAMPAIGN_MAX_RECIPIENTS, includeClients ? audience[key].withClients : audience[key].consenting);
  const recipients = size(segment);

  // Once per answer: the parent re-rendering must not announce it again.
  const succeeded = useEffectEvent((message: string | undefined) => {
    toast.success(message ?? "Campagne lancée.");
    onDone();
  });
  useEffect(() => {
    if (state.status === "success") succeeded(state.message);
  }, [state]);

  function test() {
    startTest(async () => {
      const result = await sendCampaignTestAction({ subject, message });
      if (result.status === "success") toast.success(result.message);
      if (result.status === "error") toast.error(result.message);
    });
  }

  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="days" value={days} />
      <input type="hidden" name="segment" value={segment} />
      {includeClients ? <input type="hidden" name="includeClients" value="on" /> : null}
      <FormMessage state={state.status === "error" ? state : idleState} />

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">À qui écrire</legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="À qui écrire">
          {SEGMENTS.map((option) => (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={segment === option.key}
              onClick={() => setSegment(option.key)}
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                segment === option.key ? "border-primary bg-muted/50" : "border-border hover:bg-muted/30",
              )}
            >
              <span>
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="text-xs text-muted-foreground">{option.text}</span>
              </span>
              <span className="font-heading text-2xl font-semibold tabular">{size(option.key)}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex items-start gap-3 text-sm leading-relaxed">
        <Checkbox checked={includeClients} onCheckedChange={(checked) => setIncludeClients(checked === true)} className="mt-1" />
        <span>
          Écrire aussi aux clientes dont l&apos;accord n&apos;est pas renseigné
          <span className="block text-[0.8125rem] text-muted-foreground">
            La loi l&apos;autorise pour des soins semblables à ceux déjà achetés chez vous, si elles ont été informées de cet usage en vous donnant leur
            adresse. Dans le doute, laissez décoché.
          </span>
        </span>
      </label>

      <FormField id="campaign-name" label="Nom de la campagne" hint="Pour vous y retrouver. Vos clientes ne le voient pas." error={fieldError(state, "name")}>
        {(field) => <Input {...field} name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />}
      </FormField>
      <FormField id="campaign-subject" label="Objet de l'email" error={fieldError(state, "subject")}>
        {(field) => <Input {...field} name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={120} required />}
      </FormField>
      <FormField
        id="campaign-message"
        label="Message"
        hint={`${FIRST_NAME_TOKEN} est remplacé par le prénom de chaque cliente. Le lien de désinscription est ajouté tout seul.`}
        error={fieldError(state, "message")}
      >
        {(field) => <Textarea {...field} name="message" value={message} onChange={(event) => setMessage(event.target.value)} rows={9} maxLength={3000} required />}
      </FormField>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {isDemo ? (
          <span />
        ) : (
          <Button type="button" variant="ghost" onClick={test} disabled={testing}>
            M&apos;envoyer un test
          </Button>
        )}
        <SubmitButton disabled={recipients === 0} pendingLabel="Lancement…">
          <SendIcon aria-hidden />
          {recipients === 0 ? "Personne à contacter" : `Envoyer à ${recipients} personne${recipients > 1 ? "s" : ""}`}
        </SubmitButton>
      </div>
    </form>
  );
}

export function StopCampaignButton({ campaignId }: { campaignId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await stopCampaignAction(campaignId);
          if (result.status === "success") toast.success(result.message);
          if (result.status === "error") toast.error(result.message);
        })
      }
    >
      Arrêter
    </Button>
  );
}
