import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling, ApiError } from "@/lib/api-context";
import { ReportService } from "@/services/report.service";
import type { ReportContent } from "@/types";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withErrorHandling(async () => {
    const session = await requireSession({ permission: "report:export" });
    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") ?? "markdown";
    const { id } = await params;

    const report = await db.report.findFirst({
      where: { id, organizationId: session.user.organizationId },
    });
    if (!report) throw new ApiError(404, "Report not found");

    const content = report.content as unknown as ReportContent;
    const markdown = ReportService.toMarkdown(content, report.title);

    if (format === "markdown") {
      return new NextResponse(markdown, {
        headers: {
          "Content-Type": "text/markdown",
          "Content-Disposition": `attachment; filename="${report.title.replace(/\s+/g, "-")}.md"`,
        },
      });
    }

    if (format === "json") {
      return NextResponse.json({ report });
    }

    // PDF generation happens client-side via jsPDF (see ReportExportMenu) to
    // avoid bundling a headless-Chrome PDF renderer into the API route.
    // This endpoint still exposes the markdown payload PDF export consumes.
    return new NextResponse(markdown, { headers: { "Content-Type": "text/markdown" } });
  });
}
