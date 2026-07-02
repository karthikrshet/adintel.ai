import { Card, Skeleton } from "@/components/ui/primitives";

export default function CampaignDetailLoading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <Skeleton className="h-3 w-32" />
      <div className="flex items-center justify-between">
        <div>
          <Skeleton className="h-6 w-64" />
          <Skeleton className="mt-2 h-3 w-48" />
        </div>
        <Skeleton className="h-8 w-36" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} className="p-3.5">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="mt-2 h-5 w-16" />
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="h-64" />
        <Card className="h-64" />
      </div>
    </div>
  );
}
