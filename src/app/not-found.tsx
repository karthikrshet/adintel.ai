import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-raised">
          <Compass className="h-5 w-5 text-muted-foreground" />
        </div>
        <p className="text-sm font-medium">Page not found</p>
        <p className="max-w-sm text-sm text-muted-foreground">The page you're looking for doesn't exist or was moved.</p>
        <Link href="/dashboard">
          <Button size="sm">Back to dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
