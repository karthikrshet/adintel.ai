import { db } from "@/lib/db";
import { generateJSON } from "@/services/ai/gemini-client";
import { dailyBriefPrompt } from "@/services/ai/prompts";
import { withComputedMetrics, type DashboardTotals, type ReportContent } from "@/types";
import { pctChange } from "@/lib/utils";
import type { InsightSeverity } from "@prisma/client";

interface AiBriefShape {
  headline: string;
  highlights: Array<{ title: string; body: string; severity: InsightSeverity }>;
  budgetMoves: Array<{ campaignName: string; action: string; reason: string }>;
}

import { MetricsService } from "@/lib/analytics/metrics-service";

async function computeTotals(organizationId: string, start: Date, end: Date): Promise<{ current: DashboardTotals; }> {
  const metrics = await db.campaignMetric.findMany({
    where: { campaign: { organizationId }, date: { gte: start, lte: end } },
  });
  const priorStart = new Date(start);
  priorStart.setDate(priorStart.getDate() - (end.getTime() - start.getTime()) / 86_400_000);
  const priorMetrics = await db.campaignMetric.findMany({
    where: { campaign: { organizationId }, date: { gte: priorStart, lt: start } },
  });

  const campaigns = await db.campaign.findMany({ where: { organizationId } });
  const activeCampaigns = await db.campaign.count({ where: { organizationId, status: "ACTIVE" } });

  let cur = MetricsService.aggregate(metrics);
  const prior = MetricsService.aggregate(priorMetrics);

  if (metrics.length === 0 && campaigns.length > 0) {
    cur = MetricsService.aggregate(campaigns);
  }

  return {
    current: {
      spend: cur.spend,
      revenue: cur.revenue,
      roas: cur.roas,
      cpa: cur.cpa,
      ctr: cur.ctr,
      cpc: cur.cpc,
      conversions: cur.conversions,
      activeCampaigns,
      spendDelta: MetricsService.calculatePercentageChange(cur.spend, prior.spend),
      revenueDelta: MetricsService.calculatePercentageChange(cur.revenue, prior.revenue),
      roasDelta: MetricsService.calculatePercentageChange(cur.roas, prior.roas),
      cpaDelta: MetricsService.calculatePercentageChange(cur.cpa, prior.cpa),
      profit: cur.profit,
      profitDelta: MetricsService.calculatePercentageChange(cur.profit, prior.profit),
    },
  };
}

function ruleBasedBrief(totals: DashboardTotals): AiBriefShape {
  const headline =
    totals.roasDelta >= 0
      ? `Account ROAS held at ${totals.roas.toFixed(2)}x, up ${totals.roasDelta.toFixed(1)}% versus the prior period.`
      : `Account ROAS slipped to ${totals.roas.toFixed(2)}x, down ${Math.abs(totals.roasDelta).toFixed(1)}% versus the prior period.`;

  return {
    headline,
    highlights: [
      {
        title: "Spend pacing",
        body: `Total spend was $${totals.spend.toFixed(0)}, ${totals.spendDelta >= 0 ? "up" : "down"} ${Math.abs(totals.spendDelta).toFixed(1)}% period over period.`,
        severity: "INFO",
      },
      {
        title: "Efficiency",
        body: `Blended CPA is $${totals.cpa.toFixed(2)}, ${totals.cpaDelta <= 0 ? "an improvement of" : "up"} ${Math.abs(totals.cpaDelta).toFixed(1)}%.`,
        severity: totals.cpaDelta > 15 ? "WARNING" : "INFO",
      },
    ],
    budgetMoves: [],
  };
}

