import { CAMPAIGN_SEEDS, generateDailyMetrics, sumMetrics } from "@/lib/mock-data";
import { withRetry } from "@/lib/retry";

// ---------------------------------------------------------------------------
// Meta Marketing API client.
//
// Live path: calls Graph API for ad accounts, campaigns, ad sets, and ads
// with field expansion for insights. Demo path (no META_ACCESS_TOKEN):
// returns the same shape built from the seeded mock dataset, so the full
// /integrations/meta flow — connect, pick an account, sync — works without
// a real ad account attached. Every network call goes through `withRetry`
// so a single transient 429/5xx from Meta doesn't fail an entire sync.
// ---------------------------------------------------------------------------

const GRAPH_API_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

export interface NormalizedAdAccount {
  id: string;
  name: string;
  currency: string;
  status: "ACTIVE" | "DISABLED";
}

export interface NormalizedCampaign {
  externalId: string;
  name: string;
  status: "ACTIVE" | "PAUSED" | "ENDED" | "DRAFT";
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
}

export interface NormalizedAdSet {
  externalId: string;
  campaignExternalId: string;
  name: string;
  targeting: string;
  spend: number;
  revenue: number;
  impressions: number;
  clicks: number;
  conversions: number;
}

export interface NormalizedAd {
  externalId: string;
  adSetExternalId: string;
  name: string;
  spend: number;
  revenue: number;
  impressions: number;
  clicks: number;
  conversions: number;
}

function isConfigured(): boolean {
  return Boolean(process.env.META_ACCESS_TOKEN && process.env.META_APP_ID);
}

/**
 * Resolves which access token to call the Graph API with: the org's own
 * connected token when one is passed in, falling back to the shared
 * server-level META_ACCESS_TOKEN env var only for local scripts/testing
 * that call this client without going through a real connected
 * Integration. Every call site in the actual app (MetaSyncService) always
 * passes the org's own token — this fallback exists so the client doesn't
 * hard-crash if used standalone.
 */
function resolveToken(accessToken?: string): string {
  return accessToken ?? process.env.META_ACCESS_TOKEN ?? "";
}

async function graphGet(path: string, params: Record<string, string>, accessToken?: string) {
  const query = new URLSearchParams({ ...params, access_token: resolveToken(accessToken) });
  return withRetry(
    async () => {
      const res = await fetch(`${GRAPH_BASE}/${path}?${query.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Meta Graph API error (${res.status}): ${body}`);
      }
      return res.json();
    },
    { attempts: 3, baseDelayMs: 500 }
  );
}

function mapStatus(metaStatus: string): NormalizedCampaign["status"] {
  switch (metaStatus) {
    case "ACTIVE":
      return "ACTIVE";
    case "PAUSED":
      return "PAUSED";
    case "ARCHIVED":
    case "DELETED":
      return "ENDED";
    default:
      return "DRAFT";
  }
}

// ---------------------------------------------------------------------------
// Ad accounts
// ---------------------------------------------------------------------------

async function fetchLiveAdAccounts(accessToken?: string): Promise<NormalizedAdAccount[]> {
  const json = await graphGet("me/adaccounts", { fields: "id,name,currency,account_status" }, accessToken);
  return (json.data ?? []).map((a: any) => ({
    id: String(a.id).replace("act_", ""),
    name: a.name,
    currency: a.currency ?? "USD",
    status: a.account_status === 1 ? "ACTIVE" : "DISABLED",
  }));
}

function demoAdAccounts(): NormalizedAdAccount[] {
  return [
    { id: "demo-act-001", name: "Demo Media Co. — Primary", currency: "USD", status: "ACTIVE" },
    { id: "demo-act-002", name: "Demo Media Co. — Testing", currency: "USD", status: "ACTIVE" },
    { id: "demo-act-003", name: "Demo Media Co. — EU", currency: "EUR", status: "DISABLED" },
  ];
}

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------

async function fetchLiveCampaigns(accountId: string, accessToken?: string): Promise<NormalizedCampaign[]> {
  const json = await graphGet(
    `act_${accountId}/campaigns`,
    { fields: "id,name,status,daily_budget,insights{spend,impressions,clicks,actions,action_values}" },
    accessToken
  );

  return (json.data ?? []).map((c: any) => {
    const insight = c.insights?.data?.[0] ?? {};
    const purchaseAction = (insight.actions ?? []).find((a: any) => a.action_type === "purchase");
    const purchaseValue = (insight.action_values ?? []).find((a: any) => a.action_type === "purchase");
    return {
      externalId: c.id,
      name: c.name,
      status: mapStatus(c.status),
      dailyBudget: Number(c.daily_budget ?? 0) / 100,
      spend: Number(insight.spend ?? 0),
      impressions: Number(insight.impressions ?? 0),
      clicks: Number(insight.clicks ?? 0),
      conversions: Number(purchaseAction?.value ?? 0),
      revenue: Number(purchaseValue?.value ?? 0),
    };
  });
}

