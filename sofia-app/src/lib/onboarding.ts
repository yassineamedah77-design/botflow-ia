/**
 * Onboarding (specification §15): ten steps, and the checklist computed from
 * the establishment's real configuration. A connection that is not open yet
 * says so instead of pretending to work.
 */

export const ONBOARDING_STEPS = [
  { slug: "welcome", title: "Bienvenue sur SOFIA" },
  { slug: "establishment", title: "Votre établissement" },
  { slug: "services", title: "Vos prestations" },
  { slug: "hours", title: "Vos horaires" },
  { slug: "calendar", title: "Votre calendrier" },
  { slug: "whatsapp", title: "Connecter WhatsApp" },
  { slug: "instagram", title: "Connecter Instagram" },
  { slug: "widget", title: "Ajouter SOFIA à votre site" },
  { slug: "test", title: "Tester SOFIA" },
  { slug: "activation", title: "Activer SOFIA" },
] as const;

export type OnboardingSlug = (typeof ONBOARDING_STEPS)[number]["slug"];

export function isOnboardingSlug(value: string): value is OnboardingSlug {
  return ONBOARDING_STEPS.some((step) => step.slug === value);
}

export type SetupCheckKey = "profile" | "services" | "hours" | "calendar" | "whatsapp" | "instagram" | "widget" | "sofiaActive";
export type SetupChecklistState = Record<SetupCheckKey, boolean> & {
  /** BotFlow's Meta app is set up on this server: a WhatsApp number can be connected. */
  whatsappOpen: boolean;
};

export interface SetupItem {
  key: SetupCheckKey;
  label: string;
  description: string;
  step: OnboardingSlug;
  /** The connection that completes this item is not open yet. */
  soon?: boolean;
}

export const SETUP_ITEMS: SetupItem[] = [
  { key: "profile", label: "Profil", description: "Adresse, téléphone et présentation que SOFIA communique à vos clientes.", step: "establishment" },
  { key: "services", label: "Prestations", description: "SOFIA ne donne que les prix et durées que vous avez renseignés.", step: "services" },
  { key: "hours", label: "Horaires", description: "Utilisés pour proposer des créneaux réels, jamais inventés.", step: "hours" },
  { key: "calendar", label: "Calendrier", description: "L'agenda SOFIA, prêt dès que vos prestations et vos horaires sont renseignés.", step: "calendar" },
  { key: "whatsapp", label: "WhatsApp", description: "Connexion officielle WhatsApp Business Platform (Meta).", step: "whatsapp" },
  { key: "instagram", label: "Instagram", description: "Messages privés Instagram via l'API officielle de Meta.", step: "instagram", soon: true },
  { key: "widget", label: "Site web", description: "La bulle de discussion de SOFIA sur votre site.", step: "widget" },
  { key: "sofiaActive", label: "SOFIA activée", description: "SOFIA commence à répondre à vos clientes, 24 h/24.", step: "activation" },
];

/** Whether the connection behind an item is not open yet. WhatsApp opens once the server has its Meta keys. */
export function isSoon(item: SetupItem, state: SetupChecklistState): boolean {
  if (item.key === "whatsapp") return !state.whatsappOpen && !state.whatsapp;
  return item.soon ?? false;
}

export function setupProgress(state: SetupChecklistState) {
  const done = SETUP_ITEMS.filter((item) => state[item.key]).length;
  // The next thing to do: an item available today first, then the rest.
  const next = SETUP_ITEMS.find((item) => !state[item.key] && !isSoon(item, state)) ?? SETUP_ITEMS.find((item) => !state[item.key]) ?? null;
  return { done, total: SETUP_ITEMS.length, complete: done === SETUP_ITEMS.length, next };
}
