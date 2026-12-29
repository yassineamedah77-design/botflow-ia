import type { Locale } from "@/lib/employes-types";

const LANG: Record<Locale, string> = { fr: "fr-FR", pt: "pt-PT", en: "en-GB" };

/** Montant en euros, sans centimes, écrit selon la langue de la page. */
export const euro = (v: number, locale: Locale) =>
  new Intl.NumberFormat(LANG[locale], { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
