import { getServerSession } from "next-auth";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { SyncButton } from "@/features/integrations/sync-button";
import { withComputedMetrics } from "@/types";
import { formatCurrency, formatDate, formatRoas } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function GoogleIntegrationPage() {
  const session = await getServerSession(authOptions);
  const organizationId = session!.user.organizationId;

  const [integration, campaigns] = await Promise.all([
    db.integration.findUnique({ where: { organizationId_platform: { organizationId, platform: "GOOGLE" } } }),
    db.campaign.findMany({ where: { organizationId, platform: "GOOGLE" }, take: 10, orderBy: { spend: "desc" } }),
  ]);

  const connected = integration?.connected ?? false;

  return (
    <div className="mx-auto max-w-[900px] space-y-6 p-6">
      <Link href="/integrations" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> Back to integrations
      </Link>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Google Ads Integration</h1>
          <p className="text-sm text-muted-foreground">Pull campaigns, keywords, and search terms directly from the Google Ads API.</p>
        </div>
        {connected ? (
          <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Connected</Badge>
        ) : (
          <Badge variant="secondary" className="gap-1"><XCircle className="h-3 w-3" /> Not connected</Badge>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sync status</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-0">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Account</span>
            <span className="font-mono text-xs font-tabular text-foreground">{integration?.accountName ?? "Not connected"}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Last synced</span>
            <span className="font-mono text-xs font-tabular text-foreground">{integration?.lastSyncedAt ? formatDate(integration.lastSyncedAt, "long") : "Never"}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Status</span>
            <Badge variant={integration?.status === "ERROR" ? "destructive" : "secondary"}>{integration?.status ?? "IDLE"}</Badge>
          </div>
          {integration?.lastError && <p className="text-xs text-destructive">{integration.lastError}</p>}
          <SyncButton platform="GOOGLE" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Synced campaigns</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 pt-0">
          {campaigns.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No campaigns synced yet. Click "Sync now" above.</p>
          ) : (
            campaigns.map((c) => {
              const computed = withComputedMetrics(c);
              return (
                <div key={c.id} className="flex items-center justify-between rounded-md border border-border p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">{c.name}</p>
                    <p className="text-xs text-muted-foreground">{c.status}</p>
                  </div>
                  <div className="flex items-center gap-4 font-mono text-xs font-tabular">
                    <span className="text-muted-foreground">{formatCurrency(c.spend, { compact: true })}</span>
                    <span className={computed.roas >= 3 ? "text-success font-medium" : "text-foreground"}>{formatRoas(computed.roas)}</span>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
