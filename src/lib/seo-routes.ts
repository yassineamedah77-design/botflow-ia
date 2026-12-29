// Source of truth for all indexable routes.
// Used by sitemap.ts and any internal-linking helper.

export type RouteEntry = {
  path: string;
  priority: number;
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly" | "always" | "hourly" | "never";
  /** Date du dernier vrai changement de contenu, à tenir à jour : Google ignore des dates toujours neuves. */
  updated: string;
};

// IMPORTANT: only list routes that ACTUALLY exist or are intended to exist within 7 days.
// Listing 404 routes in sitemap HURTS SEO.
export const staticRoutes: RouteEntry[] = [
  // Core
  { path: "/", priority: 1.0, changeFrequency: "weekly", updated: "2026-12-26" },
  { path: "/pt", priority: 0.9, changeFrequency: "weekly", updated: "2026-12-26" },
  { path: "/en", priority: 0.9, changeFrequency: "weekly", updated: "2026-12-26" },
  // Pages de fond : une par expression recherchée
  { path: "/services/agent-ia-chatbot", priority: 0.9, changeFrequency: "monthly", updated: "2026-12-26" },
  { path: "/assistant-ia", priority: 0.9, changeFrequency: "monthly", updated: "2026-12-26" },
  { path: "/solutions/no-show-killer", priority: 0.8, changeFrequency: "monthly", updated: "2026-12-29" },
  // Outils
  { path: "/calculateur", priority: 0.8, changeFrequency: "monthly", updated: "2026-08-26" },
  // Blog (hub)
  { path: "/blog", priority: 0.7, changeFrequency: "weekly", updated: "2026-08-13" },
  // Legal
  { path: "/mentions-legales", priority: 0.2, changeFrequency: "yearly", updated: "2026-12-26" },
  { path: "/politique-confidentialite", priority: 0.2, changeFrequency: "yearly", updated: "2026-12-27" },
  { path: "/cgv", priority: 0.2, changeFrequency: "yearly", updated: "2026-05-22" },
];
