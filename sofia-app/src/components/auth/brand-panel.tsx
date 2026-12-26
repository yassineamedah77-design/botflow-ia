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
      <div className="sticky top-2 flex h-[calc(100dvh-1rem)] min-h-[40rem] flex-col justify-between gap-10 overflow-hidden rounded-2xl bg-wine p-10 text-wine-foreground xl:p-14">
        <h2 className="max-w-[14ch] text-[2.75rem] leading-[1.04] font-semibold tracking-[-0.04em] text-balance xl:text-[3.5rem]">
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
              { from: "sofia", text: "C'est noté : jeudi en fin de journée. L'équipe vous confirme l'horaire très vite." },
            ]}
            outcome="Demande de rendez-vous à 180 €"
          />
        )}

        <p className="max-w-[46ch] text-[0.9375rem] leading-relaxed text-white/75">
          SOFIA répond à vos clientes jour et nuit, relance celles qui hésitent, et vous montre à l&apos;euro près ce qu&apos;elle vous fait récupérer.
        </p>
      </div>
    </aside>
  );
}
