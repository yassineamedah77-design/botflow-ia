/**
 * Contrat partagé entre les textes (employes-copy.ts) et les composants
 * (src/components/employes/*). Landing « employés IA » — refonte 2026-12-19.
 * Règles : Sofia se présente toujours comme une IA ; aucun chiffre de résultat
 * inventé ; « gratuit » seulement dans « audit gratuit » ; vouvoiement ;
 * jamais « conforme RGPD » ni « hébergé en Europe ».
 */
export type Locale = "fr" | "pt" | "en";

export type DemoSlot = { id: string; label: string };

export type CrewState = "ready" | "soon";
export type CrewId = "sofia" | "back" | "reviews" | "care" | "reminders" | "phone";
export type CrewApp = "ig" | "wa" | "gc" | "ol" | "cal" | "google" | "phone";
export type CrewMember = {
  id: CrewId;
  name: string; // service rendu par Sofia
  state: CrewState;
  apps: CrewApp[];
  chat: { from: "ai" | "client"; text: string }[];
  result: { title: string; detail: string };
  gain: string;
  tasks: string[];
};

export type LogState = "ok" | "todo" | "done" | "sent";
export type LogRow = { when: string; kind: "booking" | "team" | "reminder" | "back"; text: string; state: LogState; price?: number };
export type OrbitApp = "wa" | "ig" | "gc" | "ol" | "cal" | "site" | "ms" | "gm" | "gs" | "gr" | "st" | "hs" | "br" | "od" | "sh" | "wc" | "at" | "no";
export type LimitId = "medical" | "legal" | "price" | "human" | "rules";
export type Source = { label: string; href: string };
export type Benefit = { stat: string; title: string; body: string };

export type Plan = { name: string; what: string; setup: string; monthly: string; terms: string; cta: string };

