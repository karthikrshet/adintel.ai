import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { pctChange } from "@/lib/utils";
import type { DashboardTotals, PlatformBreakdownEntry, TrendPoint } from "@/types";
import type { Platform } from "@prisma/client";

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "campaign:read" });
    const organizationId = session.user.organizationId;

    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const start = new Date(end);
    start.setDate(start.getDate() - 29); // 30-day window
    start.setHours(0, 0, 0, 0);
    const priorStart = new Date(start);
    priorStart.setDate(priorStart.getDate() - 30);

    const [currentMetrics, priorMetrics, campaigns, activeCount] = await Promise.all([
      db.campaignMetric.findMany({
        where: { campaign: { organizationId }, date: { gte: start, lte: end } },
        include: { campaign: { select: { platform: true } } },
      }),
      db.campaignMetric.findMany({
        where: { campaign: { organizationId }, date: { gte: priorStart, lt: start } },
      }),
      db.campaign.findMany({ where: { organizationId } }),
      db.campaign.count({ where: { organizationId, status: "ACTIVE" } }),
    ]);

    const sum = (rows: { spend: number; revenue: number; impressions: number; clicks: number; conversions: number }[]) =>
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

    const cur = sum(currentMetrics);
    const prior = sum(priorMetrics);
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

    // Trend series, grouped by day
    const byDate = new Map<string, TrendPoint>();
    for (const m of currentMetrics) {
      const key = m.date.toISOString().slice(0, 10);
      const existing = byDate.get(key) ?? { date: key, spend: 0, revenue: 0, roas: 0, conversions: 0, cpa: 0 };
      existing.spend += m.spend;
      existing.revenue += m.revenue;
      existing.conversions += m.conversions;
      byDate.set(key, existing);
    }
    const trend = Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => ({
        ...p,
        roas: p.spend > 0 ? p.revenue / p.spend : 0,
        cpa: p.conversions > 0 ? p.spend / p.conversions : 0,
      }));

    // Platform breakdown
    const byPlatform = new Map<Platform, { spend: number; revenue: number }>();
    for (const c of campaigns) {
      const existing = byPlatform.get(c.platform) ?? { spend: 0, revenue: 0 };
      existing.spend += c.spend;
      existing.revenue += c.revenue;
      byPlatform.set(c.platform, existing);
    }
    const totalSpendAllTime = Array.from(byPlatform.values()).reduce((s, p) => s + p.spend, 0);
    const platformBreakdown: PlatformBreakdownEntry[] = Array.from(byPlatform.entries()).map(
      ([platform, v]) => ({
        platform,
        spend: v.spend,
        revenue: v.revenue,
        roas: v.spend > 0 ? v.revenue / v.spend : 0,
        share: totalSpendAllTime > 0 ? (v.spend / totalSpendAllTime) * 100 : 0,
      })
    );

    return NextResponse.json({ totals, trend, platformBreakdown });
  });
}
