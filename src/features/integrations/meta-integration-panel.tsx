"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  Plug,
  RefreshCw,
  Unplug,
  XCircle,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import type { NormalizedAdAccount } from "@/services/integrations/meta-ads.client";

interface IntegrationState {
  connected: boolean;
  accountId: string | null;
  accountName: string | null;
  status: string;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface SyncJobState {
  id: string;
  status: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
  stage: "CONNECTING" | "CAMPAIGNS" | "AD_SETS" | "ADS" | "DONE";
  campaignsSynced: number;
  adSetsSynced: number;
  adsSynced: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

const STAGE_ORDER = ["CAMPAIGNS", "AD_SETS", "ADS", "DONE"] as const;
const STAGE_LABEL: Record<string, string> = {
  CAMPAIGNS: "Syncing campaigns",
  AD_SETS: "Syncing ad sets",
  ADS: "Syncing ads",
  DONE: "Done",
};

function StatusBadge({ status }: { status: string }) {
  if (status === "SUCCESS") return <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Synced</Badge>;
  if (status === "ERROR" || status === "FAILED") return <Badge variant="destructive" className="gap-1"><XCircle className="h-3 w-3" /> Failed</Badge>;
  if (status === "SYNCING" || status === "RUNNING") return <Badge variant="outline" className="gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Syncing</Badge>;
  return <Badge variant="secondary">Idle</Badge>;
}

export function MetaIntegrationPanel({
  initialIntegration,
  initialJobs,
  bannerError,
}: {
  initialIntegration: IntegrationState;
  initialJobs: SyncJobState[];
  bannerError?: string;
}) {
  const router = useRouter();
  const [integration, setIntegration] = useState(initialIntegration);
  const [jobs, setJobs] = useState(initialJobs);
  const [accounts, setAccounts] = useState<NormalizedAdAccount[] | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [activeStage, setActiveStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(bannerError ?? null);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  useEffect(() => {
    if (integration.connected && !integration.accountId && accounts === null) {
      setLoadingAccounts(true);
      fetch("/api/integrations/meta/accounts")
        .then((res) => res.json())
        .then((data) => setAccounts(data.accounts ?? []))
        .catch(() => setError("Couldn't load ad accounts."))
        .finally(() => setLoadingAccounts(false));
    }
  }, [integration.connected, integration.accountId, accounts]);

  async function selectAccount(account: NormalizedAdAccount) {
    setSelectedAccount(account.id);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/select-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: account.id, accountName: account.name }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Failed to select account");
      const data = await res.json();
      setIntegration((prev) => ({ ...prev, accountId: data.integration.accountId, accountName: data.integration.accountName }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSelectedAccount(null);
    }
  }

  async function runSync() {
    setSyncing(true);
    setError(null);
    setActiveStage("CAMPAIGNS");

    const stageTimer = setInterval(() => {
      setActiveStage((prev) => {
        const idx = STAGE_ORDER.indexOf((prev as any) ?? "CAMPAIGNS");
        return STAGE_ORDER[Math.min(idx + 1, STAGE_ORDER.length - 2)]!;
      });
    }, 900);

    try {
      const res = await fetch("/api/integrations/meta/sync", { method: "POST" });
      clearInterval(stageTimer);

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Sync failed");
      }
      const data = await res.json();
      setActiveStage("DONE");
      setIntegration((prev) => ({ ...prev, status: "SUCCESS", lastSyncedAt: data.job.finishedAt, lastError: null }));
      setJobs((prev) => [data.job, ...prev].slice(0, 10));
      router.refresh();
    } catch (err) {
      clearInterval(stageTimer);
      const message = err instanceof Error ? err.message : "Sync failed";
      setError(message);
      setIntegration((prev) => ({ ...prev, status: "ERROR", lastError: message }));
      fetch("/api/integrations/meta/jobs")
        .then((r) => r.json())
        .then((d) => setJobs(d.jobs ?? []))
        .catch(() => {});
    } finally {
      setTimeout(() => {
        setSyncing(false);
        setActiveStage(null);
      }, 500);
    }
  }

  async function disconnect() {
    try {
      await fetch("/api/integrations/meta/disconnect", { method: "POST" });
      setIntegration({ connected: false, accountId: null, accountName: null, status: "IDLE", lastSyncedAt: null, lastError: null });
      setAccounts(null);
      setConfirmingDisconnect(false);
      router.refresh();
    } catch {
      setError("Failed to disconnect.");
    }
  }

  if (!integration.connected) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Plug className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">Connect your Meta Ads account</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Grant read access to your ad accounts. AdIntel AI pulls campaigns, ad sets, and ads — it never
              modifies anything on Meta.
            </p>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <Button onClick={() => (window.location.href = "/api/integrations/meta/oauth/start")}>
            <Plug className="h-3.5 w-3.5" /> Connect Meta Account
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!integration.accountId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Select an ad account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 pt-0">
          {error && <p className="text-xs text-destructive">{error}</p>}
          {loadingAccounts || accounts === null ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading ad accounts…
            </div>
          ) : accounts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No ad accounts found on this Meta login.</p>
          ) : (
            accounts.map((account) => (
              <button
                key={account.id}
                disabled={account.status === "DISABLED" || selectedAccount !== null}
                onClick={() => selectAccount(account)}
                className="flex w-full items-center justify-between rounded-md border border-border p-3 text-left transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{account.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground font-tabular">act_{account.id} · {account.currency}</p>
                </div>
                <div className="flex items-center gap-2">
                  {account.status === "DISABLED" && <Badge variant="secondary">Disabled</Badge>}
                  {selectedAccount === account.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : (
                    <span className="text-xs font-medium text-primary">Use this account</span>
                  )}
                </div>
              </button>
            ))
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>{integration.accountName}</CardTitle>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground font-tabular">act_{integration.accountId}</p>
          </div>
          <StatusBadge status={syncing ? "SYNCING" : integration.status} />
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /> Last synced
            </span>
            <span className="font-mono text-xs text-foreground font-tabular">
              {integration.lastSyncedAt ? formatDate(integration.lastSyncedAt, "long") : "Never"}
            </span>
          </div>

          {syncing && (
            <div className="space-y-2 rounded-md border border-primary/20 bg-primary/5 p-3">
              {STAGE_ORDER.map((stage) => {
                const stageIdx = STAGE_ORDER.indexOf(stage);
                const activeIdx = STAGE_ORDER.indexOf((activeStage as any) ?? "CAMPAIGNS");
                const done = stageIdx < activeIdx || activeStage === "DONE";
                const active = stage === activeStage && activeStage !== "DONE";
                return (
                  <div key={stage} className="flex items-center gap-2.5 text-sm">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-success" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      <div className="h-4 w-4 rounded-full border border-border" />
                    )}
                    <span className={done || active ? "text-foreground" : "text-muted-foreground"}>{STAGE_LABEL[stage]}</span>
                  </div>
                );
              })}
            </div>
          )}

