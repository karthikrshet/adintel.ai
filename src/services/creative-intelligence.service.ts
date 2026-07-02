import { db } from "@/lib/db";
import { generateJSON } from "@/services/ai/gemini-client";
import { creativeAnalysisPrompt } from "@/services/ai/prompts";
import type { CreativeAnalysisResult } from "@/types";
import type { CreativeType } from "@prisma/client";
import { ApiError } from "@/lib/api-context";

function validateCreativeInput(name: string, rawCopy?: string, assetUrl?: string) {
  const text = (rawCopy ?? "").trim();
  const lowerName = name.trim().toLowerCase();

  const garbageWords = ["test", "hello", "abc", "123", "na", "n/a", "none", "draft", "garbage", "placeholder", "xyz", "asdf", "qwerty", "test creative"];
  
  if (garbageWords.includes(lowerName)) {
    throw new ApiError(400, "Not enough creative content to analyze. Please provide a realistic creative title.");
  }

  if (!text && !assetUrl) {
    throw new ApiError(400, "Not enough creative content to analyze. Please fill in the creative copy/script field or provide an asset URL.");
  }

  if (text) {
    const lowerText = text.toLowerCase();
    if (text.length < 15) {
      throw new ApiError(400, "Not enough creative content to analyze. Please provide a headline, copy, script, or creative text of at least 15 characters.");
    }

    if (garbageWords.includes(lowerText) || (/^[a-z0-9\s]{1,10}$/i.test(lowerText) && garbageWords.some(w => lowerText.includes(w)))) {
      throw new ApiError(400, "Not enough creative content to analyze. Avoid short placeholder or test text.");
    }

    const uniqueWords = new Set(lowerText.split(/\s+/));
    if (uniqueWords.size < 3) {
      throw new ApiError(400, "Not enough creative content to analyze. Input is too simple or repetitive.");
    }
  }
}

function ruleBasedCreativeAnalysis(name: string, rawCopy: string): CreativeAnalysisResult {
  const lower = rawCopy.toLowerCase();
  const hasUrgency = /now|today|before|limited|hurry/.test(lower);
  const hasAuthority = /doctor|expert|study|research|scientist/.test(lower);
  const hasSocialProof = /people|customers|reviews|testimonial|thousands/.test(lower);

  const hookType = hasAuthority ? "Authority reveal" : hasSocialProof ? "Social proof" : "Curiosity gap";
  const trustSignals = hasAuthority ? "Implied expert/professional endorsement" : "Peer social proof";
  const angle = hasUrgency ? "Urgency-driven limited window" : "Problem-agitate-solve";

  return {
    hookType,
    painPoint: "Frustration with past failed attempts at solving this problem",
    audience: "Adults seeking a faster, lower-effort solution",
    emotionalTrigger: hasUrgency ? "Fear of missing out" : "Hope / relief",
    ctaStyle: "Low-friction, curiosity-preserving (\"see how it works\")",
    trustSignals,
    marketingAngle: angle,
    whyItWorks:
      "Leads with a credibility or proof signal before the ask, which lowers skepticism, then keeps the CTA soft so the click feels like information-gathering rather than a purchase decision.",
    fatigueScore: Math.round(30 + Math.random() * 40),
    generatedHeadlines: [
      `${name}: The Detail Everyone Skips`,
      "Why This Keeps Outperforming Everything Else We've Tried",
      "The 60-Second Version of This Story",
      "What Changed When We Stopped Doing It The Hard Way",
      "This Shouldn't Work As Well As It Does",
      "The Honest Before/After",
      "Nobody Talks About This Part",
      "Why Locals Are Switching This Month",
      "The Method Behind The Result",
      "Three Numbers That Explain Everything",
    ],
    generatedCtas: [
      "See How It Works",
      "Check If You Qualify",
      "Watch the Full Story",
      "Get Your Free Breakdown",
      "Start Here",
      "See My Results",
      "Find Out in 60 Seconds",
      "Take the Quiz",
      "Claim Your Spot",
      "Learn the Method",
    ],
    generatedAngles: [
      "Authority reveal",
      "UGC testimonial carousel",
      "Problem reframe (\"it's not your fault\")",
      "Before/after proof stack",
      "Insider secret / contrarian take",
      "Cost-of-inaction framing",
      "Comparison vs status quo",
      "Founder origin story",
      "Data-led credibility hook",
      "Community / belonging angle",
    ],
    generatedVariations: [
      "Same hook, UGC delivery instead of polished VSL",
      "Same offer, testimonial-led opening instead of authority hook",
      "Shortened 15s cutdown optimized for TikTok/Reels",
      "Text-overlay-first version for sound-off viewing",
      "Split-test CTA: soft ask vs direct ask",
      "Same angle, different spokesperson demographic",
      "Static carousel version of the video narrative",
      "Add captions emphasizing the proof moment",
      "Open on the result, then explain the method (reverse order)",
      "Pair with a urgency-framed offer end card",
    ],
  };
}

export const CreativeIntelligenceService = {
  async analyze(input: {
    organizationId: string;
    type: CreativeType;
    name: string;
    rawCopy?: string;
    assetUrl?: string;
  }) {
    validateCreativeInput(input.name, input.rawCopy, input.assetUrl);
    const copyForAnalysis = input.rawCopy ?? `[${input.type} asset: ${input.assetUrl}]`;

    const { data } = await generateJSON<CreativeAnalysisResult>(
      creativeAnalysisPrompt(input.name, copyForAnalysis),
      () => ruleBasedCreativeAnalysis(input.name, copyForAnalysis)
    );

    const creative = await db.creative.create({
      data: {
        organizationId: input.organizationId,
        type: input.type,
        name: input.name,
        rawCopy: input.rawCopy,
        assetUrl: input.assetUrl,
        hookType: data.hookType,
        painPoint: data.painPoint,
        audience: data.audience,
        emotionalTrigger: data.emotionalTrigger,
        ctaStyle: data.ctaStyle,
        trustSignals: data.trustSignals,
        marketingAngle: data.marketingAngle,
        whyItWorks: data.whyItWorks,
        fatigueScore: data.fatigueScore,
        generatedHeadlines: data.generatedHeadlines,
        generatedCtas: data.generatedCtas,
        generatedAngles: data.generatedAngles,
        generatedVariations: data.generatedVariations,
      },
    });

    return creative;
  },

  async list(organizationId: string) {
    return db.creative.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    });
  },
};
