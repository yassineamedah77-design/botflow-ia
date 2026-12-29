import type { Metadata } from "next";
import Image from "next/image";
import { ArrowDown, ArrowUpRight, Check } from "lucide-react";
import { COPY, plain } from "@/lib/employes-copy";
import type { Locale } from "@/lib/employes-types";
import { FOUNDER, ORG, ORG_REF, SITE_URL } from "@/lib/organization";
import { DemoProvider } from "./demo-context";
import { About } from "./about";
import { Beams } from "./beams";
import { Benefits } from "./benefits";
import { BrandDefs } from "./brands";
import { CrewArc } from "./crew";
import { mono, sans, serif } from "./fonts";
import { Dashboard } from "./dashboard";
import { DemoChat, Nav } from "./interactive";
import { Limits } from "./limits";
import { Results } from "./results";
import { Services } from "./services";
import { ValueCalc } from "./value";
import { cal } from "./cal";
import { ContactForm, TopicLink } from "./contact-form";
import { Footer } from "./footer";
import { LitGrid, OnView, Staircase, StickyCta, Words } from "./fx";
import { ToolsOrbit } from "@/components/sections/ToolsOrbit";
import "./employes.css";

const PATH: Record<Locale, string> = { fr: "/", pt: "/pt", en: "/en" };
const HTML_LANG: Record<Locale, string> = { fr: "fr", pt: "pt-PT", en: "en" };
const OG_LOCALE: Record<Locale, string> = { fr: "fr_FR", pt: "pt_PT", en: "en_GB" };

export function employesMetadata(locale: Locale): Metadata {
  const m = COPY[locale].meta;
  const url = `${SITE_URL}${PATH[locale]}`;
  return {
    title: { absolute: m.title },
    description: m.description,
    alternates: {
      canonical: PATH[locale],
      languages: { fr: "/", "pt-PT": "/pt", en: "/en", "x-default": "/" },
    },
    openGraph: { title: m.title, description: m.description, url, siteName: "BotFlow IA", locale: OG_LOCALE[locale], type: "website" },
    twitter: { card: "summary_large_image", title: m.title, description: m.description },
  };
}

const SERVICE: Record<Locale, { type: string; audience: string; setup: string; monthly: string }> = {
  fr: { type: "Employée IA pour les entreprises", audience: "PME, commerces et indépendants", setup: "Installation", monthly: "Abonnement mensuel" },
  pt: { type: "Funcionária IA para empresas", audience: "PME, comércio e profissionais independentes", setup: "Instalação", monthly: "Assinatura mensal" },
  en: { type: "AI employee for small businesses", audience: "Small businesses, shops and independents", setup: "Setup", monthly: "Monthly subscription" },
};

function jsonLd(locale: Locale) {
  const c = COPY[locale];
  const s = SERVICE[locale];
  const url = `${SITE_URL}${PATH[locale]}`;
  const offer = (name: string, price: number, monthly = false) => ({
    "@type": "Offer",
    name,
    url: `${url}#tarifs`,
    priceSpecification: {
      "@type": monthly ? "UnitPriceSpecification" : "PriceSpecification",
      price,
      priceCurrency: "EUR",
      valueAddedTaxIncluded: false,
      ...(monthly && { unitCode: "MON" }),
    },
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      { ...ORG, description: c.footer.line },
      FOUNDER,
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: "BotFlow IA", url: `${SITE_URL}/`, publisher: ORG_REF, inLanguage: ["fr", "pt-PT", "en"] },
      {
        "@type": "WebPage",
        "@id": `${url}#page`,
        url,
        name: c.meta.title,
        description: c.meta.description,
        inLanguage: HTML_LANG[locale],
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@id": `${url}#sofia` },
      },
      {
        "@type": "Service",
        "@id": `${url}#sofia`,
        name: "Sofia",
        serviceType: s.type,
        description: c.meta.description,
        provider: ORG_REF,
        audience: { "@type": "BusinessAudience", audienceType: s.audience },
        areaServed: ["FR", "PT"],
        offers: [
          offer(`${c.pricing.pilot.name} (${s.setup})`, 990),
          offer(`${c.pricing.standard.name} (${s.setup})`, 1490),
          offer(s.monthly, 290, true),
        ],
      },
      {
        "@type": "Service",
        "@id": `${url}#sur-mesure`,
        name: c.pricing.custom.name,
        serviceType: c.pricing.custom.name,
        description: c.pricing.custom.what,
        provider: ORG_REF,
        audience: { "@type": "BusinessAudience", audienceType: s.audience },
        areaServed: ["FR", "PT"],
        offers: [offer(`${c.pricing.custom.name} (${s.setup})`, 1490), offer(s.monthly, 290, true)],
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        inLanguage: HTML_LANG[locale],
        mainEntity: [
          { q: plain(c.about.title), a: c.about.body.join(" ") },
          { q: c.about.compare, a: c.about.kinds.map((k) => `${k.name} : ${k.what} ${k.example}`).join(" ") },
          ...c.faq.items,
        ].map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
      },
    ],
  };
}

