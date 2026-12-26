"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type * as React from "react";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import { NotificationBell, useShellFeed } from "./notification-bell";
import { SidebarContent, type ShellActions, type ShellData } from "./sidebar";

/**
 * Application frame. On desktop the sidebar lies on the canvas and the page is
 * a sheet of paper beside it; on tablet and mobile the page takes the screen
 * and the sidebar becomes a drawer.
 */
export function AppShell({
  data,
  actions,
  banner,
  children,
}: {
  data: ShellData;
  actions: ShellActions;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // One feed for both bells (sidebar on desktop, header on mobile): a single poll.
  const { feed, refresh, read } = useShellFeed(data.feed, actions.markNotificationsRead);
  const bell = (align: "start" | "end") => <NotificationBell feed={feed} onOpen={() => void refresh()} onRead={read} align={align} />;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:bg-canvas">
      <aside className="sticky top-0 hidden h-dvh bg-sidebar lg:block">
        <SidebarContent data={data} actions={actions} inboxUnread={feed.inboxUnread} bell={bell("start")} />
      </aside>

      {/* A page rendering [data-fullbleed] (the inbox) fills the sheet: it scrolls inside, not the document. */}
      <div className="flex min-h-dvh min-w-0 flex-col bg-background has-[[data-fullbleed]]:h-dvh lg:my-2 lg:mr-2 lg:min-h-[calc(100dvh-1rem)] lg:overflow-clip lg:rounded-2xl lg:shadow-sm lg:ring-1 lg:ring-foreground/6 lg:has-[[data-fullbleed]]:h-[calc(100dvh-1rem)]">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur-md lg:hidden">
          <Link href="/dashboard" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Logo size="sm" />
          </Link>
          <div className="flex items-center gap-1">
            {bell("end")}
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Ouvrir le menu">
                  <MenuIcon />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[18rem] max-w-[85vw] gap-0 border-sidebar-border bg-sidebar p-0">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SheetDescription className="sr-only">Accès aux modules de SOFIA</SheetDescription>
                <SidebarContent data={data} actions={actions} inboxUnread={feed.inboxUnread} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
          </div>
        </header>

        {banner}

        <main id="main" className="min-h-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-9 has-[[data-fullbleed]]:p-0">
          <div className="mx-auto w-full max-w-[72rem] animate-in duration-200 fade-in has-[[data-fullbleed]]:h-full has-[[data-fullbleed]]:max-w-none">{children}</div>
        </main>
      </div>
    </div>
  );
}
