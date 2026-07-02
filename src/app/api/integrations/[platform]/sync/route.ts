import { NextResponse } from "next/server";
import { requireSession, withErrorHandling, ApiError } from "@/lib/api-context";
import { IntegrationSyncService } from "@/services/integration-sync.service";
import type { Platform } from "@prisma/client";

const VALID_PLATFORMS = ["META", "GOOGLE", "TIKTOK", "TABOOLA"];

export async function POST(_req: Request, { params }: { params: Promise<{ platform: string }> }) {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "integration:manage",
      rateLimitKey: "integrations.sync",
      rateLimit: { limit: 10, windowMs: 60_000 },
    });

    const { platform: rawPlatform } = await params;
    const platform = rawPlatform.toUpperCase();
    if (!VALID_PLATFORMS.includes(platform)) {
      throw new ApiError(400, `Unsupported platform: ${rawPlatform}`);
    }

    const result = await IntegrationSyncService.sync(session.user.organizationId, platform as Platform);
    return NextResponse.json(result);
  });
}
