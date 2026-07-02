import { NextResponse } from "next/server";
import { requireSession, withErrorHandling, ApiError } from "@/lib/api-context";
import { MetaSyncService } from "@/services/meta-sync.service";

export async function POST() {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "integration:manage",
      rateLimitKey: "integrations.meta.sync",
      rateLimit: { limit: 6, windowMs: 60_000 },
    });

    try {
      const job = await MetaSyncService.runFullSync(session.user.organizationId, session.user.id);
      return NextResponse.json({ job });
    } catch (err) {
      // Surface the sync failure as a 502 (upstream/dependency failure)
      // rather than a generic 500 — the UI uses this to show a "Retry
      // sync" action instead of a dead-end error state.
      throw new ApiError(502, err instanceof Error ? err.message : "Meta sync failed");
    }
  });
}