          {!syncing && integration.status === "ERROR" && integration.lastError && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{integration.lastError}</span>
            </div>
          )}
          {error && !syncing && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={runSync} disabled={syncing}>
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {syncing ? "Syncing…" : integration.status === "ERROR" ? "Retry sync" : "Sync now"}
            </Button>
            {!confirmingDisconnect ? (
              <Button variant="outline" onClick={() => setConfirmingDisconnect(true)}>
                <Unplug className="h-3.5 w-3.5" /> Disconnect
              </Button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Disconnect this account?</span>
                <Button variant="destructive" size="sm" onClick={disconnect}>Yes, disconnect</Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmingDisconnect(false)}>Cancel</Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sync history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 pt-0">
          {jobs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No syncs yet. Run your first sync above.</p>
          ) : (
            jobs.map((job) => (
              <div key={job.id} className="flex items-center justify-between rounded-md border border-border p-3 text-sm">
                <div className="flex items-center gap-3">
                  <StatusBadge status={job.status} />
                  <div>
                    <p className="text-foreground">{formatDate(job.startedAt, "long")}</p>
                    {job.status === "FAILED" && job.error ? (
                      <p className="mt-0.5 max-w-md truncate text-xs text-destructive">{job.error}</p>
                    ) : (
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground font-tabular">
                        {job.campaignsSynced} campaigns · {job.adSetsSynced} ad sets · {job.adsSynced} ads
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