export type LandingCopy = {
  meta: { title: string; description: string; ogAlt: string };
  nav: {
    links: { href: string; label: string }[]; // ancres #demo #crm #employes #tarifs #faq
    cta: string;
    langLabel: string;
  };
  /** topic : première ligne du H1, dit de quoi parle la page (lecteurs et moteurs de recherche). */
  hero: { topic: string; title: string; lead: string; primary: string; secondary: string; spots: string }; // spots : places pilotes restantes, à tenir à jour
  /** Services de Sofia, tous compris dans l'abonnement : arc du haut de page et plateforme. Le téléphone n'est pas encore disponible. */
  crew: {
    exampleLabel: string; // les conversations sont des exemples
    portraitAlt: string; // texte alternatif du portrait, utilise {service}
    prev: string;
    next: string;
    pause: string;
    play: string;
    states: Record<CrewState, string>;
    /** Métiers au choix : l'exemple de conversation change sur place. Sans chat ni result : ceux du premier service. */
    sectors: { label: string; items: ({ id: string; label: string } & Partial<Pick<CrewMember, "chat" | "result">>)[] };
    members: CrewMember[];
  };
  /** Bénéfices en cartes qui s'ouvrent une par une. rows et foot : contenu de l'illustration. */
  results: {
    title: string;
    sample: string;
    cards: { id: "revenue" | "lost" | "evening" | "record" | "monday"; title: string; body: string; rows: [string, string][]; foot?: [string, number] }[];
  };
  value: {
    title: string;
    body: string;
    messages: string;
    price: string;
    rate: string;
    perMonth: string;
    legend: string; // {n} messages, {b} rendez-vous
    breakEvenOne: string; // {v}
    breakEven: string; // {v} {k}
    note: string;
    cta: string;
  };
  /** stat : le chiffre de la carte. Mesure publiée (source affichée ou notée dans employes-copy.ts), simple calcul ou fait du produit ; jamais un résultat client inventé. */
  benefits: {
    title: string;
    sourceLabel: string;
    speed: Benefit & { bars: [string, number][]; sofia: string };
    hours: Benefit & { pick: string; open: string; closed: string };
    focus: Benefit & { items: string[]; done: string; human: string; humanTag: string };
    reminders: Benefit & { source: Source; chat: [string, string]; done: string };
    follow: Benefit & { steps: string[] };
    cost: Benefit & { rows: [string, string][] };
    languages: Benefit & { lines: { q: string; a: string }[] };
  };
  demo: {
    title: string;
    lead: string;
    launch: string; // bouton « Lancer la démo »
    reset: string;
    clinicName: string; // « Clinique Lumière (exemple) »
    status: string; // « Assistante IA · répond en quelques secondes »
    inputPlaceholder: string;
    send: string;
    privacyNote: string; // données restent dans le navigateur, rien n'est envoyé
    questions: { id: string; label: string; service: string; price: number; answer: string }[]; // 3 questions au choix ; service et prix vont dans le tableau de bord
    askSlot: string; // Sofia propose des créneaux
    slots: DemoSlot[];
    askFirstName: string; // « Parfait. Quel est votre prénom ? »
    askLastName: string; // utilise {prenom}
    askEmail: string; // utilise {prenom}
    invalidEmail: string;
    emptyField: string;
    handoff: string[]; // rendez-vous réservé, un message par bulle, utilise {prenom} et {creneau}
    done: string; // fin, invitation à voir le tableau de bord
    greeting: string[]; // premiers messages, le premier annonce que Sofia est une IA
  };
  /** Copie du portail réel (sofia-app, /portail), avec les chiffres de son mode démo. Gabarits entre accolades. */
  crm: {
    title: string;
    see: string; // lien affiché à la fin de la démo
    lead: string;
    example: string; // les chiffres sont simulés : toujours affiché
    note: string;
    total: string;
    roi: string; // {roi} {price}
    before: string; // {lost}
    bookings: string;
    back: string; // {n} {v}
    saved: string;
    estimate: string;
    messages: string;
    late: string; // {n}
    hours: string; // {h}
    history: string;
    next: string;
    team: string;
    markDone: string;
    allDone: string;
    activity: string;
    rest: string; // {n}
    now: string;
    viaDemo: string;
    added: string; // annoncé aux lecteurs d'écran à la fin de la démo
    kinds: Record<"booking" | "team" | "reminder" | "back", string>;
    states: Record<LogState, string>;
    upcoming: { title: string; detail: string }[];
    question: { title: string; detail: string };
    log: LogRow[];
  };
  orbit: {
    title: string;
    body: string;
    idleTitle: string;
    idleBody: string;
    groups: [string, string][]; // usage, noms des outils
    links: string[]; // outils fermés : lien de réservation
    missing: string;
    byLink: string;
    agenda: string;
    site: string;
    calendarName: string;
    reviewsName: string;
    reviews: string; // légende courte
    apps: Record<OrbitApp | "link", string>;
  };
  /** Tableau de bord : un interrupteur par service, un seul prix. count utilise {n} et {total}. */
  team: {
    title: string;
    lead: string;
    platform: string;
    preview: string;
    count: string;
    on: string;
    off: string;
    priceLabel: string;
    price: string;
    priceNote: string;
    tasks: string;
    offTitle: string;
    offBody: string;
    limitsTitle: string;
    limits: [LimitId, string][]; // se lit après limitsTitle
    soonNote: string;
    soonCta: string;
  };
  /** span = nombre de jours couverts ; le total doit faire 7. */
  steps: { title: string; end: { big: string; note: string }; day: string; items: { when: string; span: number; title: string; body: string }[] };
  pricing: {
    title: string;
    lead: string;
    pilot: Plan & { seats: string; setupWas: string };
    standard: Plan;
    custom: Plan; // employé IA sur mesure
    includedTitle: string;
    included: string[];
    extras: string[];
    vatNote: string;
  };
  /** Définition et comparatif : passages qui se comprennent seuls, pour être cités. links : pages d'approfondissement, seulement si elles existent dans la langue. */
  about: { title: string; body: string[]; compare: string; kinds: { name: string; what: string; example: string }[]; links: { href: string; label: string }[] };
  faq: { title: string; items: { q: string; a: string }[] };
  final: {
    title: string;
    body: string;
    form: {
      name: string;
      email: string;
      topic: string;
      topicEmpty: string;
      topics: string[];
      message: string;
      messagePh: string;
      submit: string;
      sending: string;
      success: string;
      error: string;
      privacy: string;
    };
  };
  sticky: { line: string; cta: string };
  footer: { line: string; links: { href: string; label: string }[]; legal: string; privacy: string; terms: string };
};
