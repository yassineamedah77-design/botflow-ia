"use client";

import { LinkIcon, MailIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { setCalendarFeedAction, setCalendarInvitesAction } from "@/app/(app)/settings/calendars/actions";
import { CopyButton } from "@/components/channels/copy-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ActionState } from "@/lib/forms/action-state";

const NOBODY = "nobody";
const EVERYONE = "everyone";

/** The other direction: the platform's appointments in the agenda the team really looks at. */
export function OutgoingCalendars({
  feedUrl,
  feedReadLabel,
  inviteUserId,
  members,
  team,
  canEdit,
  demo,
}: {
  feedUrl: string | null;
  feedReadLabel: string | null;
  inviteUserId: string | null;
  members: Array<{ id: string; name: string; email: string }>;
  team: Array<{ id: string; name: string }>;
  canEdit: boolean;
  demo: boolean;
}) {
  const inviteId = useId();
  const [pending, startTransition] = useTransition();
  const feedId = useId();
  const [whose, setWhose] = useState(EVERYONE);
  const person = team.find((candidate) => candidate.id === whose);
  // One person's agenda only needs hers: the others' would block her hours.
  const address = feedUrl && person ? feedUrl.replace(/\.ics$/, `.${person.id}.ics`) : feedUrl;
  const editable = canEdit && !demo;
  const run = (task: () => Promise<ActionState>) =>
    startTransition(async () => {
      const result = await task();
      if (result.status === "error") toast.error(result.message);
      if (result.status === "success") toast.success(result.message);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Les rendez-vous de SOFIA dans votre agenda</CardTitle>
        <CardDescription className="mt-1 max-w-xl">Pour voir au même endroit ceux que vous notez et ceux que SOFIA prend. Choisissez l&apos;un, l&apos;autre, ou les deux.</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <MailIcon className="size-4 text-muted-foreground" aria-hidden />
            Par email, tout de suite
          </h3>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            À chaque rendez-vous pris, déplacé ou annulé, la personne choisie reçoit une invitation. Elle répond « Oui », et l&apos;heure se bloque dans son
            agenda Google, Outlook ou Apple.
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:max-w-md">
            <label htmlFor={inviteId} className="text-sm font-medium">
              Qui reçoit les invitations ?
            </label>
            <Select value={inviteUserId ?? NOBODY} onValueChange={(value) => run(() => setCalendarInvitesAction(value === NOBODY ? null : value))} disabled={!editable || pending}>
              <SelectTrigger id={inviteId} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>Personne</SelectItem>
                {members.map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name} ({member.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">Seules les personnes de votre équipe dont l&apos;adresse est confirmée apparaissent ici.</p>
          </div>
        </section>

        <section className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-border pt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <LinkIcon className="size-4 text-muted-foreground" aria-hidden />
            Par un lien, pour Fresha, Treatwell et les autres
          </h3>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Collez ce lien dans votre logiciel, là où il propose d&apos;importer un agenda « par lien » ou « iCal ». Chaque logiciel le relit à son
            rythme, parfois après plusieurs heures chez Google : pour lui, préférez l&apos;email.
          </p>
          {address ? (
            <>
              {team.length > 1 ? (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:max-w-md">
                  <label htmlFor={feedId} className="text-sm font-medium">
                    Quels rendez-vous ?
                  </label>
                  <Select value={person?.id ?? EVERYONE} onValueChange={setWhose}>
                    <SelectTrigger id={feedId} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={EVERYONE}>Ceux de toute l&apos;équipe</SelectItem>
                      {team.map((candidate) => (
                        <SelectItem key={candidate.id} value={candidate.id}>
                          Ceux de {candidate.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">Une personne a son propre agenda ? Donnez-lui son lien : les rendez-vous des autres ne bloqueront pas ses heures.</p>
                </div>
              ) : null}
              <pre className="rounded-xl bg-muted p-4 font-mono text-[0.8125rem] leading-relaxed break-all whitespace-pre-wrap">
                <code data-testid="calendar-feed">{address}</code>
              </pre>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={address} done="Lien copié." variant="outline" size="sm">
                  Copier le lien
                </CopyButton>
                <Button variant="ghost" size="sm" onClick={() => run(() => setCalendarFeedAction(true))} disabled={!editable || pending}>
                  Changer de lien
                </Button>
                <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => run(() => setCalendarFeedAction(false))} disabled={!editable || pending}>
                  Supprimer le lien
                </Button>
              </div>
              <p className="max-w-2xl text-[0.8125rem] leading-relaxed text-muted-foreground">
                {feedReadLabel ? `Lu ${feedReadLabel} par votre logiciel. ` : "Aucun logiciel ne l'a encore lu. "}
                Toute personne qui a ce lien voit vos rendez-vous (prénom, première lettre du nom et soin). S&apos;il a circulé, changez-le.
              </p>
            </>
          ) : (
            <Button variant="outline" className="w-fit" onClick={() => run(() => setCalendarFeedAction(true))} disabled={!editable || pending}>
              Créer mon lien
            </Button>
          )}
        </section>
        {demo ? <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">Disponible avec votre abonnement : la démo n&apos;envoie rien.</p> : null}
      </CardContent>
    </Card>
  );
}
