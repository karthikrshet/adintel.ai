import { db } from "@/lib/db";
import { generateJSON } from "@/services/ai/gemini-client";
import { budgetRecommendationPrompt } from "@/services/ai/prompts";
import { withComputedMetrics, type BudgetActionKind, type BudgetRecommendation } from "@/types";

interface AiBudgetShape {
  kind: BudgetActionKind;
  changePercent: number;
  confidence: number;
  reasoning: string;
}

function ruleBasedRecommendation(roas: number, cpa: number, avgRoas: number): AiBudgetShape {
  if (roas >= avgRoas * 1.3 && roas >= 3) {
    return {
      kind: "INCREASE_BUDGET",
      changePercent: 20,
      confidence: 0.82,
      reasoning: `ROAS of ${roas.toFixed(2)}x is well above the ${avgRoas.toFixed(2)}x account average, indicating room to scale before performance decays.`,
    };
  }
  if (roas > 0 && roas < avgRoas * 0.5) {
    return {
      kind: "PAUSE",
      changePercent: -100,
      confidence: 0.75,
      reasoning: `ROAS of ${roas.toFixed(2)}x is less than half the account average; continuing to spend here is likely destroying margin.`,
    };
  }
  if (roas > 0 && roas < avgRoas * 0.85) {
    return {
      kind: "DECREASE_BUDGET",
      changePercent: -15,
      confidence: 0.68,
      reasoning: `ROAS of ${roas.toFixed(2)}x trails the account average of ${avgRoas.toFixed(2)}x. A modest cut limits downside while the team investigates.`,
    };
  }
  return {
    kind: "MAINTAIN",
    changePercent: 0,
    confidence: 0.6,
    reasoning: `Performance is in line with account average; no budget change is justified yet.`,
  };
}

export const BudgetAgentService = {
  /** Recommendation-only by design — see README "no automatic execution" guarantee. */
  async getRecommendations(organizationId: string): Promise<{ active: BudgetRecommendation[]; history: BudgetRecommendation[] }> {
    const campaigns = (
      await db.campaign.findMany({ where: { organizationId, status: "ACTIVE" } })
    ).map(withComputedMetrics);

    if (campaigns.length === 0) return { active: [], history: [] };

    const totalSpend = campaigns.reduce((s, c) => s + c.spend, 0);
    const totalRevenue = campaigns.reduce((s, c) => s + c.revenue, 0);
    const avgRoas = totalSpend > 0 ? totalRevenue / totalSpend : 0;

    const recommendations: BudgetRecommendation[] = [];

    for (const c of campaigns) {
      const { data } = await generateJSON<AiBudgetShape>(
        budgetRecommendationPrompt(c, avgRoas),
        () => ruleBasedRecommendation(c.roas, c.cpa, avgRoas)
      );

      let estimatedImpact = "Stable efficiency";
      if (data.kind === "INCREASE_BUDGET") {
        const val = Math.round(c.spend * (data.changePercent / 100) * (c.roas - 1) * 30);
        estimatedImpact = `+$${val.toLocaleString()}/month in added profit`;
      } else if (data.kind === "DECREASE_BUDGET") {
        const val = Math.round(c.spend * (Math.abs(data.changePercent) / 100) * 30);
        estimatedImpact = `+$${val.toLocaleString()}/month in saved spend`;
      } else if (data.kind === "PAUSE") {
        const val = Math.round(c.spend * 30);
        estimatedImpact = `+$${val.toLocaleString()}/month in saved spend`;
      }

      recommendations.push({
        campaignId: c.id,
        campaignName: c.name,
        platform: c.platform,
        kind: data.kind,
        changePercent: data.changePercent,
        confidence: data.confidence,
        reasoning: data.reasoning,
        metrics: { roas: c.roas, cpa: c.cpa, ctr: c.ctr },
        estimatedImpact,
      });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const actions = await db.recommendationAction.findMany({
      where: {
        organizationId,
        recommendationId: {
          endsWith: todayStr,
        },
      },
    });

    const priority: Record<BudgetActionKind, number> = {
      PAUSE: 3,
      INCREASE_BUDGET: 2,
      DECREASE_BUDGET: 1,
      MAINTAIN: 0,
    };

    recommendations.sort(
      (a, b) => priority[b.kind] - priority[a.kind] || b.confidence - a.confidence
    );

    const active = recommendations.filter((r) => {
      const action = actions.find((a) => a.campaignId === r.campaignId);
      return !action;
    });

    const history = recommendations.filter((r) => {
      const action = actions.find((a) => a.campaignId === r.campaignId);
      return action && action.actionType === "ACCEPTED";
    });

    return { active, history };
  },

  async recordDecision(organizationId: string, userId: string | undefined, campaignId: string, campaignName: string, action: "accept" | "dismiss") {
    const todayStr = new Date().toISOString().slice(0, 10);
    const recommendationId = `budget-${campaignId}-${todayStr}`;
    const actionType = action === "accept" ? "ACCEPTED" : "DISMISSED";

    await db.$transaction(async (tx) => {
      await tx.recommendationAction.upsert({
        where: {
          organizationId_campaignId_recommendationId: {
            organizationId,
            campaignId,
            recommendationId,
          },
        },
        update: {
          actionType,
          userId,
        },
        create: {
          organizationId,
          campaignId,
          recommendationId,
          actionType,
          userId,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          userId,
          action: `budget_recommendation.${action}`,
          entityType: "Campaign",
          entityId: campaignId,
          metadata: { campaignName, recommendationId },
        },
      });
    });
  },
};
