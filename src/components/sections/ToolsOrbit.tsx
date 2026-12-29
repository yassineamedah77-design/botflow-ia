"use client";

import Image from "next/image";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import {
  siAirtable, siBrevo, siCalendly, siGmail, siGoogle, siGooglecalendar, siGooglesheets, siHubspot, siInstagram,
  siMessenger, siNotion, siOdoo, siShopify, siStripe, siWhatsapp, siWoocommerce,
} from "simple-icons";
import type { LandingCopy, OrbitApp } from "@/lib/employes-types";
import { Cosmos } from "@/components/employes/cosmos";
import { mono, sans, serif } from "@/components/employes/fonts";
import { OnView, Words } from "@/components/employes/fx";
import s from "./ToolsOrbit.module.css";

type Tile = { key: OrbitApp; name: string; caption: string; halo: string; logo: ReactNode };

const disc = (color: string) => `radial-gradient(circle, ${color} 0, ${color} 30%, transparent 70%)`;
const WHITE = "radial-gradient(circle, rgba(255,255,255,.55) 0, transparent 70%)";

/** `box` : cadrage serré pour les logos tout en largeur, sinon illisibles dans un carré. */
function Logo({ path, fill, box }: { path: string; fill: string; box?: string }) {
  return <svg viewBox={box ?? "0 0 24 24"} className={box ? s.wide : undefined} aria-hidden><path d={path} fill={fill} /></svg>;
}

function InstagramLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <defs>
        <linearGradient id="orbit-ig" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#F58529" /><stop offset=".35" stopColor="#DD2A7B" />
          <stop offset=".7" stopColor="#8134AF" /><stop offset="1" stopColor="#515BD4" />
        </linearGradient>
      </defs>
      <path d={siInstagram.path} fill="url(#orbit-ig)" />
    </svg>
  );
}

function Globe() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" aria-hidden>
      <circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2c-6 5.500-6 14.500 0 20M12 2c6 5.500 6 14.500 0 20" />
    </svg>
  );
}

const app = (key: OrbitApp, name: string, path: string, color: string, caption = name, box?: string): Tile => ({
  key, name, caption, halo: color === "#FFFFFF" ? WHITE : disc(color), logo: <Logo path={path} fill={color} box={box} />,
});

