import { CalendarDays, Globe, Phone } from "lucide-react";
import { siCalendly, siGoogle, siGooglecalendar, siInstagram, siWhatsapp } from "simple-icons";
import type { CrewApp } from "@/lib/employes-types";

export type BrandId = CrewApp | "site";

const PATHS: Partial<Record<BrandId, { d: string; fill: string; name: string }>> = {
  ig: { d: siInstagram.path, fill: "url(#em-ig)", name: "Instagram" },
  wa: { d: siWhatsapp.path, fill: "#25D366", name: "WhatsApp" },
  gc: { d: siGooglecalendar.path, fill: "#4285F4", name: "Google Agenda" },
  cal: { d: siCalendly.path, fill: "#006BFF", name: "Calendly" },
  google: { d: siGoogle.path, fill: "#4285F4", name: "Google" },
};

/** À rendre une seule fois dans la page : le dégradé Instagram est partagé par toutes les icônes. */
export function BrandDefs() {
  return (
    <svg width="0" height="0" aria-hidden style={{ position: "absolute" }}>
      <defs>
        <linearGradient id="em-ig" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#F58529" /><stop offset=".35" stopColor="#DD2A7B" />
          <stop offset=".7" stopColor="#8134AF" /><stop offset="1" stopColor="#515BD4" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Brand({ id }: { id: BrandId }) {
  const b = PATHS[id];
  if (b) return <span className="em-app" title={b.name}><svg viewBox="0 0 24 24" aria-hidden><path d={b.d} fill={b.fill} /></svg></span>;
  const Icon = id === "phone" ? Phone : id === "site" ? Globe : CalendarDays;
  return <span className="em-app" title={id === "ol" ? "Outlook" : undefined}><Icon aria-hidden strokeWidth={1.8} color={id === "ol" ? "#0078D4" : "#0B0D12"} /></span>;
}
