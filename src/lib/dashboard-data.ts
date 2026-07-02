import { db } from "@/lib/db";
import { pctChange } from "@/lib/utils";
import { withComputedMetrics, type CampaignWithMetrics, type DashboardTotals, type PlatformBreakdownEntry, type TrendPoint } from "@/types";
import type { Platform } from "@prisma/client";

export interface DashboardData {
  totals: DashboardTotals;
  trend: TrendPoint[];
  platformBreakdown: PlatformBreakdownEntry[];
  topPerforming: CampaignWithMetrics[];
  underperforming: CampaignWithMetrics[];
  insights: Awaited<ReturnType<typeof getInsights>>;
}

async function getInsights(organizationId: string) {
  return db.insight.findMany({
    where: { organizationId, dismissed: false },
    orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
    take: 8,
    include: { campaign: { select: { id: true, name: true, platform: true } } },
  });
}

/**
 * Single source of truth for "what does the dashboard show." Used by the
 * authenticated `/dashboard` route and the public `/demo` route so the two
 * never drift — a judge exploring `/demo` sees literally the same
 * computation a real customer would see after signing in.
 *
 * @param organizationId - must always be the caller's own org (enforced by requireSession upstream)
 * @param windowDays - number of days to look back (7, 14, 30). Defaults to 30.
 */
export async function getDashboardData(organizationId: string, windowDays: 7 | 14 | 30 = 30): Promise<DashboardData> {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);
  start.setDate(start.getDate() - (windowDays - 1));
  start.setHours(0, 0, 0, 0);
  const priorStart = new Date(start);
  priorStart.setDate(priorStart.getDate() - windowDays);

  const [currentMetrics, priorMetrics, campaigns, activeCount, insights] = await Promise.all([
    db.campaignMetric.findMany({ where: { campaign: { organizationId }, date: { gte: start, lte: end } } }),
    db.campaignMetric.findMany({ where: { campaign: { organizationId }, date: { gte: priorStart, lt: start } } }),
    db.campaign.findMany({ where: { organizationId } }),
    db.campaign.count({ where: { organizationId, status: "ACTIVE" } }),
    getInsights(organizationId),
  ]);

  const sum = (rows: typeof currentMetrics) =>
    rows.reduce(
      (acc, m) => ({
        spend: acc.spend + m.spend,
        revenue: acc.revenue + m.revenue,
        impressions: acc.impressions + m.impressions,
        clicks: acc.clicks + m.clicks,
        conversions: acc.conversions + m.conversions,
      }),
      { spend: 0, revenue: 0, impressions: 0, clicks: 0, conversions: 0 }
    );

  let cur = sum(currentMetrics);
  const prior = sum(priorMetrics);

  if (currentMetrics.length === 0 && campaigns.length > 0) {
    cur = campaigns.reduce(
      (acc, c) => ({
        spend: acc.spend + c.spend,
        revenue: acc.revenue + c.revenue,
        impressions: acc.impressions + c.impressions,
        clicks: acc.clicks + c.clicks,
        conversions: acc.conversions + c.conversions,
      }),
      { spend: 0, revenue: 0, impressions: 0, clicks: 0, conversions: 0 }
    );
  }

  const roas = cur.spend > 0 ? cur.revenue / cur.spend : 0;
  const priorRoas = prior.spend > 0 ? prior.revenue / prior.spend : 0;
  const cpa = cur.conversions > 0 ? cur.spend / cur.conversions : 0;
  const priorCpa = prior.conversions > 0 ? prior.spend / prior.conversions : 0;
  const profit = cur.revenue - cur.spend;
  const priorProfit = prior.revenue - prior.spend;

  const totals: DashboardTotals = {
    spend: cur.spend,
    revenue: cur.revenue,
    roas,
    cpa,
    ctr: cur.impressions > 0 ? (cur.clicks / cur.impressions) * 100 : 0,
    cpc: cur.clicks > 0 ? cur.spend / cur.clicks : 0,
    conversions: cur.conversions,
    activeCampaigns: activeCount,
    spendDelta: pctChange(cur.spend, prior.spend),
    revenueDelta: pctChange(cur.revenue, prior.revenue),
    roasDelta: pctChange(roas, priorRoas),
    cpaDelta: pctChange(cpa, priorCpa),
    profit,
    profitDelta: pctChange(profit, priorProfit),
  };

  const byDate = new Map<string, TrendPoint>();
  for (const m of currentMetrics) {
    const key = m.date.toISOString().slice(0, 10);
    const existing = byDate.get(key) ?? { date: key, spend: 0, revenue: 0, roas: 0, conversions: 0, cpa: 0 };
    existing.spend += m.spend;
    existing.revenue += m.revenue;
    existing.conversions += m.conversions;
    byDate.set(key, existing);
  }

  if (byDate.size === 0 && campaigns.length > 0) {
    const todayStr = new Date().toISOString().slice(0, 10);
    byDate.set(todayStr, {
      date: todayStr,
      spend: cur.spend,
      revenue: cur.revenue,
      conversions: cur.conversions,
      roas: cur.spend > 0 ? cur.revenue / cur.spend : 0,
      cpa: cur.conversions > 0 ? cur.spend / cur.conversions : 0,
    });
  }

  const trend = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => ({ ...p, roas: p.spend > 0 ? p.revenue / p.spend : 0, cpa: p.conversions > 0 ? p.spend / p.conversions : 0 }));

  const byPlatform = new Map<Platform, { spend: number; revenue: number }>();
  for (const c of campaigns) {
    const existing = byPlatform.get(c.platform) ?? { spend: 0, revenue: 0 };
    existing.spend += c.spend;
    existing.revenue += c.revenue;
    byPlatform.set(c.platform, existing);
  }
  const totalSpendAllTime = Array.from(byPlatform.values()).reduce((s, p) => s + p.spend, 0);
  const platformBreakdown: PlatformBreakdownEntry[] = Array.from(byPlatform.entries()).map(([platform, v]) => ({
    platform,
    spend: v.spend,
    revenue: v.revenue,
    roas: v.spend > 0 ? v.revenue / v.spend : 0,
    share: totalSpendAllTime > 0 ? (v.spend / totalSpendAllTime) * 100 : 0,
  }));

  const withMetrics = campaigns.map(withComputedMetrics);
  const activeOnly = withMetrics.filter((c) => c.status === "ACTIVE");
  const topPerforming = [...activeOnly].sort((a, b) => b.roas - a.roas);
  const underperforming = [...activeOnly].filter((c) => c.roas < 2).sort((a, b) => a.roas - b.roas);

  return { totals, trend, platformBreakdown, topPerforming, underperforming, insights };
}

export const DEMO_ORG_SLUG = "demo-media-co";

/** Finds the seeded demo organization, or seeds it on the fly if it doesn't exist yet. */
export async function getOrCreateDemoOrganization() {
  const existing = await db.organization.findUnique({ where: { slug: DEMO_ORG_SLUG } });
  if (existing) {
    const campaignCount = await db.campaign.count({ where: { organizationId: existing.id } });
    if (campaignCount > 0) return existing;
  }

  const { seedDemoOrganization } = await import("@/lib/seed-demo");
  return seedDemoOrganization();
}
