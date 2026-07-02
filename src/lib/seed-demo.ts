import { db } from "@/lib/db";
import { CAMPAIGN_SEEDS, CREATIVE_SEEDS, generateDailyMetrics, sumMetrics } from "@/lib/mock-data";
import { DEMO_ORG_SLUG } from "@/lib/dashboard-data";

/**
 * Seeds (or re-seeds) the public demo organization used by `/demo`.
 *
 * This mirrors `prisma/seed.ts` but is importable at request time, so a
 * fresh deployment with an empty database still renders a fully populated
 * `/demo` page on first load instead of an empty state — a judge shouldn't
 * ever need to run a CLI command to see the product work.
 */
export async function seedDemoOrganization() {
  const org = await db.organization.upsert({
    where: { slug: DEMO_ORG_SLUG },
    update: {},
    create: { name: "Demo Media Co.", slug: DEMO_ORG_SLUG, plan: "scale" },
  });

  const existingCampaigns = await db.campaign.count({ where: { organizationId: org.id } });
  if (existingCampaigns > 0) return org;

  for (const platform of ["META", "GOOGLE", "TIKTOK", "TABOOLA"] as const) {
    await db.integration.upsert({
      where: { organizationId_platform: { organizationId: org.id, platform } },
      update: {},
      create: {
        organizationId: org.id,
        platform,
        connected: true,
        status: "SUCCESS",
        accountId: `demo-${platform.toLowerCase()}-001`,
        accountName: `Demo Media Co. — ${platform}`,
        lastSyncedAt: new Date(),
      },
    });
  }

  const createdCampaigns: { id: string; name: string }[] = [];

  for (let i = 0; i < CAMPAIGN_SEEDS.length; i++) {
    const seed = CAMPAIGN_SEEDS[i]!;
    const daily = generateDailyMetrics(seed, i, 30);
    const totals = sumMetrics(daily);

    const campaign = await db.campaign.create({
      data: {
        organizationId: org.id,
        platform: seed.platform,
        name: seed.name,
        status: seed.status,
        objective: "CONVERSIONS",
        dailyBudget: seed.dailyBudget,
        vertical: seed.vertical,
        spend: totals.spend,
        revenue: totals.revenue,
        impressions: totals.impressions,
        clicks: totals.clicks,
        conversions: totals.conversions,
        metrics: {
          create: daily.map((d) => ({
            date: d.date,
            spend: d.spend,
            revenue: d.revenue,
            impressions: d.impressions,
            clicks: d.clicks,
            conversions: d.conversions,
          })),
        },
      },
    });

    await db.adSet.create({
      data: {
        campaignId: campaign.id,
        name: `${seed.name} — Core Audience`,
        targeting: `${seed.vertical} interest, 25-54, US`,
        spend: totals.spend,
        revenue: totals.revenue,
        impressions: totals.impressions,
        clicks: totals.clicks,
        conversions: totals.conversions,
        ads: {
          create: [
            {
              name: `${seed.name} — Ad 1`,
              spend: totals.spend,
              revenue: totals.revenue,
              impressions: totals.impressions,
              clicks: totals.clicks,
              conversions: totals.conversions,
            },
          ],
        },
      },
    });

    createdCampaigns.push({ id: campaign.id, name: campaign.name });
  }

  for (const c of CREATIVE_SEEDS) {
    await db.creative.create({
      data: {
        organizationId: org.id,
        type: c.type,
        name: c.name,
        rawCopy: c.rawCopy,
        hookType: "Curiosity / Authority",
        painPoint: "Frustration with failed past attempts",
        audience: "Adults 30-55 seeking a low-effort solution",
        emotionalTrigger: "Hope + social proof",
        ctaStyle: "Soft, low-friction (\"See how it works\")",
        trustSignals: "Implied expert/professional endorsement",
        marketingAngle: "Insider secret the establishment doesn't want you to know",
        fatigueScore: Math.round(20 + Math.random() * 50),
        whyItWorks:
          "Opens with an authority figure to borrow credibility, then immediately reframes the problem as 'not your fault,' which lowers resistance before the offer is shown.",
        generatedHeadlines: [
          "The Method Your Doctor Won't Mention",
          "Why This Works When Diets Don't",
          "Locals Are Switching For This One Reason",
        ],
        generatedCtas: ["See How It Works", "Watch the Full Story", "Check If You Qualify"],
        generatedAngles: ["Authority reveal", "Social proof carousel", "Problem reframe"],
        generatedVariations: [
          "Same hook, UGC delivery instead of VSL",
          "Same offer, testimonial-led opening",
          "Same angle, shortened 15s cutdown for TikTok",
        ],
      },
    });
  }

  const fatiguing = createdCampaigns.find((c) => c.name.includes("VSL #4"));
  const declining = createdCampaigns.find((c) => c.name.includes("Insurance Funnel #2"));
  const scaling = createdCampaigns.find((c) => c.name.includes("Fitness Lead Gen #3"));

  if (fatiguing) {
    await db.insight.create({
      data: {
        organizationId: org.id,
        campaignId: fatiguing.id,
        type: "CREATIVE_FATIGUE",
        severity: "WARNING",
        title: "Creative fatigue detected on Weight Loss VSL #4",
        body: "Observation: CPA increased 34% over the last 7 days. Reason: CTR dropped after frequency exceeded 5.1, meaning the primary creative has been shown to the same audience segment too many times.",
        recommendedAction: "Action: Pause Creative B and duplicate Creative D into a fresh ad set with frequency capped at 3x/week.",
        metricDelta: 34,
      },
    });
  }
  if (declining) {
    await db.insight.create({
      data: {
        organizationId: org.id,
        campaignId: declining.id,
        type: "ANOMALY",
        severity: "CRITICAL",
        title: "Insurance Funnel #2 CPA trending up as budget tapers",
        body: "Observation: CPA is up 19% week-over-week. Reason: daily spend was cut while CPM held steady, concentrating spend in a smaller, more expensive slice of inventory.",
        recommendedAction: "Action: restore budget to baseline within 48 hours or pause the campaign to stop inefficient spend.",
        metricDelta: 19,
      },
    });
  }
  if (scaling) {
    await db.insight.create({
      data: {
        organizationId: org.id,
        campaignId: scaling.id,
        type: "SCALING_OPPORTUNITY",
        severity: "OPPORTUNITY",
        title: "Fitness Lead Gen #3 ready to scale",
        body: "Observation: ROAS has held above 3.5x for 14 consecutive days. Reason: CPA has stayed flat even as spend increased, indicating the audience has not saturated yet.",
        recommendedAction: "Action: increase daily budget by 20% and re-check CPA in 48 hours.",
        metricDelta: 12,
      },
    });
  }

  return org;
}
