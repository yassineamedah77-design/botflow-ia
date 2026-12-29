import type { Channel } from "@/lib/crm";

/**
 * What connecting each channel takes, shown on the channel pages and in the
 * onboarding. Official APIs only: no unofficial WhatsApp or Instagram tools.
 */

export type ChannelSlug = "whatsapp" | "instagram" | "website";

export interface ChannelSetup {
  slug: ChannelSlug;
  channel: Channel;
  title: string;
  provider: "WHATSAPP_CLOUD" | "INSTAGRAM_MESSAGING" | "WEBSITE_WIDGET";
  /** What stands between the establishment and the connection, when it is not open yet. */
  pending?: string;
  description: string;
  requirements: string[];
}

export const CHANNEL_SETUP: Record<ChannelSlug, ChannelSetup> = {
  whatsapp: {
    slug: "whatsapp",
    channel: "WHATSAPP",
    title: "WhatsApp",
    provider: "WHATSAPP_CLOUD",
    pending: "La connexion ouvrira dès que Meta aura validé l'application SOFIA. Vous pouvez déjà réunir les éléments demandés.",
    description: "SOFIA répond sur votre numéro WhatsApp Business, via l'API officielle de Meta.",
    requirements: [
      "Un compte Meta Business vérifié (justificatifs de l'entreprise)",
      "Un numéro de téléphone dédié, enregistré sur la WhatsApp Business Platform (Cloud API) et non utilisé dans l'application WhatsApp",
      "Un utilisateur système Meta et son jeton d'accès permanent (autorisations whatsapp_business_messaging et whatsapp_business_management)",
      "Des modèles de messages approuvés par Meta pour les relances au-delà de 24 h",
    ],
  },
  instagram: {
    slug: "instagram",
    channel: "INSTAGRAM",
    title: "Instagram",
    provider: "INSTAGRAM_MESSAGING",
    pending: "La connexion ouvrira dès que Meta aura validé l'application SOFIA. Vous pouvez déjà réunir les éléments demandés.",
    description: "SOFIA répond à vos messages privés Instagram via l'API officielle de Meta.",
    requirements: ["Un compte Instagram professionnel", "Ce compte relié à une page Facebook", "L'autorisation d'accès à la messagerie accordée à SOFIA"],
  },
  website: {
    slug: "website",
    channel: "WEBSITE",
    title: "Site web",
    provider: "WEBSITE_WIDGET",
    description: "Une bulle de discussion sur votre site, où SOFIA répond à vos visiteuses.",
    requirements: [
      "L'adresse de votre site",
      "Un accès à votre site, ou le contact de la personne qui s'en occupe",
    ],
  },
};
