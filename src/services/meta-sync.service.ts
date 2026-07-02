import { db } from "@/lib/db";
import { MetaAdsClient, type NormalizedAdSet, type NormalizedCampaign } from "@/services/integrations/meta-ads.client";
import { withRetry } from "@/lib/retry";
import { encryptSecret, decryptSecret } from "@/lib/crypto";

/**
 * Everything the /integrations/meta page needs, in one place: account
 * selection, the connect/disconnect lifecycle, and the multi-stage sync
 * job that pulls Campaigns → Ad Sets → Ads and writes them into Postgres.
 *
 * The sync job persists its own progress *as it happens* (not just at the
 * end) so a client polling `GET /api/integrations/meta/jobs/:id` mid-run
 * sees real state, and so a crashed job still leaves an accurate partial
 * record instead of silently vanishing.
 */
export const MetaSyncService = {
  async getOrCreateIntegration(organizationId: string) {
    return db.integration.upsert({
      where: { organizationId_platform: { organizationId, platform: "META" } },
      update: {},
      create: { organizationId, platform: "META" },
    });
  },

  async connect(organizationId: string, userId: string | undefined, accessToken: string) {
    const integration = await db.integration.upsert({
      where: { organizationId_platform: { organizationId, platform: "META" } },
      update: { connected: true, accessToken: encryptSecret(accessToken), status: "IDLE", lastError: null },
      create: { organizationId, platform: "META", connected: true, accessToken: encryptSecret(accessToken), status: "IDLE" },
    });

    await db.auditLog.create({
      data: { organizationId, userId, action: "integration.meta.connected", entityType: "Integration", entityId: integration.id },
    });

    return integration;
  },

  async disconnect(organizationId: string, userId: string | undefined) {
    const integration = await db.integration.update({
      where: { organizationId_platform: { organizationId, platform: "META" } },
      data: { connected: false, accessToken: null, accountId: null, accountName: null, status: "IDLE", lastError: null },
    });

    await db.auditLog.create({
      data: { organizationId, userId, action: "integration.meta.disconnected", entityType: "Integration", entityId: integration.id },
    });

    return integration;
  },

  async listAdAccounts(organizationId: string) {
    const integration = await db.integration.findUnique({
      where: { organizationId_platform: { organizationId, platform: "META" } },
    });
    const token = decryptSecret(integration?.accessToken ?? null) ?? undefined;
    return withRetry(() => MetaAdsClient.getAdAccounts(token), { attempts: 2 });
  },

  async selectAccount(organizationId: string, userId: string | undefined, accountId: string, accountName: string) {
    const integration = await db.integration.update({
      where: { organizationId_platform: { organizationId, platform: "META" } },
      data: { accountId, accountName },
    });

    await db.auditLog.create({
      data: {
        organizationId,
        userId,
        action: "integration.meta.account_selected",
        entityType: "Integration",
        entityId: integration.id,
        metadata: { accountId, accountName },
      },
    });

    return integration;
  },

  async getRecentJobs(organizationId: string, limit = 10) {
    return db.syncJob.findMany({
      where: { organizationId, platform: "META" },
      orderBy: { startedAt: "desc" },
      take: limit,
    });
  },

  async getJob(organizationId: string, jobId: string) {
    return db.syncJob.findFirst({ where: { id: jobId, organizationId, platform: "META" } });
  },

  /**
   * Runs a full Campaigns → Ad Sets → Ads sync for the org's connected Meta
   * account. Each stage is wrapped in `withRetry` individually — a
   * transient failure fetching ad sets for one campaign doesn't need to
   * restart the campaigns stage. If the job ultimately fails, the
   * Integration and SyncJob both record the error so the UI can offer a
   * one-click retry instead of a dead end.
   */
  async runFullSync(organizationId: string, userId: string | undefined) {
    const integration = await db.integration.findUnique({
      where: { organizationId_platform: { organizationId, platform: "META" } },
    });

    if (!integration?.connected || !integration.accountId) {
      throw new Error("Connect a Meta account and select an ad account before syncing.");
    }

    const job = await db.syncJob.create({
      data: {
        organizationId,
        integrationId: integration.id,
        platform: "META",
        status: "RUNNING",
        stage: "CAMPAIGNS",
      },
    });

    await db.integration.update({ where: { id: integration.id }, data: { status: "SYNCING" } });
    await db.auditLog.create({
      data: { organizationId, userId, action: "integration.meta.sync_started", entityType: "SyncJob", entityId: job.id },
    });

    try {
      const token = decryptSecret(integration.accessToken) ?? undefined;

      // --- Stage 1: Campaigns ------------------------------------------
      const campaigns = await withRetry(() => MetaAdsClient.getCampaigns(integration.accountId!, token), { attempts: 3 });
      const campaignIdMap = new Map<string, string>(); // externalId -> internal Campaign.id

      for (const c of campaigns) {
        const campaign = await upsertCampaign(organizationId, c);
        campaignIdMap.set(c.externalId, campaign.id);
      }

      await db.syncJob.update({
        where: { id: job.id },
        data: { stage: "AD_SETS", campaignsSynced: campaigns.length },
      });

      // --- Stage 2: Ad Sets ---------------------------------------------
      let adSetsSynced = 0;
      const adSetIdMap = new Map<string, { internalId: string; external: NormalizedAdSet }>();

      for (const c of campaigns) {
        const adSets = await withRetry(() => MetaAdsClient.getAdSets(c, token), { attempts: 3 });
        for (const adSet of adSets) {
          const internalCampaignId = campaignIdMap.get(c.externalId);
          if (!internalCampaignId) continue;
          const stored = await upsertAdSet(internalCampaignId, adSet);
          adSetIdMap.set(adSet.externalId, { internalId: stored.id, external: adSet });
          adSetsSynced++;
        }
      }

      await db.syncJob.update({
        where: { id: job.id },
        data: { stage: "ADS", adSetsSynced },
      });

      // --- Stage 3: Ads --------------------------------------------------
      let adsSynced = 0;
      for (const [, { internalId, external }] of adSetIdMap) {
        const ads = await withRetry(() => MetaAdsClient.getAds(external, token), { attempts: 3 });
        for (const ad of ads) {
          await upsertAd(internalId, ad);
          adsSynced++;
        }
      }

      const finishedJob = await db.syncJob.update({
        where: { id: job.id },
        data: { stage: "DONE", status: "SUCCESS", adsSynced, finishedAt: new Date() },
      });

      await db.integration.update({
        where: { id: integration.id },
        data: { status: "SUCCESS", lastSyncedAt: new Date(), lastError: null },
      });

      await db.auditLog.create({
        data: {
          organizationId,
          userId,
          action: "integration.meta.sync_succeeded",
          entityType: "SyncJob",
          entityId: job.id,
          metadata: { campaignsSynced: campaigns.length, adSetsSynced, adsSynced },
        },
      });

      return finishedJob;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown sync error";

      await db.syncJob.update({
        where: { id: job.id },
        data: { status: "FAILED", error: message, finishedAt: new Date() },
      });

      await db.integration.update({
        where: { id: integration.id },
        data: { status: "ERROR", lastError: message },
      });

      await db.auditLog.create({
        data: {
          organizationId,
          userId,
          action: "integration.meta.sync_failed",
          entityType: "SyncJob",
          entityId: job.id,
          metadata: { error: message },
        },
      });

      throw err;
    }
  },
};

