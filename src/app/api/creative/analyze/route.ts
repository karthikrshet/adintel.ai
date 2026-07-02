import { NextResponse, type NextRequest } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { creativeAnalyzeSchema } from "@/lib/validations";
import { CreativeIntelligenceService } from "@/services/creative-intelligence.service";

export async function POST(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "creative:analyze",
      rateLimitKey: "creative.analyze",
      rateLimit: { limit: 15, windowMs: 60_000 },
    });

    const body = await req.json();
    const input = creativeAnalyzeSchema.parse(body);

    const creative = await CreativeIntelligenceService.analyze({
      organizationId: session.user.organizationId,
      ...input,
    });

    return NextResponse.json({ creative });
  });
}

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "creative:analyze" });
    const creatives = await CreativeIntelligenceService.list(session.user.organizationId);
    return NextResponse.json({ creatives });
  });
}
