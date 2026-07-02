import { Skeleton } from "@/components/ui/primitives";

export default function CopilotLoading() {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-6 py-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="mt-2 h-3 w-72" />
      </div>
      <div className="flex-1 p-6">
        <Skeleton className="mx-auto h-11 w-11 rounded-full" />
      </div>
    </div>
  );
}