async function upsertCampaign(organizationId: string, c: NormalizedCampaign) {
  const existing = await db.campaign.findFirst({
    where: { organizationId, platform: "META", name: c.name },
    select: { id: true },
  });

  const payload = {
    status: c.status,
    dailyBudget: c.dailyBudget,
    spend: c.spend,
    revenue: c.revenue,
    impressions: c.impressions,
    clicks: c.clicks,
    conversions: c.conversions,
  };

  if (existing) {
    return db.campaign.update({ where: { id: existing.id }, data: payload });
  }
  return db.campaign.create({
    data: { organizationId, platform: "META", externalId: c.externalId, name: c.name, ...payload },
  });
}

async function upsertAdSet(campaignId: string, a: NormalizedAdSet) {
  const existing = await db.adSet.findFirst({ where: { campaignId, name: a.name }, select: { id: true } });
  const payload = {
    targeting: a.targeting,
    spend: a.spend,
    revenue: a.revenue,
    impressions: a.impressions,
    clicks: a.clicks,
    conversions: a.conversions,
  };
  if (existing) {
    return db.adSet.update({ where: { id: existing.id }, data: payload });
  }
  return db.adSet.create({ data: { campaignId, externalId: a.externalId, name: a.name, ...payload } });
}

async function upsertAd(adSetId: string, ad: { externalId: string; name: string; spend: number; revenue: number; impressions: number; clicks: number; conversions: number }) {
  const existing = await db.ad.findFirst({ where: { adSetId, name: ad.name }, select: { id: true } });
  const payload = {
    spend: ad.spend,
    revenue: ad.revenue,
    impressions: ad.impressions,
    clicks: ad.clicks,
    conversions: ad.conversions,
  };
  if (existing) {
    return db.ad.update({ where: { id: existing.id }, data: payload });
  }
  return db.ad.create({ data: { adSetId, externalId: ad.externalId, name: ad.name, ...payload } });
}
