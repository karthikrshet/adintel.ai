import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { MetaSyncService } from "@/services/meta-sync.service";

const schema = z.object({
  accountId: z.string().min(1),
  accountName: z.string().min(1),
});

export async function POST(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "integration:manage", rateLimitKey: "integrations.meta.select-account" });
    const { accountId, accountName } = schema.parse(await req.json());

    const integration = await MetaSyncService.selectAccount(
      session.user.organizationId,
      session.user.id,
      accountId,
      accountName
    );

    return NextResponse.json({ integration });
  });
}
