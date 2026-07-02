import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ReportService } from "@/services/report.service";
import { ReportGenerator } from "@/features/reports/report-generator";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getServerSession(authOptions);
  const reports = await ReportService.list(session!.user.organizationId);

  return (
    <div className="mx-auto max-w-[1000px] p-6">
      <ReportGenerator initialReports={reports} />
    </div>
  );
}
