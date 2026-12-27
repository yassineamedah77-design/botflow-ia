import Link from "next/link";
import { ArticlePage, Table, articleMetadata, type Article } from "@/components/employes/article";

const article: Article = {
  path: "/services/agent-ia-chatbot",
  title: "Agent IA pour PME : définition, exemples et prix",
  description: "Qu'est-ce qu'un agent IA, que peut-il faire dans une PME et combien coûte-t-il ? Définition simple, 6 exemples, limites et étapes pour créer le vôtre.",
  h1: "Agent IA pour PME : définition, exemples et prix",
  crumb: "Agent IA",
  lead: "Un agent IA est un logiciel qui reçoit un objectif, comprend des demandes écrites en langage courant et agit dans vos outils pour les traiter : répondre, réserver, remplir une fiche, relancer. Il choisit l'action à faire, dans les limites que vous fixez.",
  published: "2026-12-26",
  updated: "2026-12-26",
  sections: [
    {
      id: "fonctionnement",
      title: "Comment fonctionne un agent IA ?",
      body: (
        <>
          <p>Un agent IA réunit quatre éléments :</p>
          <ul>
            <li><strong>Un modèle de langage</strong>, qui comprend le message et rédige la réponse.</li>
            <li><strong>Vos informations</strong> : prix, horaires, services, règles de la maison.</li>
            <li><strong>Des outils</strong> où il peut agir : agenda, messagerie, fichier clients.</li>
            <li><strong>Des limites</strong> : ce qu&apos;il refuse de faire et le moment où il passe la main.</li>
          </ul>
          <p>Prenons un message reçu à 22 h : « Vous avez une place samedi ? ». L&apos;agent lit l&apos;agenda, propose deux créneaux libres, inscrit celui que le client choisit, puis enregistre son nom et sa demande. Le matin, l&apos;équipe trouve le rendez-vous déjà noté.</p>
        </>
      ),
    },
    {
      id: "exemples",
      title: "Que peut faire un agent IA dans une PME ?",
      body: (
        <>
          <p>Les bonnes tâches se répètent chaque semaine et suivent des règles que vous savez écrire.</p>
          <Table
            head={["Tâche", "Ce que fait l'agent", "Ce qui reste à votre équipe"]}
            rows={[
              ["Accueil et rendez-vous", "Répond, propose un créneau, réserve, déplace ou annule.", "Les demandes hors règles."],
              ["Relance des clients", "Réécrit une fois au client qui n'a pas répondu.", "La négociation."],
              ["Devis", "Pose les questions utiles et prépare le document.", "La validation du prix."],
              ["Commandes", "Donne l'état d'une commande et note une réclamation.", "Le geste commercial."],
              ["Support client", "Répond aux questions fréquentes avec vos documents.", "Les cas particuliers."],
              ["Administratif", "Trie les emails et recopie les informations dans vos outils.", "Le contrôle final."],
            ]}
          />
          <p>Les deux premières lignes sont le travail de <Link href="/">Sofia, l&apos;employée IA de BotFlow IA</Link>. Les autres se construisent sur mesure.</p>
        </>
      ),
    },
    {
      id: "difference",
      title: "Quelle différence entre un agent IA, un chatbot et un employé IA ?",
      body: (
        <>
          <p>Un <strong>chatbot</strong> classique affiche des réponses prévues à l&apos;avance. Un <strong>assistant IA</strong> comprend une demande et y répond, mais c&apos;est vous qui agissez ensuite. Un <strong>agent IA</strong> agit aussi dans vos outils. Un <strong>employé IA</strong> est un agent IA qui tient un rôle complet, avec ses missions et ses limites.</p>
          <p>Ces mots n&apos;ont pas de définition officielle, et les vendeurs les mélangent. Pour comparer deux offres, posez une seule question : « Que fait-il tout seul dans mes outils ? ». Si vous hésitez encore entre les deux premiers, lisez notre page <Link href="/assistant-ia">assistant IA pour entreprise</Link>.</p>
        </>
      ),
    },
    {
      id: "prix",
      title: "Combien coûte un agent IA ?",
      body: (
        <>
          <p>Le prix d&apos;un agent IA se lit en trois lignes : l&apos;installation, l&apos;abonnement et les frais d&apos;usage. Chez BotFlow IA, les tarifs sont fixes et sans engagement :</p>
          <Table
            head={["Offre", "Installation", "Abonnement"]}
            rows={[
              ["Sofia, offre pilote (3 premiers clients)", "990 € HT", "290 € HT par mois"],
              ["Sofia, offre standard", "1 490 € HT", "290 € HT par mois"],
              ["Agent IA sur mesure", "1 490 € HT", "290 € HT par mois"],
            ]}
          />
          <p>La première année coûte donc 4 970 € HT au tarif standard : 1 490 € d&apos;installation et 12 mois à 290 €. Les frais WhatsApp facturés par Meta s&apos;ajoutent, au prix coûtant.</p>
          <p>Avant de signer ailleurs, demandez ce qui est compris, le nombre de messages inclus, la durée d&apos;engagement et ce que devient votre agent si vous arrêtez.</p>
        </>
      ),
    },
    {
      id: "limites",
      title: "Quand un agent IA n'est-il pas utile ?",
      body: (
        <ul>
          <li>Vous recevez quelques messages par semaine : y répondre vous-même coûte moins cher.</li>
          <li>Vos règles changent à chaque client et personne ne peut les écrire.</li>
          <li>La tâche demande un avis médical, juridique ou financier : elle reste à un professionnel.</li>
          <li>Vos outils ne permettent aucun raccordement. L&apos;agent peut alors envoyer un lien, sans agir à l&apos;intérieur.</li>
        </ul>
      ),
    },
    {
      id: "regles",
      title: "Quelles règles respecter en France ?",
      body: (
        <>
          <p><strong>Dire que c&apos;est une IA.</strong> Le règlement européen sur l&apos;IA demande que les personnes sachent qu&apos;elles parlent à une machine. La Commission européenne indique que ces règles de transparence s&apos;appliquent depuis août 2026. Sofia se présente comme une IA dès le premier message.</p>
          <p><strong>Encadrer les données.</strong> Votre entreprise reste responsable des données de ses clients. Demandez au prestataire un accord écrit de traitement des données, et n&apos;y mettez que le nécessaire.</p>
          <p><strong>Garder un humain.</strong> La fiche de France Num et de la CNIL pour les TPE et PME rappelle que la décision finale reste humaine.</p>
        </>
      ),
    },
    {
      id: "etapes",
      title: "Comment créer un agent IA pour votre entreprise ?",
      body: (
        <>
          <ol>
            <li><strong>Comptez</strong> les demandes qui reviennent, pendant une semaine.</li>
            <li><strong>Choisissez une seule tâche</strong>, la plus fréquente.</li>
            <li><strong>Écrivez les règles</strong> : ce qu&apos;il répond, ce qu&apos;il refuse, à qui il passe la main.</li>
            <li><strong>Raccordez les outils</strong> que vous utilisez déjà.</li>
            <li><strong>Testez avec de vrais messages</strong> avant d&apos;ouvrir aux clients.</li>
            <li><strong>Relisez les conversations</strong> chaque semaine au début, et corrigez.</li>
          </ol>
          <p>En France, 18 % des entreprises de 10 salariés ou plus utilisaient au moins une technologie d&apos;IA en 2025, contre 10 % en 2024, selon l&apos;Insee. Parmi celles qui n&apos;en utilisent pas, 54 % citent le manque d&apos;expertise. C&apos;est la partie que nous prenons en charge : BotFlow IA installe Sofia en 7 jours. Pour un agent sur mesure, la mission, les outils et le délai sont fixés avec vous avant de commencer.</p>
        </>
      ),
    },
  ],
  faqTitle: "Questions fréquentes sur l'agent IA",
  faq: [
    { q: "Un agent IA peut-il se tromper ?", a: "Oui. Il peut mal comprendre une demande ou manquer d'une information. C'est pourquoi il doit lire vos données au lieu de deviner, avoir des interdictions claires et passer la main à votre équipe en cas de doute." },
    { q: "Faut-il savoir coder pour avoir un agent IA ?", a: "Non. Vous fournissez vos prix, vos horaires et vos règles. BotFlow IA installe l'agent, le raccorde à vos outils et le teste avec vous." },
    { q: "Un agent IA peut-il répondre sur WhatsApp ?", a: "Oui. Sofia, l'agent IA de BotFlow IA, répond sur WhatsApp, sur Instagram et sur votre site, en français, portugais et anglais. Elle ne répond pas encore au téléphone." },
    { q: "Quel est le meilleur agent IA pour une petite entreprise ?", a: "Celui qui prend votre tâche la plus fréquente et se raccorde à vos outils actuels. Pour des demandes de prix et de rendez-vous, choisissez un agent d'accueil. Pour rédiger ou résumer vous-même, un assistant IA généraliste suffit." },
  ],
  sources: [
    { label: "Insee Première n° 2120 : l'IA dans les entreprises en 2025", href: "https://www.insee.fr/fr/statistiques/9025878" },
    { label: "Commission européenne : règlement sur l'IA, règles de transparence (en anglais)", href: "https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai" },
    { label: "France Num et CNIL, fiche 4 : les précautions pour un usage responsable (PDF)", href: "https://cnil.fr/sites/cnil/files/2025-03/tpe_pme_ficheia_4_les_precautions_0.pdf" },
  ],
  end: { title: "Quelle tâche lui confier en premier ?", body: "L'audit gratuit regarde vos messages et vos outils. Vous repartez avec la tâche à automatiser en premier, et un prix fixe." },
  campaign: "agent-ia",
};

export const metadata = articleMetadata(article);

export default function Page() {
  return <ArticlePage a={article} />;
}
