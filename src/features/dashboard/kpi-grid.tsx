"use client";

import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { cn, formatCurrency, formatNumber, formatPercent, formatRoas } from "@/lib/utils";
import type { DashboardTotals } from "@/types";

interface KpiDef {
  label: string;
  value: string;
  delta?: number;
  invertGood?: boolean; // for CPA, lower is better
}

function Delta({ value, invertGood }: { value: number; invertGood?: boolean }) {
  if (Math.abs(value) < 0.05) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground">
        <Minus className="h-3 w-3" /> flat
      </span>
    );
  }
  const isGood = invertGood ? value < 0 : value > 0;
  const Icon = value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium font-tabular", isGood ? "text-success" : "text-destructive")}>
      <Icon className="h-3 w-3" />
      {formatPercent(value, { signed: true })}
    </span>
  );
}

export function KpiGrid({ totals }: { totals: DashboardTotals }) {
  const kpis: KpiDef[] = [
    { label: "Spend", value: formatCurrency(totals.spend, { compact: true }), delta: totals.spendDelta },
    { label: "Revenue", value: formatCurrency(totals.revenue, { compact: true }), delta: totals.revenueDelta },
    { label: "Profit", value: formatCurrency(totals.profit, { compact: true }), delta: totals.profitDelta },
    { label: "ROAS", value: formatRoas(totals.roas), delta: totals.roasDelta },
    { label: "Leads", value: formatNumber(totals.conversions, { compact: true }) },
    { label: "CPA", value: formatCurrency(totals.cpa), delta: totals.cpaDelta, invertGood: true },
    { label: "CTR", value: `${totals.ctr.toFixed(2)}%` },
    { label: "CPC", value: formatCurrency(totals.cpc) },
    { label: "Active Campaigns", value: String(totals.activeCampaigns) },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {kpis.map((kpi) => (
        <Card key={kpi.label} className="p-4">
          <p className="text-xs text-muted-foreground">{kpi.label}</p>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-semibold text-foreground font-tabular">{kpi.value}</span>
            {kpi.delta !== undefined && <Delta value={kpi.delta} invertGood={kpi.invertGood} />}
          </div>
        </Card>
      ))}
    </div>
  );
}
