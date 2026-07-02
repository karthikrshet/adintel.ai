"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/primitives";
import { cn, formatCurrency, formatRoas, platformLabel } from "@/lib/utils";
import type { CampaignWithMetrics } from "@/types";
import { Megaphone } from "lucide-react";

type SortKey = "spend" | "roas" | "cpa" | "ctr" | "conversions";

const STATUS_COLORS: Record<string, "success" | "secondary" | "outline" | "destructive"> = {
  ACTIVE: "success",
  PAUSED: "secondary",
  ENDED: "outline",
  DRAFT: "outline",
};

export function CampaignsTable() {
  const [campaigns, setCampaigns] = useState<CampaignWithMetrics[] | null>(null);
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState<string>("all");
  const [status, setStatus] = useState<string>("all");
  const [sort, setSort] = useState<SortKey>("spend");
  const [order, setOrder] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (platform !== "all") params.set("platform", platform);
    if (status !== "all") params.set("status", status);
    if (search) params.set("search", search);
    params.set("sort", sort);
    params.set("order", order);

    const timeout = setTimeout(() => {
      fetch(`/api/campaigns?${params.toString()}`, { signal: controller.signal })
        .then((res) => res.json())
        .then((data) => setCampaigns(data.campaigns ?? []))
        .catch(() => {});
    }, 200); // debounce search typing

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [search, platform, status, sort, order]);

  function toggleSort(key: SortKey) {
    if (sort === key) {
      setOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setSort(key);
      setOrder("desc");
    }
  }

  const columns: { key: SortKey; label: string }[] = [
    { key: "spend", label: "Spend" },
    { key: "roas", label: "ROAS" },
    { key: "cpa", label: "CPA" },
    { key: "ctr", label: "CTR" },
    { key: "conversions", label: "Conversions" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search campaigns…" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={platform} onValueChange={setPlatform}>
          <SelectTrigger className="w-36"><SelectValue placeholder="Platform" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All platforms</SelectItem>
            <SelectItem value="META">Meta</SelectItem>
            <SelectItem value="GOOGLE">Google</SelectItem>
            <SelectItem value="TIKTOK">TikTok</SelectItem>
            <SelectItem value="TABOOLA">Taboola</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-32"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="PAUSED">Paused</SelectItem>
            <SelectItem value="ENDED">Ended</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-raised/50 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2.5 font-medium">Campaign</th>
              <th className="px-4 py-2.5 font-medium">Platform</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              {columns.map((col) => (
                <th key={col.key} className="px-4 py-2.5 font-medium">
                  <button className="flex items-center gap-1 hover:text-foreground" onClick={() => toggleSort(col.key)}>
                    {col.label} <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {campaigns === null &&
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b border-border/60">
                  <td className="px-4 py-3" colSpan={8}>
                    <Skeleton className="h-4 w-full" />
                  </td>
                </tr>
              ))}
            {campaigns?.length === 0 && (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    icon={Megaphone}
                    title="No campaigns match your filters"
                    description="Try clearing filters, or upload a CSV / open Demo Mode to load sample data."
                    className="border-none"
                  />
                </td>
              </tr>
            )}
            {campaigns?.map((c) => (
              <tr key={c.id} className="border-b border-border/60 transition-colors last:border-0 hover:bg-surface-raised/40">
                <td className="max-w-[240px] px-4 py-3">
                  <Link href={`/campaigns/${c.id}`} className="truncate font-medium text-foreground hover:text-primary block">
                    {c.name}
                  </Link>
                  <span className="text-xs text-muted-foreground">{c.vertical}</span>
                </td>
                <td className="px-4 py-3">
                  <Badge variant="outline">{platformLabel(c.platform)}</Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={STATUS_COLORS[c.status]}>{c.status}</Badge>
                </td>
                <td className="px-4 py-3 font-mono text-xs font-tabular">{formatCurrency(c.spend, { compact: true })}</td>
                <td className={cn("px-4 py-3 font-mono text-xs font-tabular font-medium", c.roas >= 3 ? "text-success" : c.roas < 1.5 ? "text-destructive" : "text-foreground")}>
                  {formatRoas(c.roas)}
                </td>
                <td className="px-4 py-3 font-mono text-xs font-tabular">{formatCurrency(c.cpa)}</td>
                <td className="px-4 py-3 font-mono text-xs font-tabular">{c.ctr.toFixed(2)}%</td>
                <td className="px-4 py-3 font-mono text-xs font-tabular">{c.conversions.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
