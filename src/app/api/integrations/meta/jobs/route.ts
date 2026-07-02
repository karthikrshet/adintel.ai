import { NextResponse } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { MetaSyncService } from "@/services/meta-sync.service";

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "integration:manage", rateLimitKey: "integrations.meta.jobs" });
    const jobs = await MetaSyncService.getRecentJobs(session.user.organizationId);
    return NextResponse.json({ jobs });
  });
}
