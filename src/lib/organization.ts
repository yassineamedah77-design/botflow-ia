/** Fiche unique de l'entreprise pour les données structurées : même nom et même identifiant sur tout le site. */
export const SITE_URL = "https://www.botflow-ia.fr";

export const ORG_REF = { "@id": `${SITE_URL}/#organization` };

export const ORG = {
  "@type": "Organization",
  "@id": ORG_REF["@id"],
  name: "BotFlow IA",
  alternateName: "Botflow",
  url: `${SITE_URL}/`,
  logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.png`, width: 512, height: 512 },
  description: "BotFlow IA crée des employés IA pour les PME.",
  email: "contact.botflow@gmail.com",
  areaServed: ["FR", "PT"],
  knowsLanguage: ["fr", "pt", "en"],
  founder: { "@id": `${SITE_URL}/#yassine-amedah` },
};

/** Fondateur et auteur des pages de fond. */
export const FOUNDER = {
  "@type": "Person",
  "@id": ORG.founder["@id"],
  name: "Yassine Amedah",
  jobTitle: "Fondateur de BotFlow IA",
  worksFor: ORG_REF,
  sameAs: ["https://www.linkedin.com/in/yassine-amedah-395143318", "https://www.instagram.com/yass.automat/"],
};
