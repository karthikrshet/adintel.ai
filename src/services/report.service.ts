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

async function computeTotals(organizationId: string, start: Date, end: Date): Promise<{ current: DashboardTotals; }> {
  const metrics = await db.campaignMetric.findMany({
    where: { campaign: { organizationId }, date: { gte: start, lte: end } },
  });
  const priorStart = new Date(start);
  priorStart.setDate(priorStart.getDate() - (end.getTime() - start.getTime()) / 86_400_000);
  const priorMetrics = await db.campaignMetric.findMany({
    where: { campaign: { organizationId }, date: { gte: priorStart, lt: start } },
  });

  const sum = (rows: typeof metrics) =>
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

  const cur = sum(metrics);
  const prior = sum(priorMetrics);
  const activeCampaigns = await db.campaign.count({ where: { organizationId, status: "ACTIVE" } });

  const roas = cur.spend > 0 ? cur.revenue / cur.spend : 0;
  const priorRoas = prior.spend > 0 ? prior.revenue / prior.spend : 0;
  const cpa = cur.conversions > 0 ? cur.spend / cur.conversions : 0;
  const priorCpa = prior.conversions > 0 ? prior.spend / prior.conversions : 0;
  const profit = cur.revenue - cur.spend;
  const priorProfit = prior.revenue - prior.spend;

  return {
    current: {
      spend: cur.spend,
      revenue: cur.revenue,
      roas,
      cpa,
      ctr: cur.impressions > 0 ? (cur.clicks / cur.impressions) * 100 : 0,
      cpc: cur.clicks > 0 ? cur.spend / cur.clicks : 0,
      conversions: cur.conversions,
      activeCampaigns,
      spendDelta: pctChange(cur.spend, prior.spend),
      revenueDelta: pctChange(cur.revenue, prior.revenue),
      roasDelta: pctChange(roas, priorRoas),
      cpaDelta: pctChange(cpa, priorCpa),
      profit,
      profitDelta: pctChange(profit, priorProfit),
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
  async generateDailyBrief(organizationId: string, userId?: string) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const start = new Date(end);
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);

    const existing = await db.report.findFirst({
      where: {
        organizationId,
        type: "DAILY_BRIEF",
        periodStart: start,
      },
    });
    if (existing) return existing;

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

    const content: ReportContent = {
      greeting: `Good morning. Here's what happened yesterday.`,
      periodLabel: `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`,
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
    };

    return db.report.create({
      data: {
        organizationId,
        createdById: userId,
        type: "DAILY_BRIEF",
        title: `Daily Brief — ${start.toLocaleDateString()}`,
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
