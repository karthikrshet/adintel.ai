import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard-data";
import { KpiGrid } from "@/features/dashboard/kpi-grid";
import { CampaignListPanel } from "@/features/dashboard/campaign-list-panel";
import { OpportunitiesPanel } from "@/features/dashboard/opportunities-panel";
import { ProblemsPanel } from "@/features/dashboard/problems-panel";
import { BudgetAlertsPanel } from "@/features/dashboard/budget-alerts-panel";
import { RefreshInsightsButton } from "@/features/dashboard/refresh-insights-button";
import { DateRangeSelector } from "@/features/dashboard/date-range-selector";
import { CsvUploadDialog } from "@/features/campaigns/csv-upload-dialog";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import { SpendTrendChart } from "@/components/charts/spend-trend-chart";
import { RoasTrendChart } from "@/components/charts/roas-trend-chart";
import { ConversionTrendChart } from "@/components/charts/conversion-trend-chart";
import { PlatformBreakdownChart } from "@/components/charts/platform-breakdown-chart";
import { Sparkles, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const session = await getServerSession(authOptions);
  const organizationId = session!.user.organizationId;

  const resolvedSearchParams = await searchParams;
  const rawDays = Number(resolvedSearchParams.days);
  const windowDays: 7 | 14 | 30 = rawDays === 7 ? 7 : rawDays === 14 ? 14 : 30;

  const { totals, trend, platformBreakdown, topPerforming, underperforming, insights } = await getDashboardData(organizationId, windowDays);
  const hasAnyCampaigns = totals.activeCampaigns > 0 || topPerforming.length > 0 || underperforming.length > 0;
  const topInsight = insights[0] ?? null;

  if (!hasAnyCampaigns) {
    return (
      <div className="mx-auto max-w-[1400px] p-6">
        <EmptyState
          icon={Upload}
          title="No campaign data yet"
          description="Upload a CSV or open Demo Mode to see AdIntel AI in action."
          className="py-24"
          action={
            <div className="mt-2 flex items-center gap-2">
              <CsvUploadDialog trigger={<button className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">Upload CSV</button>} />
              <Link href="/demo" className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-raised">
                Open Demo Mode
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Good morning. Here&apos;s what needs your attention.</h1>
          <p className="text-sm text-muted-foreground">
            Last {windowDays} days vs. prior {windowDays} — AI-flagged opportunities and risks, not just charts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Suspense><DateRangeSelector /></Suspense>
          <CsvUploadDialog />
          <RefreshInsightsButton />
        </div>
      </div>

      <KpiGrid totals={totals} />

      {/* Top AI insight — lead with the most important finding before any chart */}
      {topInsight && (
        <div className="rounded-xl border border-primary/20 bg-gradient-to-br from-primary/10 via-surface to-surface p-5 sm:p-6">
          <div className="flex items-center gap-2 text-xs font-medium text-primary">
            <Sparkles className="h-3.5 w-3.5" /> AI flagged this
          </div>
          <p className="mt-2 text-base font-medium text-foreground sm:text-lg">{topInsight.title}</p>
          <div className={cn("mt-3 grid grid-cols-1 gap-2", topInsight.estimatedImpact ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
            <div className="rounded-lg bg-surface-raised/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Observation</p>
              <p className="mt-1 text-sm text-foreground">{topInsight.body}</p>
            </div>
            <div className="rounded-lg bg-surface-raised/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Reason</p>
              <p className="mt-1 text-sm text-foreground">{topInsight.reason ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">Action</p>
              <p className="mt-1 text-sm font-medium text-primary">{topInsight.recommendedAction ?? "—"}</p>
            </div>
            {topInsight.estimatedImpact && (
              <div className="rounded-lg border border-success/30 bg-success/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-success font-medium">Expected Financial Impact</p>
                <p className="mt-1 text-sm font-bold text-success">{topInsight.estimatedImpact}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Opportunities & Problems — decisions first, before charts */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Opportunities &amp; Problems</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <OpportunitiesPanel campaigns={topPerforming} />
          <ProblemsPanel campaigns={underperforming} insights={insights} />
        </div>
      </section>

      {/* Charts — context after decisions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Spend Trend</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <SpendTrendChart data={trend} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Platform Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <PlatformBreakdownChart data={platformBreakdown} />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>ROAS Trend</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <RoasTrendChart data={trend} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Conversion Trend</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <ConversionTrendChart data={trend} />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <CampaignListPanel title="Top Performing" campaigns={topPerforming} variant="top" />
        <CampaignListPanel title="Underperforming" campaigns={underperforming} variant="under" />
        <BudgetAlertsPanel insights={insights} />
      </div>
    </div>
  );
}

