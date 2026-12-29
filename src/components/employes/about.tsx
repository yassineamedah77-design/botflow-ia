import { ArrowUpRight } from "lucide-react";
import type { LandingCopy } from "@/lib/employes-types";
import { OnView, Words } from "./fx";

/** « Qu'est-ce qu'un employé IA ? » : définition à gauche, comparatif à droite. Le comparatif est un vrai tableau, lu tel quel par les moteurs. */
export function About({ c }: { c: LandingCopy["about"] }) {
  return (
    <section id="employe-ia" className="em-light em-section em-tight em-about" aria-labelledby="em-about">
      <div className="em-wrap em-split">
        <div>
          <OnView id="em-about" className="em-h2"><Words text={c.title} /></OnView>
          {c.body.map((p) => <p key={p} className="em-about-text">{p}</p>)}
          {c.links.length > 0 && (
            <p className="em-about-links">
              {c.links.map((l) => <a key={l.href} href={l.href}>{l.label} <ArrowUpRight size={16} aria-hidden /></a>)}
            </p>
          )}
        </div>
        <div>
          <h3 id="em-kinds">{c.compare}</h3>
          <table className="em-kinds" aria-labelledby="em-kinds">
            <tbody>
              {c.kinds.map((k) => (
                <tr key={k.name}>
                  <th scope="row">{k.name}</th>
                  <td>{k.what} <span>{k.example}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
