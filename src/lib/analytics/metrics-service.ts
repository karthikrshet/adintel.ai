import type { Campaign, CampaignMetric } from "@prisma/client";

export interface ComputedMetrics {
  spend: number;
  revenue: number;
  profit: number;
  roas: number;
  cpa: number;
  ctr: number;
  cpc: number;
  conversions: number;
  impressions: number;
  clicks: number;
  conversionRate: number;
}

export const MetricsService = {
  /**
   * Computes derived metrics from raw parameters. Safe from division by zero.
   */
  compute(raw: {
    spend: number;
    revenue: number;
    impressions: number;
    clicks: number;
    conversions: number;
  }): ComputedMetrics {
    const spend = raw.spend;
    const revenue = raw.revenue;
    const impressions = raw.impressions;
    const clicks = raw.clicks;
    const conversions = raw.conversions;

    const profit = revenue - spend;
    const roas = spend > 0 ? revenue / spend : 0;
    const cpa = conversions > 0 ? spend / conversions : 0;
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    const cpc = clicks > 0 ? spend / clicks : 0;
    const conversionRate = clicks > 0 ? (conversions / clicks) * 100 : 0;

    return {
      spend,
      revenue,
      profit,
      roas,
      cpa,
      ctr,
      cpc,
      conversions,
      impressions,
      clicks,
      conversionRate,
    };
  },

  /**
   * Sums campaign metrics or daily metric records and returns the aggregated computed metrics.
   */
  aggregate(
    records: Array<{
      spend: number;
      revenue: number;
      impressions: number;
      clicks: number;
      conversions: number;
    }>
  ): ComputedMetrics {
    const totals = records.reduce(
      (acc, r) => {
        acc.spend += r.spend;
        acc.revenue += r.revenue;
        acc.impressions += r.impressions;
        acc.clicks += r.clicks;
        acc.conversions += r.conversions;
        return acc;
      },
      { spend: 0, revenue: 0, impressions: 0, clicks: 0, conversions: 0 }
    );

    return this.compute(totals);
  },

  /**
   * Safe percentage change helper.
   */
  calculatePercentageChange(current: number, prior: number): number {
    if (prior === 0) return current > 0 ? 100 : 0;
    return ((current - prior) / prior) * 100;
  },
};
