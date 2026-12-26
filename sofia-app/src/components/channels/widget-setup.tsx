import { cn } from "cn";
import { CheckIcon, ChevronDownIcon, ExternalLinkIcon, MailIcon } from "lucide-react";
import Link from "next/link";

import { saveWidgetSiteAction } from "@/app/(app)/channels/actions";
import { CopyButton } from "@/components/channels/copy-button";
import { WidgetSiteForm } from "@/components/channels/widget-site-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { installationMessage, widgetSnippet } from "@/lib/widget-install";

/*
 * Putting SOFIA on the establishment's website, for someone who has never seen
 * a line of code: her address, a code to copy, and who to send it to.
 */

const GUIDES = [
  { site: "WordPress", steps: "Installez l'extension gratuite WPCode. Ouvrez « Code Snippets », puis « Header & Footer », et collez le code dans la case « Footer »." },
  { site: "Wix", steps: "Ouvrez « Paramètres », puis « Code personnalisé », et ajoutez le code à la fin du « Body », sur toutes les pages. Il faut une offre Wix payante." },
  { site: "Webflow", steps: "Ouvrez les réglages du site, puis « Custom code », collez le code dans « Footer code » et publiez le site." },
  { site: "Shopify", steps: "Ouvrez « Boutique en ligne », puis « Thèmes » et « Modifier le code ». Dans le fichier theme.liquid, collez le code juste avant </body>." },
];

function Step({ number, done, title, last, children }: { number: number; done?: boolean; title: string; last?: boolean; children: React.ReactNode }) {
  return (
    <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
      {last ? null : <span className="absolute top-10 bottom-[-1.75rem] left-4 w-px -translate-x-1/2 bg-border" aria-hidden />}
      <span
        className={cn(
          "flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
          done ? "bg-success text-white" : "bg-foreground text-background",
        )}
        aria-hidden
      >
        {done ? <CheckIcon className="size-4" /> : number}
      </span>
      <div className="grid min-w-0 gap-3">
        <h3 className="flex min-h-8 items-center text-[0.9375rem] font-semibold tracking-tight">
          <span className="sr-only">Étape {number} : </span>
          {title}
          {done ? <span className="sr-only"> (fait)</span> : null}
        </h3>
        {children}
      </div>
    </li>
  );
}

const TITLE = "Ajouter SOFIA à votre site";

export function WidgetSetup({
  origin,
  publicId,
  domains,
  installed,
  canEdit,
}: {
  origin: string;
  publicId: string;
  domains: string[];
  /** The bubble has been seen on the website. */
  installed: boolean;
  canEdit: boolean;
}) {
  const snippet = widgetSnippet(origin, publicId);
  const message = installationMessage({ snippet, site: domains[0] ?? null });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{TITLE}</CardTitle>
        <CardDescription>Une bulle de discussion s&apos;affiche en bas de vos pages, et SOFIA répond à vos visiteuses. À faire une seule fois.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-7 pt-1">
          <Step number={1} done={domains.length > 0} title="Indiquez votre site">
            <WidgetSiteForm action={saveWidgetSiteAction} domains={domains} canEdit={canEdit} />
          </Step>

          <Step number={2} done={installed} title="Copiez ce code">
            <p className="text-sm leading-relaxed text-muted-foreground">
              C&apos;est la prise qui branche SOFIA sur votre site. Vous n&apos;avez rien à y comprendre ni à y changer, et il ne contient aucun secret.
            </p>
            <pre className="rounded-xl bg-[#171415] p-4 font-mono text-[0.8125rem] leading-relaxed break-all whitespace-pre-wrap text-[#f3efe9]">
              <code data-testid="widget-snippet">{snippet}</code>
            </pre>
            <CopyButton text={snippet} done="Code copié." variant="outline" className="w-full sm:w-fit">
              Copier le code
            </CopyButton>
          </Step>

          <Step number={3} done={installed} title="Collez-le dans votre site" last>
            <div className="rounded-xl bg-muted p-4">
              <p className="text-sm font-medium">Quelqu&apos;un s&apos;occupe de votre site ?</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Envoyez-lui ce message : le code et les explications sont déjà dedans.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <a href={`mailto:?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(message.body)}`} className={buttonVariants({})}>
                  <MailIcon aria-hidden />
                  Envoyer par email
                </a>
                <CopyButton text={message.body} done="Message copié : collez-le dans WhatsApp ou un SMS." variant="outline">
                  Copier le message
                </CopyButton>
              </div>
            </div>
            <details className="group rounded-xl border border-border">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                Je m&apos;en occupe moi-même
                <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
              </summary>
              <dl className="grid gap-4 border-t border-border px-4 py-4 text-sm">
                {GUIDES.map(({ site, steps }) => (
                  <div key={site}>
                    <dt className="font-medium">{site}</dt>
                    <dd className="mt-0.5 leading-relaxed text-muted-foreground">{steps}</dd>
                  </div>
                ))}
                <div>
                  <dt className="font-medium">Un autre site</dt>
                  <dd className="mt-0.5 leading-relaxed text-muted-foreground">Collez le code sur toutes les pages, juste avant &lt;/body&gt;.</dd>
                </div>
              </dl>
            </details>
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
              {installed ? "SOFIA est bien sur votre site." : "Ouvrez ensuite votre site : dès que la bulle apparaît, cette page affiche « Connecté »."}
            </p>
          </Step>
        </ol>
      </CardContent>
    </Card>
  );
}

const PREVIEW_STEPS = [
  "Vous indiquez l'adresse de votre site.",
  "Vous collez une ligne de code, ou vous l'envoyez à la personne qui s'occupe de votre site.",
  "La bulle apparaît sur vos pages, et SOFIA répond à vos visiteuses.",
];

/** The same card on the public demo: how it will go, and SOFIA to try right away. No code to take away. */
export function WidgetDemoSetup({ organizationName, siteHref }: { organizationName: string; siteHref: string }) {
  return (
    <Card data-testid="widget-demo-setup">
      <CardHeader>
        <CardTitle>{TITLE}</CardTitle>
        <CardDescription>Avec votre abonnement, SOFIA s&apos;installe ici sur votre site. Ça se fait une seule fois, en trois étapes.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <ol className="grid gap-3">
          {PREVIEW_STEPS.map((step, index) => (
            <li key={step} className="flex gap-3 text-sm leading-relaxed">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums" aria-hidden>
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-3 rounded-xl bg-muted p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="block font-medium text-foreground">Testez-la maintenant</span>
            Dans cette démo, SOFIA est déjà sur le site de {organizationName}.
          </p>
          <Link href={siteHref} className={buttonVariants({ className: "shrink-0" })}>
            <ExternalLinkIcon aria-hidden />
            Écrire à SOFIA
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
