import type { LandingCopy } from "@/lib/employes-types";

export function Footer({ f }: { f: LandingCopy["footer"] }) {
  return (
    <footer className="em-dark em-footer">
      <p className="em-wrap em-wordmark" aria-hidden>BotFlow <span className="em-dim">IA</span></p>
      <div className="em-wrap em-footer-row">
        <p>{f.line}</p>
        <nav aria-label={f.legal}>
          {f.links.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
          <a href="/mentions-legales">{f.legal}</a>
          <a href="/politique-confidentialite">{f.privacy}</a>
          <a href="/cgv">{f.terms}</a>
        </nav>
      </div>
    </footer>
  );
}
