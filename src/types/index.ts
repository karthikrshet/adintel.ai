import type {
  Campaign,
  CampaignMetric,
  Insight,
  InsightSeverity,
  InsightType,
  Platform,
} from "@prisma/client";

// ---------------------------------------------------------------------------
// Computed campaign metrics (CPA, ROAS, CTR, CPC are never stored — always
// derived from spend/revenue/clicks/conversions so they can never drift out
// of sync with their inputs).
// ---------------------------------------------------------------------------

export interface CampaignWithMetrics extends Campaign {
  roas: number;
  cpa: number;
  ctr: number;
  cpc: number;
  conversionRate: number;
}

import { MetricsService } from "@/lib/analytics/metrics-service";

export function withComputedMetrics(campaign: Campaign): CampaignWithMetrics {
  const computed = MetricsService.compute(campaign);
  return { ...campaign, ...computed };
}

export interface DashboardTotals {
  spend: number;
  revenue: number;
  roas: number;
  cpa: number;
  ctr: number;
  cpc: number;
  conversions: number;
  activeCampaigns: number;
  spendDelta: number;
  revenueDelta: number;
  roasDelta: number;
  cpaDelta: number;
  profit: number;
  profitDelta: number;
}

export interface PlatformBreakdownEntry {
  platform: Platform;
  spend: number;
  revenue: number;
  roas: number;
  share: number;
}

export interface TrendPoint {
  date: string;
  spend: number;
  revenue: number;
  roas: number;
  conversions: number;
  cpa: number;
}

export type { CampaignMetric, Insight, InsightSeverity, InsightType };

// ---------------------------------------------------------------------------
// AI Copilot
// ---------------------------------------------------------------------------

export interface ChatCitation {
  campaignId: string;
  campaignName: string;
  metric: string;
  value: string;
}

export interface CopilotResponse {
  answer: string;
  citations: ChatCitation[];
  suggestedFollowUps: string[];
}

// ---------------------------------------------------------------------------
// Creative Intelligence
// ---------------------------------------------------------------------------

export interface CreativeAnalysisResult {
  hookType: string;
  painPoint: string;
  audience: string;
  emotionalTrigger: string;
  ctaStyle: string;
  trustSignals: string;
  marketingAngle: string;
  whyItWorks: string;
  fatigueScore: number;
  generatedHeadlines: string[];
  generatedCtas: string[];
  generatedAngles: string[];
  generatedVariations: string[];
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export interface ReportContent {
  greeting: string;
  periodLabel: string;
  totals: DashboardTotals;
  bestCampaign: {
    name: string;
    platform: Platform;
    roas: number;
    note: string;
  } | null;
  worstCampaign: {
    name: string;
    platform: Platform;
    issue: string;
    recommendedAction: string;
  } | null;
  highlights: Array<{ title: string; body: string; severity: InsightSeverity }>;
  budgetMoves: Array<{ campaignName: string; action: string; reason: string }>;
  budgetRisks: Array<{ campaignName: string; platform: Platform; issue: string; likelyCause: string }>;
  scalingOpportunities: Array<{ campaignName: string; platform: Platform; roas: number; recommendation: string }>;
  briefDetails?: {
    campaignsAnalyzed: number;
    topPerformerName: string;
    topPerformerRoas: number;
    scalingOpportunityName: string;
    scalingOpportunityUpside: number;
    highestRiskName: string;
    highestRiskCpa: number;
    budgetRecommendation: string;
    projectedImpact: number;
  };
}

// ---------------------------------------------------------------------------
// Budget Optimization Agent
// ---------------------------------------------------------------------------

export type BudgetActionKind = "INCREASE_BUDGET" | "DECREASE_BUDGET" | "PAUSE" | "MAINTAIN";

export interface BudgetRecommendation {
  campaignId: string;
  campaignName: string;
  platform: Platform;
  kind: BudgetActionKind;
  changePercent: number;
  confidence: number; // 0-1
  reasoning: string;
  metrics: { roas: number; cpa: number; ctr: number };
  estimatedImpact?: string;
}
