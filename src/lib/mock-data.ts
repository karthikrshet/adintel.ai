// Realistic mock data generator for AdIntel AI.
//
// Used by `prisma/seed.ts` to populate a demo organization so the product
// is fully explorable the moment `npm run db:seed` finishes — no live ad
// account connection required. Every number is generated with a plausible
// underlying story (e.g. a creative-fatigue campaign whose CTR decays over
// 30 days), not pure randomness, so the AI insight engine has something
// real to find.

export type Vertical =
  | "Weight Loss"
  | "Insurance"
  | "Personal Finance"
  | "Skincare"
  | "Solar"
  | "Home Security"
  | "Fitness"
  | "Online Education";

export type PlatformKey = "META" | "GOOGLE" | "TIKTOK" | "TABOOLA";

export interface MockCampaignSeed {
  name: string;
  platform: PlatformKey;
  vertical: Vertical;
  status: "ACTIVE" | "PAUSED" | "ENDED" | "DRAFT";
  dailyBudget: number;
  // Story arc shapes the 30-day metric curve.
  arc: "scaling" | "fatiguing" | "stable" | "volatile" | "new" | "declining_budget";
  baseSpendPerDay: number;
  baseCtr: number; // percent
  baseCvr: number; // percent of clicks that convert
  baseAov: number; // average order/commission value
}

export const CAMPAIGN_SEEDS: MockCampaignSeed[] = [
  { name: "Weight Loss VSL #4", platform: "META", vertical: "Weight Loss", status: "ACTIVE", dailyBudget: 1200, arc: "fatiguing", baseSpendPerDay: 1150, baseCtr: 2.1, baseCvr: 4.8, baseAov: 62 },
  { name: "Weight Loss VSL #5 — UGC", platform: "META", vertical: "Weight Loss", status: "ACTIVE", dailyBudget: 900, arc: "scaling", baseSpendPerDay: 740, baseCtr: 3.4, baseCvr: 6.1, baseAov: 62 },
  { name: "Keto Quiz Funnel", platform: "TABOOLA", vertical: "Weight Loss", status: "ACTIVE", dailyBudget: 600, arc: "stable", baseSpendPerDay: 580, baseCtr: 0.9, baseCvr: 3.2, baseAov: 48 },
  { name: "Insurance Funnel #2", platform: "META", vertical: "Insurance", status: "ACTIVE", dailyBudget: 800, arc: "declining_budget", baseSpendPerDay: 760, baseCtr: 1.6, baseCvr: 2.9, baseAov: 110 },
  { name: "Medicare Advantage — Search", platform: "GOOGLE", vertical: "Insurance", status: "ACTIVE", dailyBudget: 1500, arc: "stable", baseSpendPerDay: 1420, baseCtr: 5.2, baseCvr: 7.4, baseAov: 145 },
  { name: "Auto Insurance Comparison", platform: "GOOGLE", vertical: "Insurance", status: "ACTIVE", dailyBudget: 1100, arc: "volatile", baseSpendPerDay: 1050, baseCtr: 4.1, baseCvr: 5.0, baseAov: 88 },
  { name: "Debt Relief Lead Gen", platform: "META", vertical: "Personal Finance", status: "ACTIVE", dailyBudget: 950, arc: "scaling", baseSpendPerDay: 880, baseCtr: 2.8, baseCvr: 5.5, baseAov: 95 },
  { name: "Credit Card Affiliate — Search", platform: "GOOGLE", vertical: "Personal Finance", status: "PAUSED", dailyBudget: 0, arc: "declining_budget", baseSpendPerDay: 0, baseCtr: 3.5, baseCvr: 4.4, baseAov: 70 },
  { name: "Glow Serum — Spark Ads", platform: "TIKTOK", vertical: "Skincare", status: "ACTIVE", dailyBudget: 700, arc: "scaling", baseSpendPerDay: 660, baseCtr: 4.9, baseCvr: 3.8, baseAov: 38 },
  { name: "Anti-Aging Cream — UGC v3", platform: "TIKTOK", vertical: "Skincare", status: "ACTIVE", dailyBudget: 500, arc: "fatiguing", baseSpendPerDay: 480, baseCtr: 3.2, baseCvr: 3.1, baseAov: 42 },
  { name: "Solar Quote Funnel — National", platform: "GOOGLE", vertical: "Solar", status: "ACTIVE", dailyBudget: 2000, arc: "stable", baseSpendPerDay: 1900, baseCtr: 6.8, baseCvr: 9.2, baseAov: 210 },
  { name: "Solar — Facebook Lead Form", platform: "META", vertical: "Solar", status: "ACTIVE", dailyBudget: 1300, arc: "volatile", baseSpendPerDay: 1250, baseCtr: 1.9, baseCvr: 4.0, baseAov: 195 },
  { name: "Home Security Bundle", platform: "META", vertical: "Home Security", status: "ACTIVE", dailyBudget: 600, arc: "new", baseSpendPerDay: 420, baseCtr: 2.6, baseCvr: 4.6, baseAov: 80 },
  { name: "Fitness Lead Gen #3", platform: "META", vertical: "Fitness", status: "ACTIVE", dailyBudget: 850, arc: "scaling", baseSpendPerDay: 790, baseCtr: 3.9, baseCvr: 7.8, baseAov: 55 },
  { name: "12-Week Transformation — TikTok", platform: "TIKTOK", vertical: "Fitness", status: "ACTIVE", dailyBudget: 650, arc: "stable", baseSpendPerDay: 610, baseCtr: 5.5, baseCvr: 4.9, baseAov: 49 },
  { name: "Online Coding Bootcamp", platform: "GOOGLE", vertical: "Online Education", status: "ACTIVE", dailyBudget: 1100, arc: "stable", baseSpendPerDay: 1040, baseCtr: 4.4, baseCvr: 3.6, baseAov: 320 },
  { name: "Data Analytics Cert — Native", platform: "TABOOLA", vertical: "Online Education", status: "ACTIVE", dailyBudget: 400, arc: "fatiguing", baseSpendPerDay: 380, baseCtr: 0.7, baseCvr: 2.1, baseAov: 280 },
  { name: "Spanish Fluency App — Retargeting", platform: "META", vertical: "Online Education", status: "DRAFT", dailyBudget: 300, arc: "new", baseSpendPerDay: 0, baseCtr: 0, baseCvr: 0, baseAov: 60 },
];

