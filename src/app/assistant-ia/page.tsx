import Link from "next/link";
import { ArticlePage, Table, articleMetadata, type Article } from "@/components/employes/article";

const article: Article = {
  path: "/assistant-ia",
  title: "Assistant IA pour entreprise : lequel choisir ?",
  description: "Assistant IA pour votre équipe ou pour vos clients ? Les deux familles, un tableau pour choisir selon votre besoin, les prix et les précautions à prendre.",
  h1: "Assistant IA pour entreprise : lequel choisir ?",
  crumb: "Assistant IA",
  lead: "Un assistant IA est un logiciel qui comprend une demande en langage courant et y répond : il rédige, résume, traduit, cherche. Une entreprise en utilise deux sortes : celui qui aide son équipe, comme ChatGPT ou Claude, et celui qui répond à ses clients, comme Sofia.",
  published: "2026-12-26",
  updated: "2026-12-26",
  sections: [
    {
      id: "deux-familles",
      title: "Quels sont les deux types d'assistants IA ?",
      body: (
        <>
          <Table
            head={["", "Assistant pour votre équipe", "Assistant pour vos clients"]}
            rows={[
              ["Qui lui écrit", "Vous et vos collègues.", "Vos clients, à toute heure."],
              ["Où", "Dans son application ou dans vos logiciels de bureau.", "Sur WhatsApp, Instagram ou votre site."],
              ["Ce qu'il sait", "Des connaissances générales et les documents que vous lui donnez.", "Vos prix, vos horaires et vos règles."],
              ["Exemples", "ChatGPT, Claude, Copilot, Gemini, Le Chat.", "Sofia, de BotFlow IA."],
            ]}
          />
          <p>Beaucoup d&apos;entreprises ont besoin des deux. Le premier fait gagner du temps sur ce que vous écrivez. Le second évite qu&apos;un client reparte sans réponse.</p>
        </>
      ),
    },
    {
      id: "choisir",
      title: "Quel assistant IA pour quel besoin ?",
      body: (
        <>
          <Table
            head={["Votre besoin", "Ce qu'il vous faut"]}
            rows={[
              ["Rédiger un email, un post ou une annonce", "Un assistant généraliste, comme ChatGPT, Claude ou Le Chat."],
              ["Travailler dans Word, Excel ou Gmail", "L'assistant de votre suite : Copilot chez Microsoft, Gemini chez Google."],
              ["Résumer vos réunions", "Un outil de transcription qui produit un compte rendu."],
              ["Répondre à vos clients le soir et le week-end", "Un assistant relié à vos canaux et à vos prix, comme Sofia."],
              ["Réserver, relancer, remplir une fiche sans vous", "Un agent IA, qui agit dans vos outils."],
            ]}
          />
          <p>Commencez par la ligne qui vous coûte le plus de temps ou de clients. Un seul assistant bien utilisé vaut mieux que cinq abonnements oubliés.</p>
        </>
      ),
    },
    {
      id: "clients",
      title: "ChatGPT peut-il répondre à mes clients ?",
      body: (
        <>
          <p>Pas tel quel. Dans son application, ChatGPT répond à la personne qui lui écrit. Il ne surveille pas votre WhatsApp, ne connaît pas vos créneaux libres et n&apos;inscrit rien dans votre agenda.</p>
          <p>Pour répondre à vos clients, il faut relier un modèle d&apos;IA à trois choses : vos canaux de messages, vos informations à jour et des règles claires. C&apos;est ce que fait <Link href="/">Sofia, l&apos;employée IA de BotFlow IA</Link>. Elle répond, réserve dans Google Agenda, Outlook ou Calendly, et passe la main à votre équipe pour les questions délicates.</p>
        </>
      ),
    },
    {
      id: "prix",
      title: "Combien coûte un assistant IA ?",
      body: (
        <>
          <p><strong>Pour votre équipe</strong>, les assistants généralistes se paient en général par utilisateur et par mois, avec une version d&apos;essai limitée. Les prix changent souvent : vérifiez-les sur le site de l&apos;éditeur, et comparez surtout ce qu&apos;il fait de vos données.</p>
          <p><strong>Pour vos clients</strong>, le prix comprend aussi l&apos;installation et le raccordement à vos outils. Sofia coûte 290 € HT par mois, sans engagement, après 1 490 € HT d&apos;installation. Les 3 premiers clients paient l&apos;installation 990 € HT.</p>
        </>
      ),
    },
    {
      id: "precautions",
      title: "Quelles précautions prendre ?",
      body: (
        <>
          <p>France Num et la CNIL ont publié une fiche pour les TPE et PME. Trois conseils à appliquer dès le premier jour :</p>
          <ul>
            <li><strong>Ne saisissez pas de données confidentielles, personnelles ou stratégiques</strong> dans un outil grand public : elles peuvent servir à entraîner l&apos;IA.</li>
            <li><strong>Écrivez une règle d&apos;usage</strong> d&apos;une page : ce que l&apos;équipe peut demander, et comment elle vérifie.</li>
            <li><strong>Relisez.</strong> L&apos;IA peut se tromper avec assurance, et la décision finale reste humaine.</li>
          </ul>
          <p>Si l&apos;assistant parle à vos clients, il doit aussi dire qu&apos;il est une IA. Les règles de transparence du règlement européen s&apos;appliquent depuis août 2026.</p>
        </>
      ),
    },
    {
      id: "agent",
      title: "Quand passer d'un assistant IA à un agent IA ?",
      body: (
        <>
          <p>Un assistant IA répond, puis attend. Un <Link href="/services/agent-ia-chatbot">agent IA</Link> continue : il ouvre l&apos;agenda, inscrit le rendez-vous, prévient l&apos;équipe. Passez à l&apos;agent quand vous vous surprenez à recopier les réponses de l&apos;assistant dans vos outils, plusieurs fois par jour.</p>
          <p>Un <Link href="/">employé IA</Link> va un cran plus loin : c&apos;est un agent qui tient un rôle complet, par exemple l&apos;accueil, avec ses missions, ses limites et un suivi.</p>
        </>
      ),
    },
  ],
  faqTitle: "Questions fréquentes sur l'assistant IA",
  faq: [
    { q: "Quel est le meilleur assistant IA pour une PME ?", a: "Il dépend de la tâche. Pour écrire et résumer, un assistant généraliste comme ChatGPT, Claude ou Le Chat convient. Pour répondre aux clients et prendre des rendez-vous, il faut un assistant relié à vos messages, à vos prix et à votre agenda." },
    { q: "Un assistant IA peut-il prendre des rendez-vous ?", a: "Oui, s'il est relié à votre agenda. Sofia lit vos créneaux libres dans Google Agenda, Outlook ou Calendly, puis réserve, déplace ou annule le rendez-vous. Avec Planity, Fresha ou Doctolib, elle envoie votre lien de réservation." },
    { q: "Un assistant IA est-il un chatbot ?", a: "Pas tout à fait. Un chatbot classique suit un scénario fait de boutons et de réponses prévues. Un assistant IA comprend une phrase écrite librement et rédige une réponse adaptée." },
    { q: "Un assistant IA fonctionne-t-il en plusieurs langues ?", a: "Oui, la plupart. Sofia répond en français, en portugais et en anglais, dans la langue du client." },
  ],
  sources: [
    { label: "France Num et CNIL, fiche 4 : les précautions pour un usage responsable (PDF)", href: "https://cnil.fr/sites/cnil/files/2025-03/tpe_pme_ficheia_4_les_precautions_0.pdf" },
    { label: "Commission européenne : règlement sur l'IA, règles de transparence (en anglais)", href: "https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai" },
  ],
  end: { title: "Un assistant pour vos clients, dès la semaine prochaine ?", body: "Sofia s'installe en 7 jours. L'audit gratuit regarde d'abord vos messages, pour savoir si elle vous est utile." },
  campaign: "assistant-ia",
};

export const metadata = articleMetadata(article);

export default function Page() {
  return <ArticlePage a={article} />;
}
