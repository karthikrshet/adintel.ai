"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, TrendingUp, X } from "lucide-react";
import {
  LayoutDashboard,
  Megaphone,
  Sparkles,
  MessagesSquare,
  FileText,
  Plug,
  Settings,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/budget-agent", label: "Budget Agent", icon: Wallet },
  { href: "/creative-lab", label: "Creative Lab", icon: Sparkles },
  { href: "/copilot", label: "AI Copilot", icon: MessagesSquare },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

// The desktop Sidebar is `hidden md:flex` — on a phone there is otherwise
// zero way to move between Dashboard/Campaigns/Copilot/etc. This is the
// mobile equivalent: a full-screen drawer triggered from the topbar,
// sharing the same nav item list so the two never drift apart.
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground md:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-4.5 w-4.5" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-border bg-background shadow-2xl">
            <div className="flex h-14 items-center justify-between px-5">
              <div className="flex items-center gap-2">
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/15">
                  <TrendingUp className="h-3.5 w-3.5 text-primary" strokeWidth={2.25} />
                </div>
                <span className="text-sm font-semibold tracking-tight text-foreground">AdIntel AI</span>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-0.5 px-3 py-2">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors",
                      active ? "bg-surface-raised text-foreground" : "text-muted-foreground hover:bg-surface-raised/60 hover:text-foreground"
                    )}
                  >
                    <Icon className={cn("h-4.5 w-4.5", active ? "text-primary" : "text-muted-foreground")} strokeWidth={1.9} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
