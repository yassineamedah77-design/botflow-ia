"use client";

import { cn } from "cn";
import { CalendarCheckIcon, GlobeIcon, RefreshCcwIcon, UserCheckIcon } from "lucide-react";
import { useRef } from "react";
import type * as React from "react";

import { InstagramIcon, WhatsAppIcon } from "@/components/brand/channel-icons";
import { AnimatedBeam } from "@/components/magicui/animated-beam";

import { LogoSymbol } from "./logo";

function Node({ ref, icon: Icon, label, className }: { ref: React.Ref<HTMLLIElement>; icon: React.ComponentType<{ className?: string }>; label: string; className?: string }) {
  return (
    <li ref={ref} className={cn("relative z-10 flex h-11 items-center gap-2.5 rounded-full bg-[#5c2633] pr-4 pl-3.5 text-sm font-medium whitespace-nowrap text-white", className)}>
      <Icon className="size-4 text-wine-accent" />
      {label}
    </li>
  );
}

/** What SOFIA does, on the wine surface: messages come in by three channels, results go out. */
export function FlowDiagram({ className }: { className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const sofia = useRef<HTMLSpanElement>(null);
  const whatsapp = useRef<HTMLLIElement>(null);
  const instagram = useRef<HTMLLIElement>(null);
  const website = useRef<HTMLLIElement>(null);
  const booked = useRef<HTMLLIElement>(null);
  const recovered = useRef<HTMLLIElement>(null);
  const returned = useRef<HTMLLIElement>(null);

  // One light at a time crosses the whole picture: a message comes in, a result goes out.
  const cycle = { duration: 2.8, repeatDelay: 4.4, ease: "linear" as const };
  const beam = { containerRef: container, pathColor: "#ffffff", pathOpacity: 0.18, pathWidth: 2, gradientStartColor: "#ff9b75", gradientStopColor: "#ffd9c9", ...cycle };
  const turn = (index: number) => 0.4 + (index * (cycle.duration + cycle.repeatDelay)) / 3;

  return (
    <div ref={container} className={cn("relative flex items-center justify-between", className)}>
      <ul className="flex flex-col items-start gap-7" aria-label="Vos canaux">
        <Node ref={whatsapp} icon={WhatsAppIcon} label="WhatsApp" />
        <Node ref={instagram} icon={InstagramIcon} label="Instagram" />
        <Node ref={website} icon={GlobeIcon} label="Site web" />
      </ul>
      <span ref={sofia} className="relative z-10 flex size-20 items-center justify-center rounded-full bg-white">
        <LogoSymbol className="size-11" />
        <span className="sr-only">SOFIA répond et transforme ces messages en :</span>
      </span>
      <ul className="flex flex-col items-start gap-7" aria-label="Ce que SOFIA en fait">
        <Node ref={booked} icon={CalendarCheckIcon} label="Rendez-vous pris" />
        <Node ref={recovered} icon={UserCheckIcon} label="Absente replacée" />
        <Node ref={returned} icon={RefreshCcwIcon} label="Cliente revenue" />
      </ul>

      <AnimatedBeam {...beam} fromRef={whatsapp} toRef={sofia} curvature={-24} delay={turn(0)} />
      <AnimatedBeam {...beam} fromRef={sofia} toRef={booked} curvature={48} delay={turn(0)} />
      <AnimatedBeam {...beam} fromRef={instagram} toRef={sofia} delay={turn(1)} />
      <AnimatedBeam {...beam} fromRef={sofia} toRef={recovered} delay={turn(1)} />
      <AnimatedBeam {...beam} fromRef={website} toRef={sofia} curvature={24} delay={turn(2)} />
      <AnimatedBeam {...beam} fromRef={sofia} toRef={returned} curvature={-48} delay={turn(2)} />
    </div>
  );
}
