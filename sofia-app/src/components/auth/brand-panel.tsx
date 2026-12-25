import { CalendarCheckIcon, MessagesSquareIcon, TrendingUpIcon } from "lucide-react";

import { ConversationPreview } from "@/components/brand/conversation-preview";

const PROMISES = [
  { icon: MessagesSquareIcon, text: "Répond à vos clientes 24 h/24 sur WhatsApp, Instagram et votre site." },
  { icon: CalendarCheckIcon, text: "Relance les prospects silencieux et réduit les rendez-vous manqués." },
  { icon: TrendingUpIcon, text: "Mesure le chiffre d'affaires récupéré, euro par euro." },
];

/** Right-hand panel of the auth pages: brand promise and an illustrative exchange. */
export function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex">
      <div className="bg-paper-grain pointer-events-none absolute inset-0 opacity-[0.35] invert" aria-hidden />
      <div
        className="pointer-events-none absolute -top-40 -right-32 size-[520px] motion-drift rounded-full bg-sofia/20 blur-[120px]"
        aria-hidden
      />
      <div className="relative flex w-full flex-col justify-between p-12 xl:p-16">
        <div className="max-w-md">
          <p className="text-xs font-semibold tracking-[0.2em] text-sofia uppercase">AI Revenue Recovery</p>
          <h2 className="mt-5 font-heading text-[2.15rem] leading-[1.15] font-semibold tracking-tight text-balance">
            Chaque conversation peut devenir un rendez-vous.
          </h2>
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-primary-foreground/65">
            SOFIA transforme les messages de vos clientes en réservations, et vous montre ce qu&apos;elle vous fait récupérer.
          </p>
        </div>

        <ConversationPreview
          className="my-10 max-w-md"
          caption="Exemple de conversation"
          messages={[
            { from: "client", text: "Bonjour, combien coûte un Hydrafacial ?" },
            { from: "sofia", text: "L'Hydrafacial Signature est à 180 € pour 1 heure. Souhaitez-vous prendre rendez-vous ?" },
            { from: "client", text: "Oui, jeudi en fin de journée ?" },
            { from: "sofia", text: "C'est noté : jeudi en fin de journée. L'équipe vous confirme l'horaire très vite." },
          ]}
          outcome="Demande de rendez-vous · 180 €"
        />

        <ul className="grid max-w-md gap-3.5">
          {PROMISES.map(({ icon: Icon, text }, index) => (
            <li key={text} style={{ animationDelay: `${200 + index * 110}ms` }} className="motion-rise flex items-start gap-3 text-sm leading-relaxed text-primary-foreground/75">
              <Icon className="mt-0.5 size-4 shrink-0 text-sofia" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
