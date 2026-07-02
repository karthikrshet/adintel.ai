import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import type { CampaignWithMetrics } from "@/types";
import type { Insight } from "@prisma/client";

interface ProblemsPanelProps {
  campaigns: CampaignWithMetrics[];
  insights: (Insight & { campaign: { id: string; name: string; platform: string } | null })[];
}

function likelyCause(campaign: CampaignWithMetrics, matchedReason?: string | null): string {
  if (matchedReason) return matchedReason;
  if (campaign.ctr < 2) return "Creative fatigue — CTR has fallen below the healthy range for this vertical.";
  if (campaign.conversionRate < 2) return "Landing page or offer mismatch — clicks aren't converting at the usual rate.";
  return "Audience saturation — the current targeting has likely been exhausted.";
}

export function ProblemsPanel({ campaigns, insights }: ProblemsPanelProps) {
  const problems = campaigns.filter((c) => c.roas < 2).sort((a, b) => a.roas - b.roas).slice(0, 5);

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-1.5 space-y-0">
        <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
        <CardTitle>Problems</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 pt-0">
        {problems.length === 0 ? (
          <EmptyState title="No problem campaigns right now" description="Every active campaign is above a 2.0x ROAS floor." className="py-8" />
        ) : (
          problems.map((c) => {
            const matched = insights.find((i) => i.campaignId === c.id);
            return (
              <Link
                key={c.id}
                href={`/campaigns/${c.id}`}
                className="block rounded-md border border-destructive/20 bg-destructive/5 p-3 transition-colors hover:bg-destructive/10"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground">{c.name}</p>
                  <span className="font-mono text-sm font-semibold text-destructive font-tabular">{c.roas.toFixed(2)}x ROAS</span>
                </div>
                <p className="mt-1 text-xs text-foreground">CPA at ${c.cpa.toFixed(0)}, well below breakeven</p>
                <p className="mt-1 text-xs text-destructive">Likely cause: {likelyCause(c, matched?.reason)}</p>
              </Link>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
