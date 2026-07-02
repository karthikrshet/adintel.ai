import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { CopilotService } from "@/services/copilot.service";
import { getOrCreateDemoOrganization } from "@/lib/dashboard-data";

const schema = z.object({ message: z.string().min(1).max(1000) });

// No auth required — this powers the public /demo page so a judge can ask
// the copilot a question without connecting an account. Scoped permanently
// to the read-only seeded demo organization and rate-limited by IP instead
// of by user, since there is no session to key off of.
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? "anonymous";
  const rl = checkRateLimit(`demo-copilot:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const { message } = schema.parse(body);

    const org = await getOrCreateDemoOrganization();
    const response = await CopilotService.ask(org.id, message);

    return NextResponse.json(response);
  } catch (err) {
    console.error("[demo-copilot] error:", err);
    return NextResponse.json({ error: "The demo copilot couldn't respond right now." }, { status: 500 });
  }
}