function demoCampaigns(): NormalizedCampaign[] {
  return CAMPAIGN_SEEDS.filter((s) => s.platform === "META").map((seed, i) => {
    const totals = sumMetrics(generateDailyMetrics(seed, i, 30));
    return {
      externalId: `demo-meta-campaign-${i}`,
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

// ---------------------------------------------------------------------------
// Ad sets
// ---------------------------------------------------------------------------

async function fetchLiveAdSets(campaignExternalId: string, accessToken?: string): Promise<NormalizedAdSet[]> {
  const json = await graphGet(
    `${campaignExternalId}/adsets`,
    { fields: "id,name,targeting,insights{spend,impressions,clicks,actions,action_values}" },
    accessToken
  );
  return (json.data ?? []).map((a: any) => {
    const insight = a.insights?.data?.[0] ?? {};
    const purchaseAction = (insight.actions ?? []).find((x: any) => x.action_type === "purchase");
    const purchaseValue = (insight.action_values ?? []).find((x: any) => x.action_type === "purchase");
    return {
      externalId: a.id,
      campaignExternalId,
      name: a.name,
      targeting: summarizeTargeting(a.targeting),
      spend: Number(insight.spend ?? 0),
      revenue: Number(purchaseValue?.value ?? 0),
      impressions: Number(insight.impressions ?? 0),
      clicks: Number(insight.clicks ?? 0),
      conversions: Number(purchaseAction?.value ?? 0),
    };
  });
}

function summarizeTargeting(targeting: any): string {
  if (!targeting) return "Broad targeting";
  const ageRange = targeting.age_min && targeting.age_max ? `${targeting.age_min}-${targeting.age_max}` : "18-65";
  const geo = targeting.geo_locations?.countries?.join(", ") ?? "US";
  return `Ages ${ageRange}, ${geo}`;
}

function demoAdSets(campaign: { externalId: string; name: string; spend: number; revenue: number; impressions: number; clicks: number; conversions: number; vertical?: string }): NormalizedAdSet[] {
  return [
    {
      externalId: `${campaign.externalId}-adset-1`,
      campaignExternalId: campaign.externalId,
      name: `${campaign.name} — Core Audience`,
      targeting: `${campaign.vertical ?? "Interest"} targeting, 25-54, US`,
      spend: campaign.spend,
      revenue: campaign.revenue,
      impressions: campaign.impressions,
      clicks: campaign.clicks,
      conversions: campaign.conversions,
    },
  ];
}

// ---------------------------------------------------------------------------
// Ads
// ---------------------------------------------------------------------------

async function fetchLiveAds(adSetExternalId: string, accessToken?: string): Promise<NormalizedAd[]> {
  const json = await graphGet(
    `${adSetExternalId}/ads`,
    { fields: "id,name,insights{spend,impressions,clicks,actions,action_values}" },
    accessToken
  );
  return (json.data ?? []).map((a: any) => {
    const insight = a.insights?.data?.[0] ?? {};
    const purchaseAction = (insight.actions ?? []).find((x: any) => x.action_type === "purchase");
    const purchaseValue = (insight.action_values ?? []).find((x: any) => x.action_type === "purchase");
    return {
      externalId: a.id,
      adSetExternalId,
      name: a.name,
      spend: Number(insight.spend ?? 0),
      revenue: Number(purchaseValue?.value ?? 0),
      impressions: Number(insight.impressions ?? 0),
      clicks: Number(insight.clicks ?? 0),
      conversions: Number(purchaseAction?.value ?? 0),
    };
  });
}

function demoAds(adSet: { externalId: string; name: string; spend: number; revenue: number; impressions: number; clicks: number; conversions: number }): NormalizedAd[] {
  return [
    {
      externalId: `${adSet.externalId}-ad-1`,
      adSetExternalId: adSet.externalId,
      name: `${adSet.name} — Ad 1`,
      spend: adSet.spend,
      revenue: adSet.revenue,
      impressions: adSet.impressions,
      clicks: adSet.clicks,
      conversions: adSet.conversions,
    },
  ];
}

export const MetaAdsClient = {
  isConfigured,

  async getAdAccounts(accessToken?: string): Promise<NormalizedAdAccount[]> {
    if (!isConfigured()) return demoAdAccounts();
    return fetchLiveAdAccounts(accessToken);
  },

  async getCampaigns(accountId: string, accessToken?: string): Promise<NormalizedCampaign[]> {
    if (!isConfigured()) return demoCampaigns();
    return fetchLiveCampaigns(accountId, accessToken);
  },

  async getAdSets(campaign: NormalizedCampaign & { vertical?: string }, accessToken?: string): Promise<NormalizedAdSet[]> {
    if (!isConfigured()) return demoAdSets(campaign);
    return fetchLiveAdSets(campaign.externalId, accessToken);
  },

  async getAds(adSet: NormalizedAdSet, accessToken?: string): Promise<NormalizedAd[]> {
    if (!isConfigured()) return demoAds(adSet);
    return fetchLiveAds(adSet.externalId, accessToken);
  },
};
