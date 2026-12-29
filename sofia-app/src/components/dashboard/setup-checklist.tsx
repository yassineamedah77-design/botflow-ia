import { cn } from "cn";
import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Link from "next/link";

import { AnimatedCircularProgressBar } from "@/components/magicui/animated-circular-progress-bar";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { isSoon, SETUP_ITEMS, setupProgress, type SetupChecklistState } from "@/lib/onboarding";

/** Onboarding checklist (specification §15), computed from real data only. */
export function SetupChecklist({ state, className }: { state: SetupChecklistState; className?: string }) {
  const { done, total } = setupProgress(state);
  const percent = Math.round((done / total) * 100);

  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">Checklist</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {done}/{total}
        </p>
      </div>
      <Progress value={percent} className="mt-2 h-1.5" aria-label={`Progression : ${percent} %`} />
      <ol className="mt-4 space-y-2.5">
        {SETUP_ITEMS.map((item) => {
          const checked = state[item.key];
          return (
            <li key={item.key} className="flex items-center gap-2.5 text-[0.8125rem]">
              <span
                className={cn(
                  "flex size-4.5 shrink-0 items-center justify-center rounded-full border",
                  checked ? "border-success bg-success text-white" : "border-input bg-card",
                )}
                aria-hidden
              >
                {checked ? <CheckIcon className="size-3" strokeWidth={3} /> : null}
              </span>
              <Link
                href={`/onboarding/${item.step}`}
                className={cn("flex-1 underline-offset-4 hover:underline", checked ? "text-foreground" : "text-muted-foreground")}
              >
                {item.label}
                <span className="sr-only">{checked ? " — terminé" : " — à faire"}</span>
              </Link>
              {isSoon(item, state) && !checked ? <span className="text-[0.6875rem] text-muted-foreground">Bientôt</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Compact progress card for the dashboard, until everything is set up. */
export function SetupProgress({ state }: { state: SetupChecklistState }) {
  const { done, total, next } = setupProgress(state);
  const percent = Math.round((done / total) * 100);
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-muted p-4 sm:flex-row sm:items-center sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span className="relative shrink-0" aria-hidden>
          <AnimatedCircularProgressBar
            value={percent}
            gaugePrimaryColor="var(--sofia)"
            gaugeSecondaryColor="var(--sand)"
            className="size-12 text-[0px]"
          />
          <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">
            {done}/{total}
          </span>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Mise en route de SOFIA</p>
          <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
            {done} étape{done > 1 ? "s" : ""} sur {total} validée{done > 1 ? "s" : ""} d&apos;après votre configuration réelle.
            {next ? (
              <>
                {" "}
                Prochaine étape : <span className="font-medium text-foreground">{next.label}</span>
                {isSoon(next, state) ? " (bientôt)" : ""}.
              </>
            ) : null}
          </p>
        </div>
      </div>
      <Link href={next ? `/onboarding/${next.step}` : "/onboarding/welcome"} className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}>
        Continuer la mise en route
        <ArrowRightIcon aria-hidden />
      </Link>
    </div>
  );
}
