import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Aperçu du serveur de dev depuis un téléphone sur le même Wi-Fi (sans effet en production).
  allowedDevOrigins: ["192.168.1.131", "*.local"],
  // "/" is served by src/app/page.tsx (the conversion landing).
  // Root → www is handled by vercel.json at the edge.
  // www is the canonical host (Vercel primary domain). All page canonicals
  // and structured data point to https://www.botflow-ia.fr/*.
  // Anciennes fiches client retirées du site : chacune mène à la page du même sujet.
  async redirects() {
    return [
      { source: "/work/lumio-support-deflection", destination: "/services/support-client-ia", permanent: true },
      { source: "/work/acme-sales-ops", destination: "/services/prospection-ia", permanent: true },
      { source: "/work/aurora-finance-ops", destination: "/services/automatisation-pme", permanent: true },
      { source: "/work/vertex-content-engine", destination: "/services/automatisation-workflow-ia", permanent: true },
      // Ancienne offre retirée : son prix, son engagement et ses promesses contredisaient l'offre actuelle.
      { source: "/solutions/no-show-killer", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
