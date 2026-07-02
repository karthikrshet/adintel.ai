import Link from "next/link";
import { ArrowRight, Sparkles, TrendingUp } from "lucide-react";
import { getDashboardData, getOrCreateDemoOrganization } from "@/lib/dashboard-data";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { KpiGrid } from "@/features/dashboard/kpi-grid";
import { OpportunitiesPanel } from "@/features/dashboard/opportunities-panel";
import { ProblemsPanel } from "@/features/dashboard/problems-panel";
import { SpendTrendChart } from "@/components/charts/spend-trend-chart";
import { RoasTrendChart } from "@/components/charts/roas-trend-chart";
import { PlatformBreakdownChart } from "@/components/charts/platform-breakdown-chart";
import { DemoCopilotWidget } from "@/features/demo/demo-copilot-widget";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DemoPage() {
  const org = await getOrCreateDemoOrganization();
  const { totals, trend, platformBreakdown, topPerforming, underperforming, insights } = await getDashboardData(org.id);
  const topInsight = insights[0] ?? null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Demo banner */}
      <div className="sticky top-0 z-10 border-b border-border bg-primary/10 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-6 py-2.5">
          <div className="flex items-center gap-2 text-xs text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span className="font-medium">Demo Mode</span>
            <span className="text-muted-foreground">— viewing live sample data for Demo Media Co. No account required.</span>
          </div>
          <Link href="/login">
            <Button size="sm">
              Sign in with Google <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] space-y-8 p-6">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/15">
            <TrendingUp className="h-3.5 w-3.5 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-foreground">See what AdIntel AI catches — before you connect anything</h1>
            <p className="text-sm text-muted-foreground">18 real-shaped campaigns across Meta, Google, TikTok, and Taboola. 30 days of history. Zero setup.</p>
          </div>
        </div>

        <KpiGrid totals={totals} />

        {/* Above-the-fold proof: the single most important thing the AI
            already found, before any chart or table. This is the actual
            differentiator — lead with it, don't make a visitor dig for it. */}
        {topInsight && (
          <div className="rounded-xl border border-primary/20 bg-gradient-to-br from-primary/10 via-surface to-surface p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" /> AI already found this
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
            <p className="mt-3 text-xs text-muted-foreground">
              Found automatically, in seconds, the moment the pattern appeared — not after a buyer happened to
              notice it days later and re-check five tabs to confirm.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Spend Trend</CardTitle></CardHeader>
            <CardContent className="pt-0"><SpendTrendChart data={trend} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Platform Breakdown</CardTitle></CardHeader>
            <CardContent className="pt-0"><PlatformBreakdownChart data={platformBreakdown} /></CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle>ROAS Trend</CardTitle></CardHeader>
          <CardContent className="pt-0"><RoasTrendChart data={trend} /></CardContent>
        </Card>

        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Opportunities &amp; Problems</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <OpportunitiesPanel campaigns={topPerforming} />
            <ProblemsPanel campaigns={underperforming} insights={insights} />
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">AI Copilot</h2>
            <p className="mt-1 text-sm text-muted-foreground">Ask it anything about this account — it reads the real numbers below and answers with them, not a guess.</p>
          </div>
          <DemoCopilotWidget />
        </section>

        <div className="flex flex-col items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 px-6 py-10 text-center">
          <p className="text-base font-medium text-foreground">This is what your team sees after connecting real ad accounts.</p>
          <Link href="/login">
            <Button size="lg">
              Get started free <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
