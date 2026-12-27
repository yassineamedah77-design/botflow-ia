import { CALENDLY_URL } from "@/lib/landing";

/** Lien de prise de rendez-vous, avec le bouton d'origine en suivi. */
export const cal = (campaign: string) => {
  const u = new URL(CALENDLY_URL);
  u.searchParams.set("utm_source", "site");
  u.searchParams.set("utm_campaign", campaign);
  return u.toString();
};
