import Link from "next/link";
import { ArticlePage, Table, articleMetadata, type Article } from "@/components/employes/article";

const article: Article = {
  path: "/solutions/no-show-killer",
  title: "Anti no-show : moins de rendez-vous manqués",
  description: "Sofia, employée IA, écrit à vos clients la veille, déplace le rendez-vous si besoin et propose la place libre à votre liste d'attente. 290 € HT/mois.",
  h1: "Moins de no-show, sans un seul appel à passer",
  crumb: "Anti no-show",
  lead: "Un no-show est un rendez-vous réservé où le client ne vient pas, sans prévenir. Sofia, l'employée IA de BotFlow IA, écrit à chaque client la veille. S'il a un empêchement, elle déplace son rendez-vous, puis propose la place libre à votre liste d'attente.",
  published: "2026-05-18",
  updated: "2026-12-29",
  sections: [
    {
      id: "fonctionnement",
      title: "Comment Sofia évite-t-elle les no-show ?",
      body: (
        <>
          <p>Un client peut oublier, ou ne pas oser appeler pour annuler. Répondre à un message est plus simple.</p>
          <Table
            head={["Le moment", "Ce que fait Sofia", "Ce que vous y gagnez"]}
            rows={[
              ["La veille", "Elle rappelle le rendez-vous et demande si c'est toujours bon.", "Vous savez qui vient demain."],
              ["Le client a un empêchement", "Elle propose un autre créneau et déplace le rendez-vous.", "Le rendez-vous est gardé, pas perdu."],
              ["Une place se libère", "Elle la propose à votre liste d'attente.", "Le créneau peut encore se remplir."],
              ["Vous demandez un acompte", "Elle envoie le lien de paiement Stripe et voit quand il est réglé.", "Le client a une raison de plus de venir."],
            ]}
          />
          <figure className="em-thread">
            <figcaption>Exemple de conversation</figcaption>
            <ol>
              <li className="is-ai">Bonjour Nadia ! C&apos;est Sofia, l&apos;assistante IA de la clinique. On vous attend demain à 15 h, c&apos;est toujours bon pour vous ?</li>
              <li className="is-client">Aïe, ma nounou vient de me lâcher pour demain…</li>
              <li className="is-ai">Ne vous en faites pas, merci de me prévenir. Vendredi à 10 h, ce serait plus simple ?</li>
              <li className="is-client">Oh oui, vendredi c&apos;est parfait. Merci !</li>
              <li className="is-result"><strong>Rendez-vous déplacé à vendredi 10 h</strong>La place de demain est proposée à la liste d&apos;attente.</li>
            </ol>
          </figure>
        </>
      ),
    },
    {
      id: "preuve",
      title: "Les rappels par message sont-ils efficaces ?",
      body: (
        <>
          <p>Oui, d&apos;après les études. Une revue Cochrane de 2013 a réuni 7 essais sur des rendez-vous de santé. Sur 1 000 rendez-vous, <strong>773 étaient honorés avec un rappel par message, contre 678 sans rappel</strong>.</p>
          <p>C&apos;est une moyenne, et ses auteurs jugent la qualité des études faible à moyenne. Votre résultat dépendra de vos clients et de votre taux de départ. Nous ne promettons donc aucun pourcentage.</p>
        </>
      ),
    },
    {
      id: "cout-no-show",
      title: "Combien vous coûtent vos no-show ?",
      body: (
        <>
          <p>Comptez vos rendez-vous manqués du mois dernier, puis multipliez par la valeur moyenne d&apos;un rendez-vous. Par exemple, 10 absences à 60 €, c&apos;est 600 € de chiffre d&apos;affaires en moins sur le mois.</p>
          <p>Voici combien de rendez-vous Sofia doit sauver chaque mois pour couvrir son abonnement :</p>
          <Table
            head={["Valeur d'un rendez-vous", "Rendez-vous à sauver par mois"]}
            rows={[["Rendez-vous à 30 €", "10"], ["Rendez-vous à 60 €", "5"], ["Rendez-vous à 100 €", "3"], ["Rendez-vous à 150 €", "2"], ["Rendez-vous à 300 €", "1"]]}
          />
          <p>Calcul sur 290 € par mois, installation et frais WhatsApp non compris. C&apos;est une estimation en chiffre d&apos;affaires, pas une promesse de résultat.</p>
        </>
      ),
    },
    {
      id: "prix",
      title: "Combien coûte Sofia ?",
      body: (
        <>
          <Table
            head={["Offre", "Installation", "Abonnement"]}
            rows={[
              ["Offre pilote (3 premiers clients)", "990 € HT au lieu de 1 490 €", "290 € HT par mois"],
              ["Offre standard", "1 490 € HT", "290 € HT par mois"],
            ]}
          />
          <p>Les deux offres sont <strong>sans engagement</strong>. En échange du tarif pilote, nous vous demandons un témoignage et votre accord pour publier les résultats réels.</p>
          <p>Les rappels ne sont pas vendus à part : ils font partie des cinq services compris dans l&apos;abonnement, avec l&apos;accueil et les rendez-vous, la relance des clients, les avis Google et le suivi après visite. L&apos;abonnement couvre jusqu&apos;à 1 500 conversations par mois. Les frais WhatsApp facturés par Meta s&apos;ajoutent, au prix coûtant.</p>
        </>
      ),
    },
    {
      id: "agendas",
      title: "Avec quels agendas Sofia fonctionne-t-elle ?",
      body: (
        <>
          <Table
            head={["Votre agenda", "Ce que Sofia peut faire"]}
            rows={[
              ["Google Agenda, Outlook, Calendly", "Elle voit vos rendez-vous, envoie les rappels, réserve, déplace et annule."],
              ["Doctolib, Planity, Fresha", "Elle envoie votre lien de réservation. Elle ne voit pas ce planning : gardez les rappels de votre plateforme."],
              ["Un autre logiciel", "Nous vérifions le raccordement pendant l'audit gratuit."],
            ]}
          />
          <p>Vous gardez votre agenda actuel. Sofia travaille dedans, elle ne le remplace pas.</p>
        </>
      ),
    },
    {
      id: "limites",
      title: "Quand Sofia n'est-elle pas la bonne solution ?",
      body: (
        <ul>
          <li>Vous avez un ou deux no-show par mois : un rappel envoyé à la main suffit.</li>
          <li>Vos clients refusent les messages WhatsApp : Sofia écrit seulement à ceux qui les acceptent.</li>
          <li>Vous voulez des rappels par téléphone : Sofia répond par écrit, les appels viendront plus tard.</li>
          <li>Vous cherchez zéro absence : aucun outil ne le garantit.</li>
        </ul>
      ),
    },
    {
      id: "installation",
      title: "Combien de temps pour démarrer ?",
      body: (
        <>
          <p>Sept jours, sans arrêter votre activité :</p>
          <ol>
            <li><strong>Jour 1</strong> : vous répondez à un questionnaire de 30 minutes sur vos prestations, vos prix et vos règles.</li>
            <li><strong>Jours 2 à 5</strong> : nous branchons vos messageries et votre agenda.</li>
            <li><strong>Jours 6 et 7</strong> : vous testez Sofia, nous ajustons, puis elle prend vos messages.</li>
          </ol>
          <p>Sofia fait aussi tout l&apos;accueil par écrit : elle donne vos prix et réserve, même à 22 h. Découvrez <Link href="/">Sofia, votre employée IA</Link>, ou lisez <Link href="/services/agent-ia-chatbot">ce qu&apos;est un agent IA</Link>.</p>
        </>
      ),
    },
  ],
  faqTitle: "Questions fréquentes sur les no-show",
  faq: [
    { q: "Combien de no-show Sofia peut-elle éviter ?", a: "Cela dépend de vos clients et de votre taux actuel, donc nous ne promettons pas de chiffre. L'audit gratuit part de vos no-show d'aujourd'hui. Vous comparez ensuite chaque mois avec votre bilan." },
    { q: "Quand part le rappel ?", a: "La veille du rendez-vous. Le client peut répondre tout de suite pour confirmer, déplacer ou annuler." },
    { q: "Le client sait-il qu'il parle à une IA ?", a: "Oui. Sofia se présente toujours comme l'assistante IA de votre entreprise, dès le premier message." },
    { q: "Et si le client pose une question médicale ?", a: "Sofia ne donne pas d'avis médical. Elle transmet la question à votre équipe." },
    { q: "Suis-je engagé ?", a: "Non. L'abonnement de 290 € HT par mois est sans engagement. Vous arrêtez quand vous voulez." },
  ],
  sources: [
    { label: "Revue Cochrane, 2013 : rappels par message et présence aux rendez-vous de santé (en anglais)", href: "https://www.cochrane.org/evidence/CD007458_mobile-phone-messaging-reminders-attendance-healthcare-appointments" },
  ],
  end: { title: "Combien de no-show le mois dernier ?", body: "L'audit gratuit part de vos chiffres. Vous saurez si Sofia vous est utile, et combien elle doit sauver de rendez-vous pour se payer." },
  campaign: "no-show",
};

export const metadata = articleMetadata(article);

export default function Page() {
  return <ArticlePage a={article} />;
}
