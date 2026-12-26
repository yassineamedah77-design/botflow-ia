import { cn } from "cn";

import { ConversationPreview } from "@/components/brand/conversation-preview";
import { FlowDiagram } from "@/components/brand/flow-diagram";

/**
 * The wine panel beside the auth pages and the demo: one sentence, one
 * picture. The app shows what SOFIA does with the messages; the demo, where
 * the visitor is about to write to her, shows an exchange.
 */
export function BrandPanel({ picture = "flow" }: { picture?: "flow" | "conversation" }) {
  return (
    <aside className="hidden p-2 pl-0 lg:block">
      <div className="sticky top-2 flex h-[calc(100dvh-1rem)] min-h-[40rem] flex-col justify-between gap-10 overflow-hidden rounded-2xl bg-wine p-10 text-wine-foreground xl:p-14 [@media(max-height:52rem)]:gap-7 [@media(max-height:52rem)]:p-9">
        <h2 className="max-w-[14ch] text-[2.75rem] leading-[1.04] font-semibold tracking-[-0.04em] text-balance xl:text-[3.5rem] [@media(max-height:52rem)]:text-[2.75rem]">
          Chaque message peut devenir un rendez-vous.
        </h2>

        {picture === "flow" ? (
          <FlowDiagram className="w-full max-w-[38rem]" />
        ) : (
          <ConversationPreview
            className="max-w-md"
            caption="Exemple de conversation"
            messages={[
              { from: "client", text: "Bonjour, combien coûte un Hydrafacial ?" },
              { from: "sofia", text: "L'Hydrafacial Signature est à 180 € pour 1 heure. Souhaitez-vous prendre rendez-vous ?" },
              { from: "client", text: "Oui, jeudi en fin de journée ?" },
              { from: "sofia", text: "Jeudi, il me reste 17 h 30 ou 18 h. Lequel préférez-vous ?" },
              { from: "client", text: "18 h, parfait. Julie Martin, 06 39 98 12 34" },
              { from: "sofia", text: "C'est réservé, Julie : Hydrafacial Signature, jeudi à 18 h." },
            ]}
            outcome="Rendez-vous réservé : 180 €"
          />
        )}

        <p className={cn("max-w-[46ch] text-[0.9375rem] leading-relaxed text-white/75", picture === "conversation" && "[@media(max-height:52rem)]:hidden")}>
          SOFIA répond à vos clientes jour et nuit, relance celles qui hésitent, et vous montre à l&apos;euro près ce qu&apos;elle vous fait récupérer.
        </p>
      </div>
    </aside>
  );
}
