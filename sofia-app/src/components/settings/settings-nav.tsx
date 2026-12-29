"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/settings", label: "Établissement" },
  { href: "/settings/sofia", label: "SOFIA" },
  { href: "/settings/calendars", label: "Agendas" },
  { href: "/settings/account", label: "Mon compte" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Paramètres" className="mb-8 flex overflow-x-auto overflow-y-hidden border-b border-border sm:gap-1">
      {LINKS.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-2 pb-3 sm:px-3 text-sm font-medium transition-colors",
              active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
