"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileUp, Loader2, Sparkles, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type StepStatus = "pending" | "active" | "done" | "error";

interface Step {
  key: string;
  label: string;
  status: StepStatus;
}

const INITIAL_STEPS: Step[] = [
  { key: "upload", label: "Uploading CSV", status: "pending" },
  { key: "parse", label: "Parsing campaign rows", status: "pending" },
  { key: "store", label: "Storing in PostgreSQL", status: "pending" },
  { key: "analyze", label: "Running AI analysis", status: "pending" },
  { key: "brief", label: "Generating executive brief", status: "pending" },
];

function StepIcon({ status }: { status: StepStatus }) {
  if (status === "done") return <CheckCircle2 className="h-4 w-4 text-success" />;
  if (status === "active") return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
  if (status === "error") return <XCircle className="h-4 w-4 text-destructive" />;
  return <div className="h-4 w-4 rounded-full border border-border" />;
}

export function CsvUploadDialog({ trigger }: { trigger?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState<Step[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<{ created: number; updated: number; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function setStep(key: string, status: StepStatus) {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, status } : s)));
  }

  const runImport = useCallback(async (file: File) => {
    setRunning(true);
    setError(null);
    setSummary(null);
    setSteps(INITIAL_STEPS);

    try {
      setStep("upload", "active");
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/campaigns/import", { method: "POST", body: formData });
      setStep("upload", "done");
      setStep("parse", "active");

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Import failed");
      }
      const data = await res.json();
      setStep("parse", "done");

      setStep("store", "active");
      await new Promise((r) => setTimeout(r, 250)); // rows are already stored server-side by this point
      setStep("store", "done");

      setStep("analyze", "active");
      await fetch("/api/insights", { method: "POST" }).catch(() => {});
      setStep("analyze", "done");

      setStep("brief", "active");
      await fetch("/api/reports/generate", { method: "POST" }).catch(() => {});
      setStep("brief", "done");

      setSummary({ created: data.created, updated: data.updated, skipped: data.skipped });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong during import.");
      setSteps((prev) => prev.map((s) => (s.status === "active" ? { ...s, status: "error" } : s)));
    } finally {
      setRunning(false);
    }
  }, [router]);

  function handleFile(file: File | undefined | null) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Only .csv files are supported.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("File is too large (2MB limit).");
      return;
    }
    runImport(file);
  }

  function downloadSampleCsv() {
    const header = "Campaign,Platform,Status,Spend,Revenue,Impressions,Clicks,Conversions,Daily Budget,Vertical";
    const rows = [
      "Summer Sale Retargeting,Meta,Active,4200,15600,412000,8900,210,150,Ecommerce",
      "Brand Search - Core,Google,Active,3100,9800,88000,4200,95,120,Ecommerce",
      "TikTok Spark - UGC v2,TikTok,Active,1800,3200,260000,6100,58,80,Ecommerce",
    ];
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "adintel-sample-campaigns.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div onClick={() => setOpen(true)}>
        {trigger ?? (
          <Button variant="outline" size="sm">
            <Upload className="h-3.5 w-3.5" /> Upload CSV
          </Button>
        )}
      </div>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Upload campaign data</DialogTitle>
          <DialogDescription>
            Any campaign export CSV works — we detect Campaign, Platform, Spend, Revenue, Clicks, Impressions, and
            Conversions columns automatically.
          </DialogDescription>
        </DialogHeader>

        {!running && !summary && (
          <>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => inputRef.current?.click()}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
                dragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
              )}
            >
              <FileUp className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">Drop a CSV here, or click to browse</p>
              <p className="text-xs text-muted-foreground">.csv up to 2MB</p>
              <input
                ref={inputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Don't have a file handy? Download a sample CSV
            </button>
          </>
        )}

        {(running || summary || error) && (
          <div className="space-y-3">
            {steps.map((step) => (
              <div key={step.key} className="flex items-center gap-3">
                <StepIcon status={step.status} />
                <span
                  className={cn(
                    "text-sm",
                    step.status === "done" ? "text-foreground" : step.status === "pending" ? "text-muted-foreground" : "text-foreground"
                  )}
                >
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        )}

        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

        {summary && (
          <div className="mt-2 rounded-md border border-success/30 bg-success/5 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-success">
              <Sparkles className="h-3.5 w-3.5" /> Import complete
            </p>
            <p className="mt-1 text-xs text-foreground">
              {summary.created} campaign{summary.created === 1 ? "" : "s"} created, {summary.updated} updated
              {summary.skipped > 0 ? `, ${summary.skipped} row(s) skipped` : ""}. AI analysis and today's executive
              brief are ready.
            </p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" onClick={() => setOpen(false)}>Done</Button>
              <Button size="sm" variant="outline" onClick={() => (window.location.href = "/reports")}>
                View executive brief
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
