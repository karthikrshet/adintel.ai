import Link from "next/link";
import { AlertTriangle, Info, Sparkles, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import type { Insight, InsightSeverity } from "@prisma/client";

type InsightWithCampaign = Insight & { campaign: { id: string; name: string; platform: string } | null };

const SEVERITY_META: Record<InsightSeverity, { icon: typeof AlertTriangle; className: string; label: string }> = {
  CRITICAL: { icon: AlertTriangle, className: "text-destructive bg-destructive/10", label: "Critical" },
  WARNING: { icon: AlertTriangle, className: "text-warning bg-warning/10", label: "Warning" },
  OPPORTUNITY: { icon: TrendingUp, className: "text-primary bg-primary/10", label: "Opportunity" },
  INFO: { icon: Info, className: "text-muted-foreground bg-surface-raised", label: "Info" },
};

export function BudgetAlertsPanel({ insights }: { insights: InsightWithCampaign[] }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-1.5 space-y-0">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <CardTitle>Budget Alerts &amp; AI Insights</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        {insights.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No active insights"
            description="Run an AI analysis pass to surface scaling opportunities and risks."
            className="py-8"
          />
        ) : (
          insights.slice(0, 6).map((insight) => {
            const meta = SEVERITY_META[insight.severity];
            const Icon = meta.icon;
            return (
              <Link
                key={insight.id}
                href={insight.campaign ? `/campaigns/${insight.campaign.id}` : "/campaigns"}
                className="flex gap-3 rounded-md p-2.5 transition-colors hover:bg-surface-raised"
              >
                <div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", meta.className)}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="truncate text-sm font-medium text-foreground">{insight.title}</p>
                  <p className="text-xs text-muted-foreground"><span className="text-foreground/70">Observation:</span> {insight.body}</p>
                  {insight.reason && (
                    <p className="text-xs text-muted-foreground"><span className="text-foreground/70">Reason:</span> {insight.reason}</p>
                  )}
                  {insight.recommendedAction && (
                    <p className="text-xs font-medium text-primary">Action: {insight.recommendedAction}</p>
                  )}
                  {insight.estimatedImpact && (
                    <p className="text-xs font-medium text-success">Estimated Impact: {insight.estimatedImpact}</p>
                  )}
                </div>
              </Link>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
