"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Megaphone,
  Sparkles,
  MessagesSquare,
  FileText,
  Plug,
  Settings,
  TrendingUp,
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

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface/60 md:flex">
      <div className="flex h-14 items-center gap-2 px-5">
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/15">
          <TrendingUp className="h-3.5 w-3.5 text-primary" strokeWidth={2.25} />
        </div>
        <span className="text-sm font-semibold tracking-tight text-foreground">AdIntel AI</span>
      </div>

      <nav className="flex-1 space-y-0.5 px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                active
                  ? "bg-surface-raised text-foreground"
                  : "text-muted-foreground hover:bg-surface-raised/60 hover:text-foreground"
              )}
            >
              <Icon
                className={cn("h-4 w-4 transition-colors", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")}
                strokeWidth={1.9}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border px-3 py-3">
        <div className="rounded-md bg-surface-raised/60 px-3 py-2.5">
          <p className="text-xs font-medium text-foreground">Demo Media Co.</p>
          <p className="font-mono text-[11px] text-muted-foreground font-tabular">Scale plan</p>
        </div>
      </div>
    </aside>
  );
}
