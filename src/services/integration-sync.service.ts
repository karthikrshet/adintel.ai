import { db } from "@/lib/db";
import { MetaAdsClient } from "@/services/integrations/meta-ads.client";
import { GoogleAdsClient } from "@/services/integrations/google-ads.client";
import type { Platform } from "@prisma/client";
import type { NormalizedCampaign } from "@/services/integrations/meta-ads.client";

export const IntegrationSyncService = {
  async sync(organizationId: string, platform: Platform) {
    const integration = await db.integration.upsert({
      where: { organizationId_platform: { organizationId, platform } },
      update: { status: "SYNCING" },
      create: { organizationId, platform, status: "SYNCING", connected: true },
    });

    try {
      let campaigns: NormalizedCampaign[] = [];

      if (platform === "META") {
        campaigns = await MetaAdsClient.getCampaigns(integration.accountId ?? "demo");
      } else if (platform === "GOOGLE") {
        campaigns = await GoogleAdsClient.getCampaigns(integration.accountId ?? "demo");
      } else {
        // TikTok / Taboola: see README roadmap — client not yet implemented,
        // so we no-op rather than pretend to sync real data.
        await db.integration.update({
          where: { id: integration.id },
          data: { status: "SUCCESS", lastSyncedAt: new Date(), lastError: null },
        });
        return { synced: 0, platform };
      }

      for (const c of campaigns) {
        // No natural unique constraint on (org, platform, externalId) in the
        // schema yet (kept simple for the MVP) — match by name+platform.
        const existing = await db.campaign.findFirst({
          where: { organizationId, platform, name: c.name },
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
          await db.campaign.update({ where: { id: existing.id }, data: payload });
        } else {
          await db.campaign.create({
            data: { organizationId, platform, externalId: c.externalId, name: c.name, ...payload },
          });
        }
      }

      await db.integration.update({
        where: { id: integration.id },
        data: { status: "SUCCESS", lastSyncedAt: new Date(), lastError: null },
      });

      return { synced: campaigns.length, platform };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown sync error";
      await db.integration.update({
        where: { id: integration.id },
        data: { status: "ERROR", lastError: message },
      });
      throw err;
    }
  },
};
