import { CAMPAIGN_SEEDS, generateDailyMetrics, sumMetrics } from "@/lib/mock-data";
import type { NormalizedCampaign } from "@/services/integrations/meta-ads.client";

// ---------------------------------------------------------------------------
// Google Ads API client (GAQL via the REST interface).
//
// Live path needs a developer token + OAuth refresh token, both billed
// against a manager (MCC) account. Demo path mirrors the Meta client.
// ---------------------------------------------------------------------------

function isConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN &&
      process.env.GOOGLE_ADS_REFRESH_TOKEN &&
      process.env.GOOGLE_ADS_CLIENT_ID
  );
}

const GAQL_CAMPAIGN_QUERY = `
  SELECT
    campaign.id,
    campaign.name,
    campaign.status,
    campaign_budget.amount_micros,
    metrics.cost_micros,
    metrics.impressions,
    metrics.clicks,
    metrics.conversions,
    metrics.conversions_value
  FROM campaign
  WHERE segments.date DURING LAST_30_DAYS
`;

async function fetchLiveCampaigns(customerId: string): Promise<NormalizedCampaign[]> {
  const token = process.env.GOOGLE_ADS_REFRESH_TOKEN;
  const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN;

  const res = await fetch(
    `https://googleads.googleapis.com/v17/customers/${customerId}/googleAds:searchStream`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "developer-token": developerToken ?? "",
      },
      body: JSON.stringify({ query: GAQL_CAMPAIGN_QUERY }),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    throw new Error(`Google Ads API error: ${res.status} ${await res.text()}`);
  }

  const json = await res.json();
  const rows = (json[0]?.results ?? []) as any[];

  return rows.map((r) => ({
    externalId: String(r.campaign.id),
    name: r.campaign.name,
    status: mapStatus(r.campaign.status),
    dailyBudget: Number(r.campaignBudget?.amountMicros ?? 0) / 1_000_000,
    spend: Number(r.metrics?.costMicros ?? 0) / 1_000_000,
    impressions: Number(r.metrics?.impressions ?? 0),
    clicks: Number(r.metrics?.clicks ?? 0),
    conversions: Number(r.metrics?.conversions ?? 0),
    revenue: Number(r.metrics?.conversionsValue ?? 0),
  }));
}

function mapStatus(status: string): NormalizedCampaign["status"] {
  switch (status) {
    case "ENABLED":
      return "ACTIVE";
    case "PAUSED":
      return "PAUSED";
    case "REMOVED":
      return "ENDED";
    default:
      return "DRAFT";
  }
}

function demoCampaigns(): NormalizedCampaign[] {
  return CAMPAIGN_SEEDS.filter((s) => s.platform === "GOOGLE").map((seed, i) => {
    const totals = sumMetrics(generateDailyMetrics(seed, i + 100, 30));
    return {
      externalId: `demo-google-${i}`,
      name: seed.name,
      status: seed.status,
      dailyBudget: seed.dailyBudget,
      spend: totals.spend,
      impressions: totals.impressions,
      clicks: totals.clicks,
      conversions: totals.conversions,
      revenue: totals.revenue,
    };
  });
}

export const GoogleAdsClient = {
  isConfigured,
  async getCampaigns(customerId: string): Promise<NormalizedCampaign[]> {
    if (!isConfigured()) return demoCampaigns();
    return fetchLiveCampaigns(customerId);
  },
};
