import { NextResponse, type NextRequest } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { db } from "@/lib/db";

/**
 * Returns the message history for a chat session.
 * Used by the copilot UI to restore conversation on page load
 * so history persists across navigations.
 */
export async function GET(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "copilot:use" });
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId");

    if (!sessionId) {
      return NextResponse.json({ messages: [] });
    }

    // Verify this session belongs to the caller's org before returning messages.
    const chatSession = await db.chatSession.findFirst({
      where: { id: sessionId, organizationId: session.user.organizationId },
    });

    if (!chatSession) {
      return NextResponse.json({ messages: [] });
    }

    const messages = await db.chatMessage.findMany({
      where: { chatSessionId: sessionId },
      orderBy: { createdAt: "asc" },
      select: { id: true, role: true, content: true, citations: true },
    });

    return NextResponse.json({ messages });
  });
}
