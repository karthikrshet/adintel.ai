import { Card, Skeleton } from "@/components/ui/primitives";

export default function CreativeLabLoading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div>
        <Skeleton className="h-5 w-56" />
        <Skeleton className="mt-2 h-3 w-96" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="h-96 lg:col-span-1" />
        <div className="space-y-4 lg:col-span-2">
          <Card className="h-48" />
          <Card className="h-48" />
        </div>
      </div>
    </div>
  );
}
