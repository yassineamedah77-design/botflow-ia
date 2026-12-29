import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { COPY } from "@/lib/employes-copy";
import { FOUNDER, ORG, ORG_REF, SITE_URL } from "@/lib/organization";
import { cal } from "./cal";
import { Footer } from "./footer";
import { mono, sans, serif } from "./fonts";
import { Nav } from "./interactive";
import "./employes.css";

export type ArticleSection = { id: string; title: string; body: ReactNode };
export type Article = {
  path: string;
  /** Balise title, sans la marque : le gabarit du site l'ajoute. */
  title: string;
  description: string;
  h1: string;
  crumb: string;
  /** Réponse directe, en 40 à 60 mots. */
  lead: string;
  published: string;
  updated: string;
  sections: ArticleSection[];
  faqTitle: string;
  faq: { q: string; a: string }[];
  sources: { label: string; href: string }[];
  end: { title: string; body: string };
  campaign: string;
};

/** Titres : un mot composé (« no-show ») ne se coupe pas en fin de ligne. */
const whole = (t: string) => t.split(/(\S+-\S+)/).map((w, i) => (i % 2 ? <span key={i} style={{ whiteSpace: "nowrap" }}>{w}</span> : w));

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function articleMetadata(a: Article): Metadata {
  const title = `${a.title} | BotFlow IA`;
  return {
    title: { absolute: title },
    description: a.description,
    alternates: { canonical: a.path },
    openGraph: {
      title,
      description: a.description,
      url: `${SITE_URL}${a.path}`,
      siteName: "BotFlow IA",
      locale: "fr_FR",
      type: "article",
      publishedTime: a.published,
      modifiedTime: a.updated,
      images: ["/opengraph-image"],
    },
  };
}

function jsonLd(a: Article) {
  const url = `${SITE_URL}${a.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ORG,
      FOUNDER,
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline: a.h1,
        description: a.description,
        inLanguage: "fr",
        mainEntityOfPage: url,
        image: `${SITE_URL}/opengraph-image`,
        datePublished: a.published,
        dateModified: a.updated,
        author: { "@id": FOUNDER["@id"] },
        publisher: ORG_REF,
        citation: a.sources.map((s) => s.href),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Employé IA", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: a.crumb, item: url },
        ],
      },
      { "@type": "FAQPage", "@id": `${url}#faq`, inLanguage: "fr", mainEntity: a.faq.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) },
    ],
  };
}

/** Tableau lisible sur téléphone : chaque ligne devient un bloc, avec le nom de la colonne devant la valeur. */
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="em-table">
      <table>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(([first, ...rest], i) => (
            <tr key={i}>
              <th scope="row">{first}</th>
              {rest.map((cell, k) => <td key={k} data-label={`${head[k + 1]} :`}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Page de fond en français (agent IA, assistant IA), au style de la landing. */
export function ArticlePage({ a }: { a: Article }) {
  const c = COPY.fr;
  return (
    <div className={`em-page ${sans.variable} ${mono.variable} ${serif.variable}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(a)).replace(/</g, "\\u003c") }} />
      <a href="#contenu" className="em-skip">Aller au contenu</a>
      <Nav nav={c.nav} locale="fr" calendly={cal(a.campaign)} home="/" />
      <main>
        <header className="em-dark em-art-hero">
          <div className="em-wrap">
            <nav className="em-crumbs" aria-label="Fil d'Ariane"><Link href="/">Employé IA</Link><span aria-hidden>/</span><span aria-current="page">{a.crumb}</span></nav>
            <h1 className="em-display">{whole(a.h1)}</h1>
            <p className="em-lead">{a.lead}</p>
            <p className="em-byline">Par {FOUNDER.name}, fondateur de BotFlow IA. Mis à jour le <time dateTime={a.updated}>{day(a.updated)}</time>.</p>
          </div>
        </header>
        <div className="em-light">
          <div id="contenu" className="em-wrap em-art">
            <article className="em-prose">
              {a.sections.map((s) => <section key={s.id} id={s.id}><h2>{whole(s.title)}</h2>{s.body}</section>)}
              <section id="questions">
                <h2>{whole(a.faqTitle)}</h2>
                <div className="em-faq">
                  {a.faq.map((i) => <details key={i.q}><summary>{i.q}</summary><p>{i.a}</p></details>)}
                </div>
              </section>
              <section id="sources">
                <h2>Sources</h2>
                <ul>{a.sources.map((s) => <li key={s.href}><a href={s.href} target="_blank" rel="noopener">{s.label}</a></li>)}</ul>
              </section>
            </article>
            <aside className="em-art-side">
              <nav aria-label="Sommaire">
                <p>Sur cette page</p>
                <ul>
                  {a.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{whole(s.title)}</a></li>)}
                  <li><a href="#questions">{whole(a.faqTitle)}</a></li>
                </ul>
              </nav>
              <div className="em-askcard">
                <span className="em-studio"><Image src="/sofia/sofia-portable.webp" alt="" width={806} height={1000} sizes="140px" /></span>
                <div>
                  <p><strong>Sofia</strong>{c.demo.status}</p>
                  <Link href="/#demo" className="em-btn em-btn-ink em-btn-sm">{c.hero.primary} <ArrowUpRight size={15} aria-hidden /></Link>
                </div>
              </div>
            </aside>
          </div>
        </div>
        <section className="em-dark em-art-end" aria-labelledby="fin">
          <div className="em-wrap">
            <h2 id="fin" className="em-h2 is-line">{a.end.title}</h2>
            <p className="em-body-lg">{a.end.body}</p>
            <p>
              <a href={cal(a.campaign)} className="em-btn em-btn-hot em-btn-lg" target="_blank" rel="noopener">{c.hero.secondary} <ArrowUpRight size={16} aria-hidden /></a>
              <Link href="/#demo" className="em-btn em-btn-line em-btn-lg">{c.hero.primary}</Link>
            </p>
          </div>
        </section>
      </main>
      <Footer f={c.footer} />
    </div>
  );
}
