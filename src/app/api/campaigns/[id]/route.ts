import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling, ApiError } from "@/lib/api-context";
import { withComputedMetrics } from "@/types";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "campaign:read" });
    const { id } = await params;

    const campaign = await db.campaign.findFirst({
      where: { id, organizationId: session.user.organizationId },
      include: {
        adSets: { include: { ads: true } },
        metrics: { orderBy: { date: "asc" } },
        insights: { orderBy: { createdAt: "desc" }, take: 10 },
        analyses: { orderBy: { createdAt: "desc" }, take: 5 },
      },
    });

    if (!campaign) {
      throw new ApiError(404, "Campaign not found");
    }

    return NextResponse.json({ campaign: withComputedMetrics(campaign) });
  });
}