/** « 990 € HT d'installation » : le montant en grand, le reste à côté. */
function Price({ text }: { text: string }) {
  const m = text.match(/^(€?\d[\d\u00a0\u202f.,]*(?:\s?€)?)\s*(.*)$/);
  return <p className="em-price"><span className="em-price-big">{m ? m[1].trim().replace(" ", "\u00a0") : text}</span> {m && <span>{m[2]}</span>}</p>;
}

export function EmployesLanding({ locale }: { locale: Locale }) {
  const c = COPY[locale];
  const h = c.hero;
  return (
    <div lang={HTML_LANG[locale]} className={`em-page ${sans.variable} ${mono.variable} ${serif.variable}`}>
      {/* Placée dans <head> par React : Bing lit la langue ici, la balise <html> étant commune aux trois versions. */}
      <meta httpEquiv="content-language" content={HTML_LANG[locale]} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(locale)).replace(/</g, "\\u003c") }} />
      <BrandDefs />
      <a href="#demo" className="em-skip">{h.primary}</a>
      <Nav nav={c.nav} locale={locale} calendly={cal("employes-audit")} />

      <DemoProvider demo={c.demo} lowerSlot={locale !== "en"}>
        <main id="top">
          {/* 1 — Haut de page : promesse, faisceaux, choix du métier et services en arc */}
          <section id="accueil" className="em-dark em-hero" aria-labelledby="em-h1">
            <Beams />
            <div className="em-wrap em-hero-head">
              <h1 id="em-h1" className="em-display"><span className="em-h1-topic">{h.topic}</span> <Words text={h.title} /></h1>
              <p className="em-lead">{h.lead}</p>
              <a href={cal("employes-audit")} className="em-btn em-btn-hot em-btn-lg em-hero-cta" target="_blank" rel="noopener">{h.secondary} <ArrowUpRight size={16} aria-hidden /></a>
              <p className="em-spots"><a href="#tarifs"><i aria-hidden />{h.spots}</a></p>
            </div>
            <CrewArc crew={c.crew} />
          </section>

          {/* 2 — Bénéfices en cartes qui s'ouvrent une par une */}
          <Results c={c.results} locale={locale} />

          {/* 3 — Outils en orbite */}
          <ToolsOrbit c={c.orbit} />

          {/* 4 — Bénéfices chiffrés */}
          <Benefits c={c.benefits} locale={locale} />

          {/* 5 — Valeur des messages, d'après les chiffres du visiteur */}
          <ValueCalc c={c.value} locale={locale} href={cal("employes-calcul")} />

          {/* 6 — Démo live et tableau de bord alimenté en direct */}
          <section id="demo" className="em-light em-section em-tight em-demo" aria-labelledby="em-demo-title">
            <div className="em-wrap">
              <div className="em-head">
                <OnView id="em-demo-title" className="em-h2"><Words text={c.demo.title} /></OnView>
                <p className="em-body-lg">{c.demo.lead}</p>
              </div>
              <div className="em-demo-grid">
                <DemoChat d={c.demo} crmLabel={c.crm.see} />
                <div id="crm" className="em-crm-col">
                  <h3 className="em-h3">{c.crm.title}</h3>
                  <p className="em-muted">{c.crm.lead}</p>
                  <Dashboard c={c.crm} business={c.demo.clinicName} locale={locale} />
                </div>
              </div>
            </div>
          </section>

          {/* 7 — Services : tous compris, chacun avec son interrupteur */}
          <section id="employes" className="em-light em-section em-tight has-bans" aria-labelledby="em-team">
            <div className="em-wrap">
              <div className="em-svc-title">
                <OnView id="em-team" className="em-h2 is-line"><Words text={c.team.title} /></OnView>
                <p className="em-body-lg">{c.team.lead}</p>
              </div>
              <Services crew={c.crew} c={c.team} demoLabel={h.primary} />
            </div>
            <Limits c={c.team} pause={c.crew.pause} play={c.crew.play} />
          </section>

          {/* 8 — Étapes */}
          <section className="em-dark em-section" aria-labelledby="em-steps">
            <div className="em-wrap">
              <OnView id="em-steps" className="em-h2"><Words text={c.steps.title} /></OnView>
              <Staircase steps={c.steps} status={c.demo.status} />
            </div>
          </section>

          {/* 9 — Tarifs : panneau noir posé sur la page claire */}
          <section id="tarifs" className="em-light em-pricing" aria-labelledby="em-pricing">
            <div className="em-dark em-inset">
              <div className="em-wrap">
                <div className="em-center">
                  <OnView id="em-pricing" className="em-h2"><Words text={c.pricing.title} /></OnView>
                  <p className="em-body-lg">{c.pricing.lead}</p>
                </div>
                <div className="em-plans">
                  <article className="em-plan is-pilot">
                    <h3>{c.pricing.pilot.name} <span className="em-seats">{c.pricing.pilot.seats}</span></h3>
                    <p className="em-plan-what">{c.pricing.pilot.what}</p>
                    <div>
                      <Price text={c.pricing.pilot.setup} />
                      <p className="em-was"><s>{c.pricing.pilot.setupWas}</s></p>
                    </div>
                    <p className="em-price-month">{c.pricing.pilot.monthly}</p>
                    <a href={cal("employes-pilote")} className="em-btn em-btn-hot em-btn-lg" target="_blank" rel="noopener">{c.pricing.pilot.cta} <ArrowUpRight size={16} aria-hidden /></a>
                    <p className="em-terms">{c.pricing.pilot.terms}</p>
                  </article>
                  <article className="em-plan">
                    <h3>{c.pricing.standard.name}</h3>
                    <p className="em-plan-what">{c.pricing.standard.what}</p>
                    <Price text={c.pricing.standard.setup} />
                    <p className="em-price-month">{c.pricing.standard.monthly}</p>
                    <a href={cal("employes-standard")} className="em-btn em-btn-line em-btn-lg" target="_blank" rel="noopener">{c.pricing.standard.cta} <ArrowUpRight size={16} aria-hidden /></a>
                    <p className="em-terms">{c.pricing.standard.terms} {c.pricing.vatNote}</p>
                  </article>
                  <article className="em-plan">
                    <h3>{c.pricing.custom.name}</h3>
                    <p className="em-plan-what">{c.pricing.custom.what}</p>
                    <Price text={c.pricing.custom.setup} />
                    <p className="em-price-month">{c.pricing.custom.monthly}</p>
                    <TopicLink topic={c.final.form.topics[2]} className="em-btn em-btn-line em-btn-lg">{c.pricing.custom.cta} <ArrowDown size={16} aria-hidden /></TopicLink>
                    <p className="em-terms">{c.pricing.custom.terms} {c.pricing.vatNote}</p>
                  </article>
                  <div className="em-plan em-included">
                    <h3>{c.pricing.includedTitle}</h3>
                    <ul>{c.pricing.included.map((t) => <li key={t}><Check size={16} strokeWidth={2.2} aria-hidden />{t}</li>)}</ul>
                    <ul className="em-extras">{c.pricing.extras.map((t) => <li key={t}>{t}</li>)}</ul>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 10 — Définition et comparatif */}
          <About c={c.about} />

          {/* 11 — FAQ */}
          <section id="faq" className="em-light em-section em-faq-section" aria-labelledby="em-faq">
            <div className="em-wrap em-split">
              <div className="em-faq-side">
                <OnView id="em-faq" className="em-h2"><Words text={c.faq.title} /></OnView>
                <div className="em-askcard">
                  <span className="em-studio"><Image src="/sofia/sofia-portable.webp" alt="" width={806} height={1000} sizes="140px" /></span>
                  <div>
                    <p><strong>Sofia</strong>{c.demo.status}</p>
                    <a href="#demo" className="em-btn em-btn-ink em-btn-sm">{h.primary} <ArrowUpRight size={15} aria-hidden /></a>
                  </div>
                </div>
              </div>
              <div className="em-faq">
                {c.faq.items.map((i, k) => (
                  <details key={i.q} open={k === 0}><summary>{i.q}</summary><p>{i.a}</p></details>
                ))}
              </div>
            </div>
          </section>

          {/* 12 — Contact */}
          <section id="contact" className="em-dark em-final" aria-labelledby="em-final">
            <LitGrid />
            <div className="em-wrap em-split">
              <div>
                <OnView id="em-final" className="em-h2"><Words text={c.final.title} /></OnView>
                <p className="em-body-lg">{c.final.body}</p>
              </div>
              <ContactForm f={c.final.form} privacyLabel={c.footer.privacy} />
            </div>
          </section>
        </main>
      </DemoProvider>

      <StickyCta line={c.sticky.line} cta={c.sticky.cta} href={cal("employes-barre")} />

      <Footer f={c.footer} />
    </div>
  );
}
