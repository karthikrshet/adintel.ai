import { Card, Skeleton } from "@/components/ui/primitives";

export default function ReportsLoading() {
  return (
    <div className="mx-auto max-w-[1000px] space-y-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <Skeleton className="h-5 w-56" />
          <Skeleton className="mt-2 h-3 w-72" />
        </div>
        <Skeleton className="h-9 w-44" />
      </div>
      <Card className="h-80" />
    </div>
  );
}
