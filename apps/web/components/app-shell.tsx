"use client";

import { BarChart3, FolderKanban, History, MessageSquare, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/reports", label: "报表", icon: BarChart3 },
  { href: "/projects", label: "项目", icon: FolderKanban },
  { href: "/", label: "对话", icon: MessageSquare },
  { href: "/history", label: "历史", icon: History },
  { href: "/settings", label: "设置", icon: Settings },
];

export function AppNavLinks({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className={cn("grid gap-1", compact && "grid-cols-5 gap-0")}>
      {navItems.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/"
            ? pathname === "/" || pathname.startsWith("/chat")
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-background hover:text-foreground",
              active && "bg-background text-foreground shadow-sm ring-1 ring-border",
              compact && "justify-center px-2 text-xs",
            )}
          >
            <Icon className="size-4" />
            <span className={compact ? "sr-only sm:not-sr-only" : ""}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[linear-gradient(180deg,var(--background)_0%,var(--muted)_100%)]">
      <div className="flex min-h-dvh">
        <aside className="hidden w-60 shrink-0 border-r bg-muted/55 p-3 md:block">
          <div className="mb-5 rounded-md border bg-background px-3 py-3 shadow-sm">
            <div className="text-sm font-semibold">Activity Intelligence</div>
            <div className="mt-1 text-xs text-muted-foreground">Evidence-backed workspace</div>
          </div>
          <AppNavLinks />
        </aside>
        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 border-b bg-background/90 px-4 py-3 backdrop-blur">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
              <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-normal">
                {title}
              </h1>
              <div className="shrink-0 md:hidden">
                <AppNavLinks compact />
              </div>
            </div>
          </header>
          <div className="mx-auto max-w-6xl px-4 py-6 lg:py-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
