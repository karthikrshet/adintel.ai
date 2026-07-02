import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { CampaignAnalysisService } from "@/services/campaign-analysis.service";

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "campaign:read" });
    const insights = await db.insight.findMany({
      where: { organizationId: session.user.organizationId, dismissed: false },
      orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
      take: 25,
      include: { campaign: { select: { id: true, name: true, platform: true } } },
    });
    return NextResponse.json({ insights });
  });
}

// Triggers a fresh AI pass over every active campaign. Rate limited tightly
// since this fans out into one model call per campaign.
export async function POST() {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "campaign:write",
      rateLimitKey: "insights.analyze",
      rateLimit: { limit: 3, windowMs: 5 * 60_000 },
    });
    const results = await CampaignAnalysisService.analyzeAllActive(session.user.organizationId);

    await db.auditLog.create({
      data: {
        organizationId: session.user.organizationId,
        userId: session.user.id,
        action: "insights.analysis_run",
        metadata: { campaignsAnalyzed: results.length },
      },
    });

    return NextResponse.json({ analyzed: results.length });
  });
}
