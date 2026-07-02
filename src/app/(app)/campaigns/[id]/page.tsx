import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { withComputedMetrics } from "@/types";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/empty-state";
import { SpendTrendChart } from "@/components/charts/spend-trend-chart";
import { RoasTrendChart } from "@/components/charts/roas-trend-chart";
import { formatCurrency, formatRoas, platformLabel } from "@/lib/utils";
import { AnalyzeCampaignButton } from "@/features/campaigns/analyze-campaign-button";
import { Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  const organizationId = session!.user.organizationId;

  const campaign = await db.campaign.findFirst({
    where: { id, organizationId },
    include: {
      adSets: { include: { ads: true } },
      metrics: { orderBy: { date: "asc" } },
      insights: { orderBy: { createdAt: "desc" }, take: 10 },
      analyses: { orderBy: { createdAt: "desc" }, take: 3 },
    },
  });

  if (!campaign) notFound();

  const computed = withComputedMetrics(campaign);
  const trend = campaign.metrics.map((m) => ({
    date: m.date.toISOString().slice(0, 10),
    spend: m.spend,
    revenue: m.revenue,
    conversions: m.conversions,
    roas: m.spend > 0 ? m.revenue / m.spend : 0,
    cpa: m.conversions > 0 ? m.spend / m.conversions : 0,
  }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <Link href="/campaigns" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> Back to campaigns
      </Link>

      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">{campaign.name}</h1>
            <Badge variant="outline">{platformLabel(campaign.platform)}</Badge>
            <Badge variant={campaign.status === "ACTIVE" ? "success" : "secondary"}>{campaign.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{campaign.vertical} · Daily budget {formatCurrency(campaign.dailyBudget ?? 0)}</p>
        </div>
        <AnalyzeCampaignButton campaignId={campaign.id} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Spend", value: formatCurrency(computed.spend, { compact: true }) },
          { label: "Revenue", value: formatCurrency(computed.revenue, { compact: true }) },
          { label: "ROAS", value: formatRoas(computed.roas) },
          { label: "CPA", value: formatCurrency(computed.cpa) },
          { label: "CTR", value: `${computed.ctr.toFixed(2)}%` },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-3.5">
            <p className="text-xs text-muted-foreground">{kpi.label}</p>
            <p className="mt-1 font-mono text-lg font-semibold text-foreground font-tabular">{kpi.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Spend — Last 30 Days</CardTitle></CardHeader>
          <CardContent className="pt-0"><SpendTrendChart data={trend} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>ROAS — Last 30 Days</CardTitle></CardHeader>
          <CardContent className="pt-0"><RoasTrendChart data={trend} /></CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center gap-1.5 space-y-0">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <CardTitle>AI Insights</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            {campaign.insights.length === 0 ? (
              <EmptyState icon={Sparkles} title="No insights yet" description="Run an AI analysis to get a root-cause read on this campaign." className="py-8" />
            ) : (
              campaign.insights.map((insight) => (
                <div key={insight.id} className="rounded-md border border-border p-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={insight.severity === "CRITICAL" ? "destructive" : insight.severity === "WARNING" ? "warning" : insight.severity === "OPPORTUNITY" ? "default" : "secondary"}>
                      {insight.severity}
                    </Badge>
                    <p className="text-sm font-medium text-foreground">{insight.title}</p>
                  </div>
                  <div className="mt-1.5 space-y-1 text-xs">
                    <p className="text-muted-foreground"><span className="text-foreground/70 font-medium">Observation:</span> {insight.body}</p>
                    {insight.reason && (
                      <p className="text-muted-foreground"><span className="text-foreground/70 font-medium">Reason:</span> {insight.reason}</p>
                    )}
                    {insight.recommendedAction && (
                      <p className="font-medium text-primary"><span className="font-medium">Action:</span> {insight.recommendedAction}</p>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Ad Sets</CardTitle></CardHeader>
          <CardContent className="space-y-2 pt-0">
            {campaign.adSets.length === 0 ? (
              <EmptyState title="No ad sets" className="py-8" />
            ) : (
              campaign.adSets.map((adSet) => (
                <div key={adSet.id} className="flex items-center justify-between rounded-md border border-border p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">{adSet.name}</p>
                    <p className="text-xs text-muted-foreground">{adSet.targeting}</p>
                  </div>
                  <span className="font-mono text-sm text-foreground font-tabular">{formatCurrency(adSet.spend, { compact: true })}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
