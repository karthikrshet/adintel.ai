"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { jsPDF } from "jspdf";
import { Check, Copy, Download, FileText, Loader2, Mail, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import type { Report } from "@prisma/client";
import type { ReportContent } from "@/types";
import { severityColor } from "@/lib/utils";

function toPlainText(report: Report, content: ReportContent): string {
  const lines = [
    report.title,
    "",
    content.greeting,
    "",
    `Spend: $${content.totals.spend.toFixed(0)} | Revenue: $${content.totals.revenue.toFixed(0)} | Profit: $${content.totals.profit.toFixed(0)} | ROAS: ${content.totals.roas.toFixed(2)}x`,
    "",
  ];
  if (content.bestCampaign) lines.push(`Best Campaign: ${content.bestCampaign.name} (${content.bestCampaign.roas.toFixed(2)}x ROAS) — ${content.bestCampaign.note}`, "");
  if (content.worstCampaign) lines.push(`Worst Campaign: ${content.worstCampaign.name} — ${content.worstCampaign.issue} Action: ${content.worstCampaign.recommendedAction}`, "");
  if (content.scalingOpportunities.length) {
    lines.push("Scaling Opportunities:");
    content.scalingOpportunities.forEach((o) => lines.push(`- ${o.campaignName} (${o.roas.toFixed(2)}x ROAS): ${o.recommendation}`));
    lines.push("");
  }
  if (content.budgetRisks.length) {
    lines.push("Budget Risks:");
    content.budgetRisks.forEach((r) => lines.push(`- ${r.campaignName}: ${r.issue}. Likely cause: ${r.likelyCause}`));
    lines.push("");
  }
  if (content.highlights.length) {
    lines.push("Recommended Actions:");
    content.highlights.forEach((h) => lines.push(`- ${h.title}: ${h.body}`));
  }
  return lines.join("\n");
}

function CopyButton({ report, content }: { report: Report; content: ReportContent }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(toPlainText(report, content));
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function ReportBody({ content }: { content: ReportContent }) {
  if (content.briefDetails) {
    const d = content.briefDetails;
    const formatBriefValue = (val: number): string => {
      if (val >= 1000) {
        const k = val / 1000;
        return k % 1 === 0 ? `$${k.toFixed(0)}K` : `$${k.toFixed(1)}K`;
      }
      return `$${val.toFixed(0)}`;
    };
    const formatUpside = (val: number): string => {
      return `+$${val.toLocaleString()}`;
    };

    return (
      <div className="space-y-6">
        <div className="border-b border-border pb-4">
          <h3 className="text-lg font-semibold tracking-tight text-foreground">EXECUTIVE BRIEF</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Campaigns Analyzed: <span className="font-mono font-medium text-foreground">{d.campaignsAnalyzed}</span></p>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: "Total Spend", value: formatBriefValue(content.totals.spend), highlight: false },
            { label: "Revenue", value: formatBriefValue(content.totals.revenue), highlight: false },
            { label: "Profit", value: formatBriefValue(content.totals.profit), highlight: true },
            { label: "Blended ROAS", value: `${content.totals.roas.toFixed(2)}x`, highlight: true },
          ].map((k) => (
            <div key={k.label} className={`rounded-xl border p-4 bg-surface-raised transition-all hover:shadow-md ${k.highlight ? "border-primary/30 ring-1 ring-primary/10" : "border-border/50"}`}>
              <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
              <p className="mt-1 font-mono text-xl font-bold text-foreground font-tabular tracking-tight">{k.value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="border-border/40 bg-surface-raised">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Top Performer</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="text-sm font-semibold text-foreground">{d.topPerformerName}</p>
              <p className="mt-1 font-mono text-base font-bold text-success font-tabular">ROAS {d.topPerformerRoas.toFixed(2)}x</p>
            </CardContent>
          </Card>

          <Card className="border-border/40 bg-surface-raised">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Largest Scaling Opportunity</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="text-sm font-semibold text-foreground">{d.scalingOpportunityName}</p>
              <p className="mt-1 font-mono text-base font-bold text-primary font-tabular">Upside: {formatUpside(d.scalingOpportunityUpside)}/mo</p>
            </CardContent>
          </Card>

          <Card className="border-border/40 bg-surface-raised">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Highest Risk</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              <p className="text-sm font-semibold text-foreground">{d.highestRiskName}</p>
              <p className="mt-1 font-mono text-base font-bold text-destructive font-tabular">CPA: ${d.highestRiskCpa.toFixed(0)}</p>
            </CardContent>
          </Card>
        </div>

        <div className="rounded-xl border border-primary/20 bg-primary/5 p-5 space-y-3">
          <div>
            <h4 className="text-xs font-bold text-primary uppercase tracking-wider">Budget Recommendation</h4>
            <p className="mt-1 text-sm text-foreground font-medium leading-relaxed">{d.budgetRecommendation}</p>
          </div>
          <div className="pt-2 border-t border-primary/10">
            <h4 className="text-xs font-bold text-success uppercase tracking-wider">Projected Financial Impact</h4>
            <p className="mt-1 text-base font-bold text-success font-tabular">{formatUpside(d.projectedImpact)} revenue/month</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-foreground">{content.greeting}</p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Spend", value: `$${content.totals.spend.toFixed(0)}` },
          { label: "Revenue", value: `$${content.totals.revenue.toFixed(0)}` },
          { label: "Profit", value: `$${content.totals.profit.toFixed(0)}` },
          { label: "ROAS", value: `${content.totals.roas.toFixed(2)}x` },
        ].map((k) => (
          <div key={k.label} className="rounded-md bg-surface-raised p-3">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 font-mono text-base font-semibold text-foreground font-tabular">{k.value}</p>
          </div>
        ))}
      </div>

      {content.bestCampaign && (
        <div className="rounded-md border border-success/30 bg-success/5 p-3">
          <p className="text-xs font-medium text-success">Best Campaign — {content.bestCampaign.name}</p>
          <p className="mt-1 text-xs text-foreground">{content.bestCampaign.note}</p>
        </div>
      )}
      {content.worstCampaign && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <p className="text-xs font-medium text-destructive">Worst Campaign — {content.worstCampaign.name}</p>
          <p className="mt-1 text-xs text-foreground">{content.worstCampaign.issue}</p>
          <p className="mt-1 text-xs font-medium text-primary">→ {content.worstCampaign.recommendedAction}</p>
        </div>
      )}

      {content.scalingOpportunities.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground">Scaling Opportunities</p>
          {content.scalingOpportunities.map((o, i) => (
            <div key={i} className="rounded-md border border-success/20 bg-success/5 p-2.5 text-xs">
              <span className="font-medium text-foreground">{o.campaignName}</span>
              <span className="ml-2 font-mono text-success font-tabular">{o.roas.toFixed(2)}x ROAS</span>
              <p className="mt-0.5 text-success">{o.recommendation}</p>
            </div>
          ))}
        </div>
      )}

      {content.budgetRisks.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground">Budget Risks</p>
          {content.budgetRisks.map((r, i) => (
            <div key={i} className="rounded-md border border-destructive/20 bg-destructive/5 p-2.5 text-xs">
              <span className="font-medium text-foreground">{r.campaignName}</span>
              <p className="mt-0.5 text-foreground">{r.issue}</p>
              <p className="mt-0.5 text-destructive">Likely cause: {r.likelyCause}</p>
            </div>
          ))}
        </div>
      )}

      {content.highlights.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground">Recommended Actions</p>
          {content.highlights.map((h, i) => (
            <div key={i} className="flex items-start gap-2 text-xs">
              <Badge variant="outline" className={severityColor(h.severity)}>{h.severity}</Badge>
              <span className="text-foreground">
                <span className="font-medium">{h.title}:</span> {h.body}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function exportPdf(report: Report, content: ReportContent) {
  const doc = new jsPDF();
  let y = 18;
  doc.setFontSize(16);
  doc.text(report.title, 14, y);
  y += 8;
  doc.setFontSize(10);
  doc.text(content.greeting, 14, y);
  y += 10;

  doc.setFontSize(12);
  doc.text("Yesterday's Numbers", 14, y);
  y += 6;
  doc.setFontSize(10);
  [
    `Spend: $${content.totals.spend.toFixed(0)}`,
    `Revenue: $${content.totals.revenue.toFixed(0)}`,
    `ROAS: ${content.totals.roas.toFixed(2)}x`,
    `CPA: $${content.totals.cpa.toFixed(2)}`,
  ].forEach((line) => {
    doc.text(line, 14, y);
    y += 6;
  });
  y += 4;

  if (content.bestCampaign) {
    doc.setFontSize(12);
    doc.text("Best Campaign", 14, y);
    y += 6;
    doc.setFontSize(10);
    doc.text(`${content.bestCampaign.name} — ${content.bestCampaign.roas.toFixed(2)}x ROAS`, 14, y);
    y += 6;
    const noteLines = doc.splitTextToSize(content.bestCampaign.note, 180);
    doc.text(noteLines, 14, y);
    y += noteLines.length * 6 + 4;
  }

  if (content.worstCampaign) {
    doc.setFontSize(12);
    doc.text("Needs Attention", 14, y);
    y += 6;
    doc.setFontSize(10);
    doc.text(`${content.worstCampaign.name}: ${content.worstCampaign.issue}`, 14, y);
    y += 6;
    doc.text(`Action: ${content.worstCampaign.recommendedAction}`, 14, y);
    y += 8;
  }

  doc.save(`${report.title.replace(/\s+/g, "-")}.pdf`);
}

export function ReportGenerator({ initialReports }: { initialReports: (Report & { content: unknown })[] }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [reports, setReports] = useState(initialReports);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reports/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientDate: new Date().toISOString(),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to generate report");
      }
      const data = await res.json();
      setReports((prev) => [data.report, ...prev]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Daily Executive Brief</h1>
          <p className="text-sm text-muted-foreground">What happened, why it happened, what to do — in under 30 seconds.</p>
        </div>
        <Button onClick={generate} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {loading ? "Generating…" : "Generate Today's Brief"}
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}

      {reports.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <FileText className="h-8 w-8 text-muted-foreground" strokeWidth={1.5} />
            <p className="text-sm font-medium text-foreground">No reports yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">Generate your first daily brief to see a full executive summary of account performance.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => {
            const content = report.content as unknown as ReportContent;
            return (
              <Card key={report.id}>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <CardTitle>{report.title}</CardTitle>
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.open(`/api/reports/${report.id}/export?format=markdown`, "_blank")}
                    >
                      <Download className="h-3.5 w-3.5" /> Markdown
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => exportPdf(report, content)}>
                      <Download className="h-3.5 w-3.5" /> PDF
                    </Button>
                    <CopyButton report={report} content={content} />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        window.open(
                          `mailto:?subject=${encodeURIComponent(report.title)}&body=${encodeURIComponent(content.greeting)}`
                        )
                      }
                    >
                      <Mail className="h-3.5 w-3.5" /> Email
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <ReportBody content={content} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
