"use client";

import { useEffect, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, CircleSlash, Loader2, MinusCircle, Wallet } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/primitives";
import { cn, formatCurrency, formatRoas, platformLabel } from "@/lib/utils";
import type { BudgetRecommendation } from "@/types";

const KIND_META = {
  INCREASE_BUDGET: { icon: ArrowUpCircle, label: "Increase Budget", className: "text-success bg-success/10" },
  DECREASE_BUDGET: { icon: ArrowDownCircle, label: "Decrease Budget", className: "text-warning bg-warning/10" },
  PAUSE: { icon: CircleSlash, label: "Pause", className: "text-destructive bg-destructive/10" },
  MAINTAIN: { icon: MinusCircle, label: "Maintain", className: "text-muted-foreground bg-surface-raised" },
} as const;

export function BudgetRecommendations() {
  const [recs, setRecs] = useState<BudgetRecommendation[] | null>(null);
  const [decided, setDecided] = useState<Record<string, "accept" | "dismiss">>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/budget-agent/recommendations")
      .then((res) => res.json())
      .then((data) => setRecs(data.recommendations ?? []))
      .catch(() => setError("Couldn't load recommendations."));
  }, []);

  async function decide(rec: BudgetRecommendation, action: "accept" | "dismiss") {
    setDecided((prev) => ({ ...prev, [rec.campaignId]: action }));
    try {
      await fetch("/api/budget-agent/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: rec.campaignId, campaignName: rec.campaignName, action }),
      });
    } catch {
      // Non-fatal: the UI already reflects the decision optimistically.
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-foreground">
        <span className="font-medium text-primary">Recommendation-only:</span> AdIntel AI never changes a live budget automatically. Every action here requires your explicit accept.
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      {recs === null &&
        Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}

      {recs?.length === 0 && (
        <EmptyState icon={Wallet} title="No active campaigns to evaluate" description="Connect an ad account or activate a campaign to get budget recommendations." />
      )}

      {recs?.map((rec) => {
        const meta = KIND_META[rec.kind];
        const Icon = meta.icon;
        const decision = decided[rec.campaignId];
        return (
          <Card key={rec.campaignId} className={cn(decision === "dismiss" && "opacity-50")}>
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div className="flex items-start gap-3">
                <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md", meta.className)}>
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle>{rec.campaignName}</CardTitle>
                  <div className="mt-1 flex items-center gap-1.5">
                    <Badge variant="outline">{platformLabel(rec.platform)}</Badge>
                    <span className="font-mono text-[11px] text-muted-foreground font-tabular">
                      {formatRoas(rec.metrics.roas)} ROAS · {formatCurrency(rec.metrics.cpa)} CPA
                    </span>
                  </div>
                </div>
              </div>
              <Badge className={meta.className}>{meta.label}{rec.changePercent !== 0 && ` ${rec.changePercent > 0 ? "+" : ""}${rec.changePercent}%`}</Badge>
            </CardHeader>
            <CardContent className="pt-0 space-y-2">
              <p className="text-sm text-foreground">{rec.reasoning}</p>
              {rec.estimatedImpact && (
                <div className="text-xs font-semibold text-success">
                  Estimated Impact: {rec.estimatedImpact}
                </div>
              )}
              <div className="mt-3 flex items-center justify-between">
                <span className="font-mono text-[11px] text-muted-foreground font-tabular">Confidence: {(rec.confidence * 100).toFixed(0)}%</span>
                {decision ? (
                  <Badge variant={decision === "accept" ? "success" : "secondary"}>
                    {decision === "accept" ? "Accepted" : "Dismissed"}
                  </Badge>
                ) : (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => decide(rec, "dismiss")}>Dismiss</Button>
                    <Button size="sm" onClick={() => decide(rec, "accept")}>Accept</Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
