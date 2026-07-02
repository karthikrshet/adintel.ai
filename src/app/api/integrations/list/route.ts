import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling } from "@/lib/api-context";

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "campaign:read" });
    const integrations = await db.integration.findMany({
      where: { organizationId: session.user.organizationId },
    });
    return NextResponse.json({ integrations });
  });
}
