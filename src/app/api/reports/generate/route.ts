import { NextResponse } from "next/server";
import { requireSession, withErrorHandling } from "@/lib/api-context";
import { ReportService } from "@/services/report.service";

export async function POST() {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "report:generate",
      rateLimitKey: "reports.generate",
      rateLimit: { limit: 10, windowMs: 60_000 },
    });
    const report = await ReportService.generateDailyBrief(session.user.organizationId, session.user.id);
    return NextResponse.json({ report });
  });
}

export async function GET() {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "report:export" });
    const reports = await ReportService.list(session.user.organizationId);
    return NextResponse.json({ reports });
  });
}
