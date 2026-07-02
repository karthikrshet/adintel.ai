import { Card, Skeleton } from "@/components/ui/primitives";

export default function BudgetAgentLoading() {
  return (
    <div className="mx-auto max-w-[900px] space-y-6 p-6">
      <div>
        <Skeleton className="h-5 w-64" />
        <Skeleton className="mt-2 h-3 w-96" />
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="h-24" />
      ))}
    </div>
  );
}
