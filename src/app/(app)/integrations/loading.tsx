import { Card, Skeleton } from "@/components/ui/primitives";

export default function IntegrationsLoading() {
  return (
    <div className="mx-auto max-w-[1000px] space-y-6 p-6">
      <div>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-2 h-3 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="h-40" />
        ))}
      </div>
    </div>
  );
}
