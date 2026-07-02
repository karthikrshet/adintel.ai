import { db } from "@/lib/db";
import { generateText } from "@/services/ai/gemini-client";
import { copilotSystemPrompt, copilotUserPrompt } from "@/services/ai/prompts";
import { withComputedMetrics, type ChatCitation, type CopilotResponse } from "@/types";
import { formatCurrency, formatRoas } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Retrieval step: rather than dumping the entire campaign table into the
// prompt (expensive, and dilutes relevance), we pull a focused slice based
// on simple intent signals in the question. This is the "R" in RAG — a
// real implementation could swap this for a vector search over campaign
// summaries, but for a few hundred campaigns a targeted SQL query is both
// cheaper and more precise.
// ---------------------------------------------------------------------------

function extractCpaThreshold(question: string): number | null {
  const match = question.match(/\$?(\d+(?:\.\d+)?)\s*(?:cpa|cost per acquisition)/i)
    ?? question.match(/cpa\s*(?:above|over|greater than)\s*\$?(\d+(?:\.\d+)?)/i);
  return match?.[1] ? parseFloat(match[1]) : null;
}

async function retrieveCampaigns(organizationId: string, question: string) {
  const lower = question.toLowerCase();
  const cpaThreshold = extractCpaThreshold(question);

  const all = await db.campaign.findMany({ where: { organizationId } });
  const withMetrics = all.map(withComputedMetrics);

  if (cpaThreshold !== null) {
    return withMetrics.filter((c) => c.cpa > cpaThreshold).sort((a, b) => b.cpa - a.cpa);
  }

  if (/best performing|best campaign|top campaign|winning campaign|crushing it|killing it|ripping|top performer|highest roas/.test(lower)) {
    return withMetrics
      .filter((c) => c.status === "ACTIVE")
      .sort((a, b) => b.roas - a.roas)
      .slice(0, 3);
  }

  if (/scale|increase budget|double down/.test(lower)) {
    return withMetrics
      .filter((c) => c.status === "ACTIVE" && c.roas >= 3)
      .sort((a, b) => b.roas - a.roas)
      .slice(0, 8);
  }

  if (/waste|losing money|underperform|cut|pause|bleeding|burning|tanking|worst|draining|killing us|negative roas/.test(lower)) {
    return withMetrics
      .filter((c) => c.status === "ACTIVE" && (c.roas < 1.5 || c.ctr < 1.5))
      .sort((a, b) => a.roas - b.roas)
      .slice(0, 8);
  }

  if (/yesterday|today|drop|change|anomaly/.test(lower)) {
    // Pull campaigns with the largest week-over-week CTR delta using metric history.
    const withRecentMetrics = await db.campaign.findMany({
      where: { organizationId },
      include: { metrics: { orderBy: { date: "desc" }, take: 14 } },
    });
    return withRecentMetrics
      .map((c) => {
        const computed = withComputedMetrics(c);
        const recent = c.metrics.slice(0, 7);
        const prior = c.metrics.slice(7, 14);
        const recentCtr = avgCtr(recent);
        const priorCtr = avgCtr(prior);
        return { ...computed, recentCtr, priorCtr, ctrDelta: recentCtr - priorCtr };
      })
      .sort((a, b) => a.ctrDelta - b.ctrDelta)
      .slice(0, 8);
  }

  // Default: top 10 by spend, the most likely "what's going on overall" context.
  return withMetrics.sort((a, b) => b.spend - a.spend).slice(0, 10);
}

async function retrieveFatiguingCreatives(organizationId: string) {
  const creatives = await db.creative.findMany({
    where: { organizationId },
    orderBy: { fatigueScore: "desc" },
    take: 8,
  });
  return creatives;
}

function avgCtr(metrics: { impressions: number; clicks: number }[]): number {
  const totalImpressions = metrics.reduce((s, m) => s + m.impressions, 0);
  const totalClicks = metrics.reduce((s, m) => s + m.clicks, 0);
  return totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
}

function extractCitations(answer: string, campaigns: Array<{ id: string; name: string; roas: number; cpa: number; spend: number }>): ChatCitation[] {
  const citations: ChatCitation[] = [];
  for (const c of campaigns) {
    if (answer.includes(c.name)) {
      citations.push({
        campaignId: c.id,
        campaignName: c.name,
        metric: "ROAS / CPA",
        value: `${formatRoas(c.roas)} ROAS · ${formatCurrency(c.cpa)} CPA`,
      });
    }
  }
  return citations.slice(0, 5);
}

