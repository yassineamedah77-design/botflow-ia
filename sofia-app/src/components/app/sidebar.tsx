"use client";

import { cn } from "cn";
import { CheckIcon, ChevronsUpDownIcon, LogOutIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import type * as React from "react";

import { Logo, SofiaMark } from "@/components/brand/logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABELS, type Permission, type Role } from "@/lib/auth/roles";
import { initials } from "@/lib/format";
import type { ShellFeed } from "@/server/services/shell";

import { NAVIGATION, type ChannelKey, type ChannelStatus, type NavItem } from "./navigation";
import { StatusDot } from "./status-dot";

export interface ShellData {
  user: { name: string; email: string };
  role: Role;
  permissions: Permission[];
  organization: { id: string; name: string; sofiaStatus: "INACTIVE" | "ACTIVE" | "PAUSED" };
  organizations: Array<{ id: string; name: string; role: Role }>;
  channels: Record<ChannelKey, ChannelStatus>;
  /** Notification bell and Inbox badge, as rendered by the server. */
  feed: ShellFeed;
}

export interface ShellActions {
  switchOrganization: (organizationId: string) => Promise<void>;
  signOut: () => Promise<void>;
  markNotificationsRead: (ids?: string[]) => Promise<void>;
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  active,
  channelStatus,
  badge,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  channelStatus?: ChannelStatus;
  /** Unread conversations, on the Inbox entry. */
  badge?: number;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-foreground/75 transition-colors duration-150 outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring lg:h-8",
        active && "bg-sidebar-accent font-medium text-foreground shadow-sm ring-1 ring-foreground/6 hover:bg-sidebar-accent",
      )}
    >
      <Icon className={cn("size-4 shrink-0 transition-colors", active ? "text-foreground" : "text-foreground/50 group-hover:text-foreground/80")} />
      <span className="flex-1 truncate">{item.label}</span>
      {badge ? (
        <span className="rounded-full bg-sofia-strong px-1.5 py-0.5 text-[0.6875rem] leading-none font-medium text-white tabular-nums">
          <span aria-hidden>{badge > 99 ? "99+" : badge}</span>
          <span className="sr-only">
            , {badge} conversation{badge > 1 ? "s" : ""} non lue{badge > 1 ? "s" : ""}
          </span>
        </span>
      ) : null}
      {channelStatus ? <StatusDot status={channelStatus} /> : null}
    </Link>
  );
}

function OrganizationSwitcher({ data, actions }: { data: ShellData; actions: ShellActions }) {
  const [pending, startTransition] = useTransition();
  const others = data.organizations.filter((organization) => organization.id !== data.organization.id);

  const trigger = (
    <>
      <span
        className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground/8 text-[0.6875rem] font-semibold text-foreground/80"
        aria-hidden
      >
        {initials(data.organization.name)}
      </span>
      <span className="min-w-0 flex-1 text-left leading-tight">
        <span className="block truncate text-sm font-medium text-foreground">{data.organization.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{ROLE_LABELS[data.role]}</span>
      </span>
    </>
  );

  if (others.length === 0) {
    return <div className="flex items-center gap-2.5 px-2.5 py-1.5">{trigger}</div>;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pending}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      >
        {trigger}
        <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel>Établissements</DropdownMenuLabel>
        <DropdownMenuGroup>
          {data.organizations.map((organization) => (
            <DropdownMenuItem
              key={organization.id}
              onSelect={() => {
                if (organization.id === data.organization.id) return;
                startTransition(() => actions.switchOrganization(organization.id));
              }}
            >
              <span className="flex-1 truncate">{organization.name}</span>
              {organization.id === data.organization.id ? <CheckIcon className="size-4" aria-hidden /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SOFIA_STATUS = {
  ACTIVE: { label: "SOFIA est active", detail: "Elle répond 24 h/24", dot: "bg-success", pulse: true },
  PAUSED: { label: "SOFIA est en pause", detail: "Les réponses automatiques sont suspendues", dot: "bg-warning", pulse: false },
  INACTIVE: { label: "SOFIA n'est pas activée", detail: "Configuration en cours", dot: "bg-sand-strong", pulse: false },
} as const;

function SofiaStatus({ status }: { status: ShellData["organization"]["sofiaStatus"] }) {
  const copy = SOFIA_STATUS[status];
  return (
    <Link
      href="/settings/sofia"
      className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 leading-tight transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
    >
      <span className="relative shrink-0">
        <SofiaMark className={cn(status !== "ACTIVE" && "opacity-60 grayscale")} />
        <span className="absolute -right-0.5 -bottom-0.5 flex size-2.5">
          {copy.pulse ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-success/50" /> : null}
          <span className={cn("relative inline-flex size-2.5 rounded-full ring-2 ring-sidebar", copy.dot)} />
        </span>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[0.8125rem] font-medium text-foreground">{copy.label}</span>
        <span className="block truncate text-xs text-muted-foreground">{copy.detail}</span>
      </span>
    </Link>
  );
}

function UserMenu({ data, actions }: { data: ShellData; actions: ShellActions }) {
  const [pending, startTransition] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left leading-tight transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        aria-label="Menu du compte"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[0.6875rem] font-medium text-primary-foreground">
          {initials(data.user.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.8125rem] font-medium text-foreground">{data.user.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{data.user.email}</span>
        </span>
        <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuItem asChild>
          <Link href="/settings/account">
            <UserRoundIcon aria-hidden />
            Mon compte
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={pending} onSelect={() => startTransition(() => actions.signOut())}>
          <LogOutIcon aria-hidden />
          Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SidebarContent({
  data,
  actions,
  inboxUnread,
  bell,
  onNavigate,
}: {
  data: ShellData;
  actions: ShellActions;
  inboxUnread: number;
  /** The notification bell, next to the logo (the mobile header has its own). */
  bell?: React.ReactNode;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const permissions = new Set(data.permissions);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 px-3 pt-4 pb-3">
        <div className="flex min-h-9 items-center justify-between gap-2 pr-0.5 pl-2.5">
          <Link href="/dashboard" onClick={onNavigate} className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring">
            <Logo />
          </Link>
          {bell}
        </div>
        <OrganizationSwitcher data={data} actions={actions} />
      </div>
      <nav aria-label="Navigation principale" className="flex-1 space-y-4 overflow-y-auto px-3 pt-1 pb-4">
        {NAVIGATION.map((section, index) => {
          const items = section.items.filter((item) => !item.permission || permissions.has(item.permission));
          if (items.length === 0) return null;
          return (
            <div key={section.title ?? index} className="space-y-0.5">
              {section.title ? (
                <p className="px-2.5 pb-1 text-xs text-muted-foreground">{section.title}</p>
              ) : index > 0 ? (
                <div className="mx-2.5 mb-2.5 border-t border-sidebar-border" aria-hidden />
              ) : null}
              {items.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  active={isActive(pathname, item.href)}
                  channelStatus={item.channel ? data.channels[item.channel] : undefined}
                  badge={item.href === "/inbox" ? inboxUnread : undefined}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          );
        })}
      </nav>
      <div className="space-y-0.5 border-t border-sidebar-border px-3 pt-2.5 pb-3">
        <SofiaStatus status={data.organization.sofiaStatus} />
        <UserMenu data={data} actions={actions} />
      </div>
    </div>
  );
}
