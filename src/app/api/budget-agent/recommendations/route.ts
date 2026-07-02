import { NextResponse, type NextRequest } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { BudgetAgentService } from "@/services/budget-agent.service";
import { budgetRecommendationActionSchema } from "@/lib/validations";

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "campaign:read" });
    const { active, history } = await BudgetAgentService.getRecommendations(session.user.organizationId);
    return NextResponse.json({ active, history });
  });
}

// Recommendation-only system: this endpoint records the buyer's decision
// for audit purposes. It never calls out to Meta/Google to actually change
// a live budget — see README "Future Roadmap" for the autonomous agent.
export async function POST(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "budget:apply" });
    const body = await req.json();
    const { campaignId, campaignName, action } = budgetRecommendationActionSchema.parse(body);
    await BudgetAgentService.recordDecision(session.user.organizationId, session.user.id, campaignId, campaignName, action);
    return NextResponse.json({ ok: true });
  });
}
