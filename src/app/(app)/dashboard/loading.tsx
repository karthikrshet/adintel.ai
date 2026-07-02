import { KpiGridSkeleton } from "@/features/dashboard/kpi-grid-skeleton";
import { Card, Skeleton } from "@/components/ui/primitives";

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div>
        <Skeleton className="h-5 w-48" />
        <Skeleton className="mt-2 h-3 w-64" />
      </div>
      <KpiGridSkeleton />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="h-72 lg:col-span-2" />
        <Card className="h-72" />
      </div>
    </div>
  );
}
