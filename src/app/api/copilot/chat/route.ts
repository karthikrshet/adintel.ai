import { NextResponse, type NextRequest } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { copilotChatSchema } from "@/lib/validations";
import { CopilotService } from "@/services/copilot.service";

export async function POST(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "copilot:use",
      rateLimitKey: "copilot.chat",
      rateLimit: { limit: 20, windowMs: 60_000 },
    });

    const body = await req.json();
    const { sessionId, message } = copilotChatSchema.parse(body);

    const chatSession = await CopilotService.getOrCreateSession(
      session.user.organizationId,
      session.user.id,
      sessionId
    );

    await CopilotService.appendMessage(chatSession.id, "USER", message);

    const response = await CopilotService.ask(session.user.organizationId, message);

    await CopilotService.appendMessage(chatSession.id, "ASSISTANT", response.answer, response.citations);

    return NextResponse.json({ sessionId: chatSession.id, ...response });
  });
}
