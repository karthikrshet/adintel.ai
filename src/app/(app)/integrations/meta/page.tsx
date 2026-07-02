import { getServerSession } from "next-auth";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { MetaSyncService } from "@/services/meta-sync.service";
import { MetaIntegrationPanel } from "@/features/integrations/meta-integration-panel";

export const dynamic = "force-dynamic";

export default async function MetaIntegrationPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const resolvedSearchParams = await searchParams;
  const session = await getServerSession(authOptions);
  const organizationId = session!.user.organizationId;

  const [integration, jobs] = await Promise.all([
    MetaSyncService.getOrCreateIntegration(organizationId),
    MetaSyncService.getRecentJobs(organizationId),
  ]);

  return (
    <div className="mx-auto max-w-[900px] space-y-6 p-6">
      <Link href="/integrations" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> Back to integrations
      </Link>

      <div>
        <h1 className="text-lg font-semibold text-foreground">Meta Ads Integration</h1>
        <p className="text-sm text-muted-foreground">Connect an ad account and sync campaigns, ad sets, and ads directly from the Meta Marketing API.</p>
      </div>

      {resolvedSearchParams.connected === "1" && (
        <div className="rounded-md border border-success/30 bg-success/5 px-3 py-2 text-xs text-success">
          Meta account connected. Choose an ad account below to start syncing.
        </div>
      )}

      <MetaIntegrationPanel
        initialIntegration={{
          connected: integration.connected,
          accountId: integration.accountId,
          accountName: integration.accountName,
          status: integration.status,
          lastSyncedAt: integration.lastSyncedAt?.toISOString() ?? null,
          lastError: integration.lastError,
        }}
        initialJobs={jobs.map((j) => ({
          id: j.id,
          status: j.status,
          stage: j.stage,
          campaignsSynced: j.campaignsSynced,
          adSetsSynced: j.adSetsSynced,
          adsSynced: j.adsSynced,
          error: j.error,
          startedAt: j.startedAt.toISOString(),
          finishedAt: j.finishedAt?.toISOString() ?? null,
        }))}
        bannerError={resolvedSearchParams.error}
      />
    </div>
  );
}