export function ToolsOrbit({ c }: { c: LandingCopy["orbit"] }) {
  const [active, setActive] = useState<string | null>(null);
  const [halo, setHalo] = useState(WHITE);
  const stageRef = useRef<HTMLDivElement>(null);
  const seen = useInView(stageRef, { once: true, amount: 0.35 });
  const reduced = useReducedMotion();

  // Près de Sofia : là où vos clients écrivent, et votre agenda
  const inner: Tile[] = [
    app("wa", "WhatsApp Business", siWhatsapp.path, "#25D366", "WhatsApp"),
    { key: "ig", name: "Instagram", caption: "Instagram", halo: "linear-gradient(45deg, #F58529, #DD2A7B, #8134AF, #515BD4)", logo: <InstagramLogo /> },
    app("gc", c.calendarName, siGooglecalendar.path, "#4285F4", c.agenda),
    { key: "ol", name: "Outlook", caption: c.agenda, halo: disc("#0078D4"), logo: <span className={s.wordmark}>Outlook</span> },
    app("cal", "Calendly", siCalendly.path, "#006BFF"),
    { key: "site", name: c.site, caption: c.site, halo: WHITE, logo: <Globe /> },
  ];
  // Au-delà : les outils de gestion. En blanc quand le logo officiel est trop sombre sur fond noir.
  const middle: Tile[] = [
    app("ms", "Messenger", siMessenger.path, "#0866FF"),
    app("hs", "HubSpot", siHubspot.path, "#FF7A59"),
    app("gs", "Google Sheets", siGooglesheets.path, "#34A853", "Sheets"),
    app("od", "Odoo", siOdoo.path, "#FFFFFF", "Odoo", "0 7.900 24 8.200"),
    app("st", "Stripe", siStripe.path, "#7A73FF"),
    app("gm", "Gmail", siGmail.path, "#EA4335"),
    app("sh", "Shopify", siShopify.path, "#7AB55C"),
    app("no", "Notion", siNotion.path, "#FFFFFF"),
    app("gr", c.reviewsName, siGoogle.path, "#4285F4", c.reviews),
    app("wc", "WooCommerce", siWoocommerce.path, "#FFFFFF", "Woo", "0 9.300 8.200 5.400"),
    app("at", "Airtable", siAirtable.path, "#18BFFF"),
    app("br", "Brevo", siBrevo.path, "#0FBF8A"),
  ];
  const tile = [...inner, ...middle].find((t) => t.key === active);

  // Les étiquettes « par lien » partagent un texte : `id` distingue le bouton.
  const bind = (id: string, glow: string) => {
    const on = () => { setActive(id); setHalo(glow); };
    const off = () => setActive(null);
    return { onMouseEnter: on, onFocus: on, onClick: on, onMouseLeave: off, onBlur: off };
  };

  const isLink = active !== null && !tile;
  const infoKey: string = tile ? tile.key : isLink ? "link" : "idle";
  const infoTitle = tile ? tile.name : isLink ? c.links.join(", ") : c.idleTitle;
  const infoBody = tile ? c.apps[tile.key] : isLink ? c.apps.link : c.idleBody;
  const fade = { duration: reduced ? 0 : 0.2 };

  const orbit = (tiles: Tile[], className: string, start: number) => (
    <div className={s.burst}>
      <div className={`${s.orbit} ${className}`}>
        {tiles.map((t, i) => (
          <div key={t.key} className={s.arm} style={{ "--a": `${start + (i * 360) / tiles.length}deg` } as CSSProperties}>
            <div className={s.upright}>
              <button type="button" className={`${s.tile} ${active === t.key ? s.on : ""}`} aria-label={t.name} {...bind(t.key, t.halo)}>
                {t.logo}<span className={s.caption}>{t.caption}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <section
      id="outils"
      className={`em-dark ${s.section} ${sans.variable} ${mono.variable} ${serif.variable}`}
      aria-labelledby="orbit-title"
      onPointerDown={(e) => { if (!(e.target as Element).closest("button")) setActive(null); }}
    >
      <Cosmos stage={stageRef} className={s.cosmos} />
      <div className={s.wrap}>
        <div className={s.text}>
          <OnView id="orbit-title" className="em-h2"><Words text={c.title} /></OnView>
          <p className={s.lead}>{c.body}</p>
          <div className={s.info} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={infoKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
                <p className={s.infoTitle}>{infoTitle}</p>
                <p className={s.infoBody}>{infoBody}</p>
              </motion.div>
            </AnimatePresence>
          </div>
          <dl className={s.lists}>
            {c.groups.map(([label, names]) => <div key={label}><dt>{label}</dt><dd>{names}</dd></div>)}
          </dl>
          <p className={s.missing}>{c.missing}</p>
        </div>

        <div ref={stageRef} className={`${s.stage} ${active ? s.paused : ""} ${seen ? "" : s.waiting}`}>
          <div className={`${s.halo} ${active ? s.haloOn : ""}`} style={{ background: halo }} />
          <div data-ring className={`${s.ring} ${s.ringInner}`} />
          <div data-ring className={`${s.ring} ${s.ringMiddle}`} />
          <div data-ring className={`${s.ring} ${s.ringOuter}`} />
          <div className={s.burst}>
            <div className={`${s.orbit} ${s.orbitOuter}`}>
              {c.links.map((name, i) => (
                <div key={name} className={s.arm} style={{ "--a": `${-60 + i * 120}deg` } as CSSProperties}>
                  <div className={s.upright}>
                    <button type="button" className={`${s.tag} ${active === name ? s.on : ""}`} aria-label={`${name}, ${c.byLink}`} {...bind(name, WHITE)}>{name}</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {orbit(middle, s.orbitMiddle, -75)}
          {orbit(inner, "", -90)}
          <div className={s.core}>
            <Image src="/sofia/sofia-debout.webp" alt="Sofia" width={306} height={924} sizes="300px" />
          </div>
        </div>
      </div>
    </section>
  );
}