export const ReportService = {
  async generateDailyBrief(organizationId: string, userId?: string, clientDate?: Date) {
    const baseDate = clientDate ? new Date(clientDate) : new Date();
    
    // Set end of "yesterday"
    const end = new Date(baseDate);
    end.setDate(end.getDate() - 1);
    end.setHours(23, 59, 59, 999);
    
    const start = new Date(end);
    start.setHours(0, 0, 0, 0);

    const existing = await db.report.findFirst({
      where: {
        organizationId,
        type: "DAILY_BRIEF",
        periodStart: start,
      },
    });

    const org = await db.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const { current: totals } = await computeTotals(organizationId, start, end);

    const campaigns = (await db.campaign.findMany({ where: { organizationId, status: "ACTIVE" } })).map(withComputedMetrics);
    const best = [...campaigns].sort((a, b) => b.roas - a.roas)[0];
    const worst = [...campaigns].sort((a, b) => a.roas - b.roas)[0];

    const scalingOpportunities = [...campaigns]
      .filter((c) => c.roas >= 3)
      .sort((a, b) => b.roas - a.roas)
      .slice(0, 4)
      .map((c) => ({
        campaignName: c.name,
        platform: c.platform,
        roas: c.roas,
        recommendation: `Increase budget by ${c.roas >= 4.5 ? 25 : c.roas >= 3.5 ? 20 : 10}%`,
      }));

    const budgetRisks = [...campaigns]
      .filter((c) => c.roas < 2 && c.spend > 0)
      .sort((a, b) => a.roas - b.roas)
      .slice(0, 4)
      .map((c) => ({
        campaignName: c.name,
        platform: c.platform,
        issue: `CPA at $${c.cpa.toFixed(0)} against a ${c.roas.toFixed(2)}x ROAS`,
        likelyCause: c.ctr < 2 ? "Creative fatigue" : c.conversionRate < 2 ? "Landing page / offer mismatch" : "Audience saturation",
      }));

    const contextJson = JSON.stringify({
      orgName: org.name,
      totals,
      topCampaigns: [...campaigns].sort((a, b) => b.roas - a.roas).slice(0, 3).map((c) => ({
        name: c.name,
        platform: c.platform,
        roas: Number(c.roas.toFixed(2)),
        cpa: Number(c.cpa.toFixed(2)),
        spend: Math.round(c.spend),
        ctr: Number(c.ctr.toFixed(2)),
      })),
      bottomCampaigns: [...campaigns].sort((a, b) => a.roas - b.roas).slice(0, 3).map((c) => ({
        name: c.name,
        platform: c.platform,
        roas: Number(c.roas.toFixed(2)),
        cpa: Number(c.cpa.toFixed(2)),
        spend: Math.round(c.spend),
        ctr: Number(c.ctr.toFixed(2)),
      })),
      scalingOpportunities: scalingOpportunities.slice(0, 3),
      budgetRisks: budgetRisks.slice(0, 3),
    }, null, 2);

    const { data } = await generateJSON<AiBriefShape>(
      dailyBriefPrompt(org.name, contextJson),
      () => ruleBasedBrief(totals)
    );

    // Find Largest Scaling Opportunity: active campaign with ROAS >= 3.0 and highest spend (or highest ROAS)
    const scalingOpp = campaigns.filter(c => c.roas >= 3.0).sort((a,b) => b.roas - a.roas)[0] 
      || campaigns.sort((a,b) => b.roas - a.roas)[0];
    const scalingOpportunityName = scalingOpp ? scalingOpp.name : "N/A";
    const scalingOpportunityUpside = scalingOpp ? Math.round(scalingOpp.spend * 0.25 * (scalingOpp.roas - 1)) : 0;

    // Find Highest Risk: active campaign with ROAS < 2.0 and highest spend or highest CPA
    const riskOpp = campaigns.filter(c => c.roas < 2.0 && c.spend > 0).sort((a,b) => b.cpa - a.cpa)[0]
      || campaigns.sort((a,b) => a.roas - b.roas)[0];
    const highestRiskName = riskOpp ? riskOpp.name : "N/A";
    const highestRiskCpa = riskOpp ? riskOpp.cpa : 0;

    // Budget Recommendation & Projected impact
    const shiftPercent = 15;
    const recommendationText = riskOpp && scalingOpp 
      ? `Shift ${shiftPercent}% spend from ${riskOpp.name} into ${scalingOpp.name} and ${best ? best.name : "Top Performer"}.`
      : `Shift 15% spend from underperforming campaigns into top-performing scaling opportunities.`;
    
    const projectedImpactVal = riskOpp && scalingOpp 
      ? Math.round((riskOpp.spend * (shiftPercent / 100)) * (scalingOpp.roas - riskOpp.roas) * 30) // /month projection
      : Math.round(totals.spend * 0.15 * 30); // fallback projection

    const content: ReportContent = {
      greeting: `Good morning. Here's what happened yesterday.`,
      periodLabel: `${start.toLocaleDateString("en-US", { year: "numeric", month: "numeric", day: "numeric" })} - ${end.toLocaleDateString("en-US", { year: "numeric", month: "numeric", day: "numeric" })}`,
      totals,
      bestCampaign: best
        ? { name: best.name, platform: best.platform, roas: best.roas, note: data.headline }
        : null,
      worstCampaign: worst
        ? {
            name: worst.name,
            platform: worst.platform,
            issue: `ROAS at ${worst.roas.toFixed(2)}x, below account average.`,
            recommendedAction: "Review creative and audience targeting before adding further budget.",
          }
        : null,
      highlights: data.highlights,
      budgetMoves: data.budgetMoves,
      budgetRisks,
      scalingOpportunities,
      briefDetails: {
        campaignsAnalyzed: campaigns.length,
        topPerformerName: best ? best.name : "N/A",
        topPerformerRoas: best ? best.roas : 0,
        scalingOpportunityName,
        scalingOpportunityUpside,
        highestRiskName,
        highestRiskCpa,
        budgetRecommendation: recommendationText,
        projectedImpact: projectedImpactVal,
      }
    };

    const title = `Daily Brief — ${start.toLocaleDateString("en-US", { year: "numeric", month: "numeric", day: "numeric" })}`;

    if (existing) {
      return db.report.update({
        where: { id: existing.id },
        data: {
          title,
          content: content as any,
        },
      });
    }

    return db.report.create({
      data: {
        organizationId,
        createdById: userId,
        type: "DAILY_BRIEF",
        title,
        periodStart: start,
        periodEnd: end,
        content: content as any,
      },
    });
  },

  async list(organizationId: string) {
    return db.report.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 30 });
  },

  toMarkdown(content: ReportContent, title: string): string {
    if (content.briefDetails) {
      const d = content.briefDetails;
      const formatBriefValue = (val: number): string => {
        if (val >= 1000) {
          const k = val / 1000;
          return k % 1 === 0 ? `$${k.toFixed(0)}K` : `$${k.toFixed(1)}K`;
        }
        return `$${val.toFixed(0)}`;
      };
      const formatUpside = (val: number): string => {
        return `+$${val.toLocaleString()}`;
      };

      return [
        `# ${title}`,
        "",
        "## EXECUTIVE BRIEF",
        "",
        `**Campaigns analyzed**: ${d.campaignsAnalyzed}`,
        "",
        "**Total Spend**:",
        formatBriefValue(content.totals.spend),
        "",
        "**Revenue**:",
        formatBriefValue(content.totals.revenue),
        "",
        "**Profit**:",
        formatBriefValue(content.totals.profit),
        "",
        "**Blended ROAS**:",
        `${content.totals.roas.toFixed(2)}x`,
        "",
        "**Top Performer**:",
        `${d.topPerformerName}`,
        `ROAS ${d.topPerformerRoas.toFixed(2)}x`,
        "",
        "**Largest Scaling Opportunity**:",
        `${d.scalingOpportunityName}`,
        `Estimated upside ${formatUpside(d.scalingOpportunityUpside)}/month`,
        "",
        "**Highest Risk**:",
        `${d.highestRiskName}`,
        `CPA $${d.highestRiskCpa.toFixed(0)}`,
        "",
        "**Budget Recommendation**:",
        d.budgetRecommendation,
        "",
        "**Projected impact**:",
        `${formatUpside(d.projectedImpact)} revenue/month`,
      ].join("\n");
    }

    const lines: string[] = [`# ${title}`, "", content.greeting, ""];
    lines.push(`## Yesterday's Numbers`);
    lines.push(`- Spend: $${content.totals.spend.toFixed(0)}`);
    lines.push(`- Revenue: $${content.totals.revenue.toFixed(0)}`);
    lines.push(`- ROAS: ${content.totals.roas.toFixed(2)}x`);
    lines.push(`- CPA: $${content.totals.cpa.toFixed(2)}`);
    lines.push("");
    if (content.bestCampaign) {
      lines.push(`## Best Campaign`);
      lines.push(`**${content.bestCampaign.name}** — ${content.bestCampaign.roas.toFixed(2)}x ROAS`);
      lines.push(content.bestCampaign.note);
      lines.push("");
    }
    if (content.worstCampaign) {
      lines.push(`## Needs Attention`);
      lines.push(`**${content.worstCampaign.name}** — ${content.worstCampaign.issue}`);
      lines.push(`Recommended action: ${content.worstCampaign.recommendedAction}`);
      lines.push("");
    }
    if (content.scalingOpportunities.length) {
      lines.push(`## Scaling Opportunities`);
      for (const o of content.scalingOpportunities) {
        lines.push(`- **${o.campaignName}** (${o.platform}) — ${o.roas.toFixed(2)}x ROAS. ${o.recommendation}.`);
      }
      lines.push("");
    }
    if (content.budgetRisks.length) {
      lines.push(`## Budget Risks`);
      for (const r of content.budgetRisks) {
        lines.push(`- **${r.campaignName}** (${r.platform}) — ${r.issue}. Likely cause: ${r.likelyCause}.`);
      }
      lines.push("");
    }
    if (content.highlights.length) {
      lines.push(`## Highlights`);
      for (const h of content.highlights) {
        lines.push(`- **${h.title}**: ${h.body}`);
      }
      lines.push("");
    }
    if (content.budgetMoves.length) {
      lines.push(`## Recommended Budget Moves`);
      for (const m of content.budgetMoves) {
        lines.push(`- **${m.campaignName}**: ${m.action} — ${m.reason}`);
      }
    }
    return lines.join("\n");
  },
};
