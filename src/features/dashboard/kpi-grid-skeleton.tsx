import { Card } from "@/components/ui/primitives";
import { Skeleton } from "@/components/ui/primitives";

export function KpiGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <Card key={i} className="p-4">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="mt-2 h-6 w-20" />
        </Card>
      ))}
    </div>
  );
}
