import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRoas } from "@/lib/utils";
import type { CampaignWithMetrics } from "@/types";

interface OpportunitiesPanelProps {
  campaigns: CampaignWithMetrics[];
}

function recommendationFor(roas: number): string {
  if (roas >= 4.5) return "Increase budget by 25%";
  if (roas >= 3.5) return "Increase budget by 20%";
  return "Increase budget by 10%";
}

export function OpportunitiesPanel({ campaigns }: OpportunitiesPanelProps) {
  const opportunities = campaigns.filter((c) => c.roas >= 3).sort((a, b) => b.roas - a.roas).slice(0, 5);

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-1.5 space-y-0">
        <TrendingUp className="h-3.5 w-3.5 text-success" />
        <CardTitle>Opportunities</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 pt-0">
        {opportunities.length === 0 ? (
          <EmptyState title="No scaling opportunities right now" description="Campaigns need a 3.0x+ ROAS to surface here." className="py-8" />
        ) : (
          opportunities.map((c) => (
            <Link
              key={c.id}
              href={`/campaigns/${c.id}`}
              className="block rounded-md border border-success/20 bg-success/5 p-3 transition-colors hover:bg-success/10"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-foreground">{c.name}</p>
                <span className="font-mono text-sm font-semibold text-success font-tabular">{formatRoas(c.roas)} ROAS</span>
              </div>
              <p className="mt-1 text-xs text-success">Recommendation: {recommendationFor(c.roas)}</p>
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  );
}
