import { NextResponse } from "next/server";
import { requireSession, withErrorHandling, ApiError } from "@/lib/api-context";
import { MetaSyncService } from "@/services/meta-sync.service";
import { db } from "@/lib/db";

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "integration:manage", rateLimitKey: "integrations.meta.accounts" });

    const integration = await db.integration.findUnique({
      where: { organizationId_platform: { organizationId: session.user.organizationId, platform: "META" } },
    });
    if (!integration?.connected) {
      throw new ApiError(400, "Connect a Meta account first.");
    }

    const accounts = await MetaSyncService.listAdAccounts(session.user.organizationId);
    return NextResponse.json({ accounts });
  });
}
