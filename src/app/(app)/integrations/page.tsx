import Link from "next/link";
import { getServerSession } from "next-auth";
import { CheckCircle2, XCircle } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { SyncButton } from "@/features/integrations/sync-button";
import { formatDate, platformLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PLATFORM_INFO: Record<string, { description: string; href?: string }> = {
  META: { description: "Campaigns, ad sets, ads, and daily insights from the Meta Marketing API.", href: "/integrations/meta" },
  GOOGLE: { description: "Search campaigns, keywords, and conversion data from the Google Ads API.", href: "/integrations/google" },
  TIKTOK: { description: "Spark Ads and campaign performance. Coming soon — see roadmap." },
  TABOOLA: { description: "Native ad campaign performance. Coming soon — see roadmap." },
};

export default async function IntegrationsPage() {
  const session = await getServerSession(authOptions);
  const integrations = await db.integration.findMany({ where: { organizationId: session!.user.organizationId } });

  const platforms = ["META", "GOOGLE", "TIKTOK", "TABOOLA"];

  return (
    <div className="mx-auto max-w-[1000px] space-y-6 p-6">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Integrations</h1>
        <p className="text-sm text-muted-foreground">Connect your ad platforms to pull campaign data automatically.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {platforms.map((platform) => {
          const integration = integrations.find((i) => i.platform === platform);
          const info = PLATFORM_INFO[platform]!;
          const connected = integration?.connected ?? false;

          return (
            <Card key={platform}>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle>{platformLabel(platform)}</CardTitle>
                {connected ? (
                  <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Connected</Badge>
                ) : (
                  <Badge variant="secondary" className="gap-1"><XCircle className="h-3 w-3" /> Not connected</Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <p className="text-xs text-muted-foreground">{info.description}</p>
                {integration?.lastSyncedAt && (
                  <p className="font-mono text-[11px] text-muted-foreground font-tabular">
                    Last synced {formatDate(integration.lastSyncedAt, "long")}
                  </p>
                )}
                {integration?.lastError && <p className="text-xs text-destructive">{integration.lastError}</p>}
                <div className="flex items-center gap-2">
                  {connected && platform !== "META" && <SyncButton platform={platform} />}
                  {info.href && (
                    <Link href={info.href} className="text-xs font-medium text-primary hover:underline">
                      {platform === "META" ? (connected ? "Manage connection" : "Connect") : "View details"}
                    </Link>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
