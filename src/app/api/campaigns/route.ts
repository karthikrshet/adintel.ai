import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { campaignQuerySchema } from "@/lib/validations";
import { withComputedMetrics } from "@/types";

export async function GET(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "campaign:read" });
    const { searchParams } = new URL(req.url);

    const parsed = campaignQuerySchema.parse({
      platform: searchParams.get("platform") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
      order: searchParams.get("order") ?? undefined,
      search: searchParams.get("search") ?? undefined,
    });

    const campaigns = await db.campaign.findMany({
      where: {
        organizationId: session.user.organizationId,
        platform: parsed.platform,
        status: parsed.status,
        name: parsed.search ? { contains: parsed.search, mode: "insensitive" } : undefined,
      },
    });

    const withMetrics = campaigns.map(withComputedMetrics);

    withMetrics.sort((a, b) => {
      const dir = parsed.order === "asc" ? 1 : -1;
      switch (parsed.sort) {
        case "roas":
          return (a.roas - b.roas) * dir;
        case "cpa":
          return (a.cpa - b.cpa) * dir;
        case "ctr":
          return (a.ctr - b.ctr) * dir;
        case "conversions":
          return (a.conversions - b.conversions) * dir;
        default:
          return (a.spend - b.spend) * dir;
      }
    });

    return NextResponse.json({ campaigns: withMetrics });
  });
}
