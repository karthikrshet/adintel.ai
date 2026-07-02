import { NextResponse } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { MetaSyncService } from "@/services/meta-sync.service";

export async function POST() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "integration:manage", rateLimitKey: "integrations.meta.disconnect" });
    const integration = await MetaSyncService.disconnect(session.user.organizationId, session.user.id);
    return NextResponse.json({ integration });
  });
}