// Simple seeded PRNG so a given seed always reproduces the same "random"
// curve — useful for stable demo screenshots and reproducible local runs.
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DailyPoint {
  date: Date;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
}

/**
 * Builds a 30-day metric history for a campaign whose shape matches its
 * narrative `arc` — e.g. "fatiguing" campaigns show CTR/CVR decaying ~30%
 * over the window, which is exactly the pattern the AI insight engine is
 * designed to catch and explain.
 */
export function generateDailyMetrics(seedDef: MockCampaignSeed, seedIndex: number, days = 30): DailyPoint[] {
  const rand = mulberry32(1000 + seedIndex * 97);
  const points: DailyPoint[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const progress = (days - 1 - i) / (days - 1); // 0 -> 1 across the window

    let spendMultiplier = 1;
    let ctrMultiplier = 1;
    let cvrMultiplier = 1;

    switch (seedDef.arc) {
      case "fatiguing":
        ctrMultiplier = 1.25 - progress * 0.55; // steady decay
        cvrMultiplier = 1.15 - progress * 0.4;
        break;
      case "scaling":
        spendMultiplier = 0.7 + progress * 0.6; // budget ramped up
        ctrMultiplier = 0.95 + progress * 0.2;
        break;
      case "stable":
        spendMultiplier = 0.95 + rand() * 0.1;
        ctrMultiplier = 0.97 + rand() * 0.06;
        break;
      case "volatile":
        spendMultiplier = 0.7 + rand() * 0.6;
        ctrMultiplier = 0.6 + rand() * 0.8;
        cvrMultiplier = 0.6 + rand() * 0.8;
        break;
      case "new":
        spendMultiplier = progress < 0.7 ? 0 : (progress - 0.7) / 0.3;
        ctrMultiplier = 0.9 + rand() * 0.2;
        break;
      case "declining_budget":
        spendMultiplier = 1.3 - progress * 1.1;
        ctrMultiplier = 0.95 + rand() * 0.1;
        break;
    }

    const noise = 0.92 + rand() * 0.16;
    const spend = Math.max(0, seedDef.baseSpendPerDay * spendMultiplier * noise);
    const ctr = Math.max(0.05, seedDef.baseCtr * ctrMultiplier * (0.9 + rand() * 0.2));
    const cvr = Math.max(0.2, seedDef.baseCvr * cvrMultiplier * (0.9 + rand() * 0.2));

    // Back into impressions/clicks from spend using a plausible CPM.
    const cpm = 8 + rand() * 14; // $8-22 CPM
    const impressions = spend > 0 ? Math.round((spend / cpm) * 1000) : 0;
    const clicks = Math.round(impressions * (ctr / 100));
    const conversions = Math.round(clicks * (cvr / 100));
    const revenue = conversions * seedDef.baseAov * (0.9 + rand() * 0.2);

    points.push({ date, spend: round2(spend), impressions, clicks, conversions, revenue: round2(revenue) });
  }

  return points;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function sumMetrics(points: DailyPoint[]) {
  return points.reduce(
    (acc, p) => ({
      spend: acc.spend + p.spend,
      impressions: acc.impressions + p.impressions,
      clicks: acc.clicks + p.clicks,
      conversions: acc.conversions + p.conversions,
      revenue: acc.revenue + p.revenue,
    }),
    { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 }
  );
}

export const CREATIVE_SEEDS = [
  {
    name: "VSL #4 — \"Doctor Discovers\" Hook",
    type: "VIDEO" as const,
    rawCopy:
      "A local doctor reveals the morning ritual that's helping people lose weight without giving up carbs. Click to watch the full story before it's taken down.",
  },
  {
    name: "UGC Testimonial — Before/After Carousel",
    type: "IMAGE" as const,
    rawCopy:
      "I tried everything. Then a friend told me about this. 90 days later, down 34 lbs. Swipe to see my exact routine.",
  },
  {
    name: "Insurance — \"Are You Overpaying\" Static",
    type: "IMAGE" as const,
    rawCopy:
      "Drivers in your area are switching and saving an average of $610/year. See your rate in 2 minutes, no phone call required.",
  },
  {
    name: "Skincare — Dermatologist POV Reel",
    type: "VIDEO" as const,
    rawCopy:
      "As a dermatologist, I get asked about this serum every week. Here's what's actually in it, and why it's different from what's on the shelf at Sephora.",
  },
];

export const FIRST_NAMES = ["Matt", "Jordan", "Priya", "Alex", "Sam"];
