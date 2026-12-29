import type { MetadataRoute } from "next";
import { staticRoutes } from "@/lib/seo-routes";
import { posts } from "@/lib/blog-posts";

const BASE = "https://www.botflow-ia.fr";

// Les trois versions de la landing se déclarent entre elles.
const LANDING = { fr: `${BASE}/`, "pt-PT": `${BASE}/pt`, en: `${BASE}/en`, "x-default": `${BASE}/` };

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries = staticRoutes.map((r) => ({
    url: `${BASE}${r.path}`,
    lastModified: r.updated,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
    ...(["/", "/pt", "/en"].includes(r.path) && { alternates: { languages: LANDING } }),
  }));
  const blogEntries = posts.map((p) => ({
    url: `${BASE}/blog/${p.slug}`,
    lastModified: new Date(p.updated ?? p.date),
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));
  return [...staticEntries, ...blogEntries];
}
