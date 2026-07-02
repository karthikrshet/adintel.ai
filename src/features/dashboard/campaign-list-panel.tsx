import Link from "next/link";
import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency, formatRoas, platformLabel } from "@/lib/utils";
import type { CampaignWithMetrics } from "@/types";

interface CampaignListPanelProps {
  title: string;
  campaigns: CampaignWithMetrics[];
  variant: "top" | "under";
}

export function CampaignListPanel({ title, campaigns, variant }: CampaignListPanelProps) {
  const Icon = variant === "top" ? TrendingUp : TrendingDown;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-1.5">
          <Icon className={variant === "top" ? "h-3.5 w-3.5 text-success" : "h-3.5 w-3.5 text-destructive"} />
          {title}
        </CardTitle>
        <Link href="/campaigns" className="flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
          View all <ArrowUpRight className="h-3 w-3" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-1 pt-0">
        {campaigns.length === 0 ? (
          <EmptyState title="No campaigns to show" className="py-8" />
        ) : (
          campaigns.slice(0, 5).map((c) => (
            <Link
              key={c.id}
              href={`/campaigns/${c.id}`}
              className="flex items-center justify-between rounded-md px-2 py-2 text-sm transition-colors hover:bg-surface-raised"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">{c.name}</p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                    {platformLabel(c.platform)}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground font-tabular">{formatCurrency(c.spend, { compact: true })} spend</span>
                </div>
              </div>
              <span
                className={
                  "ml-3 shrink-0 font-mono text-sm font-semibold font-tabular " +
                  (c.roas >= 3 ? "text-success" : c.roas < 1.5 ? "text-destructive" : "text-foreground")
                }
              >
                {formatRoas(c.roas)}
              </span>
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  );
}