function ruleBasedAnswer(question: string, campaigns: Awaited<ReturnType<typeof retrieveCampaigns>>): string {
  if (campaigns.length === 0) {
    return "Nothing in the account matches that right now — either every campaign clears the bar, or none of them do. Worth a second look at the filter.";
  }
  const lines = campaigns.slice(0, 5).map((c) => {
    return `${c.name} (${c.platform}): ${formatRoas(c.roas)} ROAS, ${formatCurrency(c.cpa)} CPA, $${c.spend.toFixed(0)} spend`;
  });
  return `Here's what the numbers say:\n\n${lines.join("\n")}`;
}

function ruleBasedCreativeFatigueAnswer(creatives: Awaited<ReturnType<typeof retrieveFatiguingCreatives>>): string {
  if (creatives.length === 0) {
    return "No creatives have been analyzed yet — upload one in the Creative Lab and I'll flag fatigue as soon as there's a score to work with.";
  }
  const lines = creatives
    .filter((c) => (c.fatigueScore ?? 0) >= 40)
    .slice(0, 5)
    .map((c) => `${c.name}: fatigue score ${c.fatigueScore}/100${c.marketingAngle ? ` (${c.marketingAngle})` : ""}`);
  if (lines.length === 0) {
    return "Nothing is fatiguing right now — every analyzed creative is under a 40/100 fatigue score.";
  }
  return `These are wearing out fastest:\n\n${lines.join("\n")}\n\nRotate in a fresh variant before frequency climbs further on these.`;
}

export const CopilotService = {
  async ask(organizationId: string, question: string): Promise<CopilotResponse> {
    const lower = question.toLowerCase();

    if (/fatigu|wearing out|tired creative|refresh creative/.test(lower)) {
      const creatives = await retrieveFatiguingCreatives(organizationId);
      const contextJson = JSON.stringify(
        creatives.map((c) => ({ name: c.name, fatigueScore: c.fatigueScore, angle: c.marketingAngle, whyItWorks: c.whyItWorks })),
        null,
        2
      );
      const { text } = await generateText(
        copilotUserPrompt(question, contextJson),
        () => ruleBasedCreativeFatigueAnswer(creatives),
        { system: copilotSystemPrompt() }
      );
      return {
        answer: text,
        citations: [],
        suggestedFollowUps: ["Which campaigns should I scale?", "What is my best performing campaign?", "Which campaigns are wasting money?"],
      };
    }

    const campaigns = await retrieveCampaigns(organizationId, question);

    const contextJson = JSON.stringify(
      campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        platform: c.platform,
        status: c.status,
        spend: Math.round(c.spend),
        revenue: Math.round(c.revenue),
        roas: Number(c.roas.toFixed(2)),
        cpa: Number(c.cpa.toFixed(2)),
        ctr: Number(c.ctr.toFixed(2)),
      })),
      null,
      2
    );

    const { text } = await generateText(
      copilotUserPrompt(question, contextJson),
      () => ruleBasedAnswer(question, campaigns),
      { system: copilotSystemPrompt() }
    );

    const citations = extractCitations(text, campaigns);
    const suggestedFollowUps = [
      "Which campaigns should I scale this week?",
      "Show campaigns with CPA above $50",
      "Which creatives are fatiguing?",
    ];

    return { answer: text, citations, suggestedFollowUps };
  },

  async getOrCreateSession(organizationId: string, userId: string, sessionId?: string) {
    if (sessionId) {
      const existing = await db.chatSession.findFirst({ where: { id: sessionId, organizationId } });
      if (existing) return existing;
    }
    return db.chatSession.create({
      data: { organizationId, userId, title: "New conversation" },
    });
  },

  async appendMessage(sessionId: string, role: "USER" | "ASSISTANT", content: string, citations?: ChatCitation[]) {
    return db.chatMessage.create({
      data: { chatSessionId: sessionId, role, content, citations: citations as any },
    });
  },

  async history(sessionId: string) {
    return db.chatMessage.findMany({ where: { chatSessionId: sessionId }, orderBy: { createdAt: "asc" } });
  },
};
