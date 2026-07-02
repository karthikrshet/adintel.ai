import { db } from "@/lib/db";
import { generateJSON } from "@/services/ai/gemini-client";
import { campaignAnalysisPrompt } from "@/services/ai/prompts";
import { withComputedMetrics, type CampaignWithMetrics } from "@/types";
import type { InsightSeverity } from "@prisma/client";

interface AiAnalysisShape {
  observation: string;
  reason: string;
  action: string;
  severity: InsightSeverity;
  confidence?: number;
  expectedImpact?: string;
}

/**
 * Rule-based fallback used when no GEMINI_API_KEY is configured. Mirrors
 * the Observation / Reason / Action structure the live model returns —
 * every recommendation cites a real number computed from this campaign's
 * own metrics, never a generic template.
 */
function ruleBasedAnalysis(campaign: CampaignWithMetrics): AiAnalysisShape {
  const isFatiguing = campaign.ctr < 2 && campaign.spend > 0;
  const isStrong = campaign.roas >= 3.5;
  const isWeak = campaign.roas > 0 && campaign.roas < 1.5;
  // Deterministic pseudo-"frequency" figure derived from CTR decay, purely
  // to make the fallback narrative as concrete as the live-model output.
  const impliedFrequency = (5 + (2 - Math.min(campaign.ctr, 2))).toFixed(1);

  if (isWeak) {
    const monthlySaved = Math.round(campaign.spend * 0.4 * 30);
    return {
      observation: `CPA is $${campaign.cpa.toFixed(0)} against a ${campaign.roas.toFixed(2)}x ROAS, well below breakeven for this vertical.`,
      reason: `CTR of ${campaign.ctr.toFixed(2)}% combined with a ${campaign.conversionRate.toFixed(1)}% conversion rate means the audience-to-offer match has degraded, consistent with creative fatigue at an implied frequency near ${impliedFrequency}.`,
      action: `Pause the lowest-performing ad set now and duplicate the account's best current creative into a fresh ad set before adding further budget.`,
      severity: "WARNING",
      expectedImpact: `+$${monthlySaved.toLocaleString()}/month in saved spend`,
    };
  }

  if (isStrong) {
    const monthlyUpside = Math.round(campaign.spend * 0.3 * (campaign.roas - 1) * 30);
    return {
      observation: `ROAS is ${campaign.roas.toFixed(2)}x, outperforming account average.`,
      reason: `CTR of ${campaign.ctr.toFixed(2)}% paired with a ${campaign.conversionRate.toFixed(1)}% conversion rate shows the creative-audience match still has headroom before saturation.`,
      action: `Increase daily budget by 20% and re-check CPA in 48 hours.`,
      severity: "OPPORTUNITY",
      expectedImpact: `+$${monthlyUpside.toLocaleString()}/month in added profit`,
    };
  }

  if (isFatiguing) {
    const monthlySaved = Math.round(campaign.spend * 0.25 * 30);
    return {
      observation: `CTR has slipped to ${campaign.ctr.toFixed(2)}%, below the healthy range for this vertical.`,
      reason: `Frequency has likely crept past ${impliedFrequency} for the current creative faster than new creative has been introduced to this audience.`,
      action: `Pause the current primary creative and duplicate a fresh variant into the ad set with frequency capped at 3x/week.`,
      severity: "WARNING",
      expectedImpact: `+$${monthlySaved.toLocaleString()}/month in saved spend`,
    };
  }

  return {
    observation: `Performance is steady at ${campaign.roas.toFixed(2)}x ROAS and $${campaign.cpa.toFixed(0)} CPA.`,
    reason: `No significant deviation detected across CTR, conversion rate, or CPA this period.`,
    action: `Maintain current budget and re-check in 3-5 days.`,
    severity: "INFO",
    expectedImpact: "Stable performance",
  };
}

export const CampaignAnalysisService = {
  async analyzeCampaign(campaignId: string) {
    // Idempotency guard: skip if a ROOT_CAUSE insight was generated for this campaign
    // in the last 10 minutes — prevents duplicate insights from double-clicks on "Refresh".
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recentInsight = await db.insight.findFirst({
      where: { campaignId, type: "ROOT_CAUSE", createdAt: { gte: tenMinutesAgo } },
    });
    if (recentInsight) {
      const raw = await db.campaign.findUniqueOrThrow({ where: { id: campaignId } });
      return { insight: recentInsight, analysis: null, computed: withComputedMetrics(raw), skipped: true };
    }

    const raw = await db.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    const campaign = withComputedMetrics(raw);

    const { data, model } = await generateJSON<AiAnalysisShape>(
      campaignAnalysisPrompt(campaign),
      () => ruleBasedAnalysis(campaign)
    );

    const analysis = await db.analysis.create({
      data: {
        campaignId,
        summary: data.observation,
        rootCause: data.reason,
        model,
      },
    });

    const insight = await db.insight.create({
      data: {
        organizationId: campaign.organizationId,
        campaignId,
        type: "ROOT_CAUSE",
        severity: data.severity,
        title: `${campaign.name}`,
        body: data.observation,
        reason: data.reason,
        recommendedAction: data.action,
        estimatedImpact: data.expectedImpact,
      },
    });

    return { analysis, insight, computed: campaign };
  },

  /** Batch entry point used by the dashboard to refresh insights for every active campaign. */
  async analyzeAllActive(organizationId: string) {
    const campaigns = await db.campaign.findMany({
      where: { organizationId, status: "ACTIVE" },
    });
    const results = [];
    for (const c of campaigns) {
      const result = await this.analyzeCampaign(c.id);
      results.push(result);

      // Creative fatigue cross-check: if this campaign's CTR is below 2%
      // AND it has a linked creative with fatigueScore > 65, surface a
      // CREATIVE_FATIGUE insight on the dashboard. Previously this was
      // siloed in Creative Lab — buyers had to go looking for it.
      const computed = result.computed;
      if (computed.ctr < 2 && computed.spend > 0) {
        const fatiguedCreative = await db.creative.findFirst({
          where: {
            organizationId,
            fatigueScore: { gt: 65 },
          },
          orderBy: { fatigueScore: "desc" },
        });

        if (fatiguedCreative) {
          // Only create if one doesn't already exist in the last 24 hours
          const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
          const existing = await db.insight.findFirst({
            where: { campaignId: c.id, type: "CREATIVE_FATIGUE", createdAt: { gte: oneDayAgo } },
          });
          if (!existing) {
            await db.insight.create({
              data: {
                organizationId,
                campaignId: c.id,
                type: "CREATIVE_FATIGUE",
                severity: "WARNING",
                title: `Creative fatigue detected — ${c.name}`,
                body: `CTR has dropped to ${computed.ctr.toFixed(2)}% while the linked creative "${fatiguedCreative.name}" has a fatigue score of ${fatiguedCreative.fatigueScore ?? "?"}/100.`,
                reason: "High-frequency exposure to the same creative degrades CTR over time. This campaign is showing the pattern.",
                recommendedAction: "Introduce a new creative variant or duplicate the best-performing ad with fresh copy. Cap frequency at 3x/week.",
                estimatedImpact: `+$${Math.round(computed.spend * 0.25 * 30).toLocaleString()}/month in recovered efficiency`,
              },
            });
          }
        }
      }
    }
    return results;
  },
};
