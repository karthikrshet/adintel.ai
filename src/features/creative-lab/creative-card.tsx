"use client";

import { useState } from "react";
import { ChevronDown, Flame, Video, Image as ImageIcon, FileText } from "lucide-react";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { Creative } from "@prisma/client";

const TYPE_ICON = { IMAGE: ImageIcon, VIDEO: Video, COPY: FileText } as const;

function FatigueBar({ score }: { score: number | null }) {
  const value = score ?? 0;
  const color = value >= 65 ? "bg-destructive" : value >= 35 ? "bg-warning" : "bg-success";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-raised">
        <div className={cn("h-full rounded-full", color)} style={{ width: `${value}%` }} />
      </div>
      <span className="font-mono text-[11px] text-muted-foreground font-tabular">{value}/100</span>
    </div>
  );
}

function AttributeRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex gap-2 text-xs">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}

function GeneratedList({ title, items }: { title: string; items: unknown }) {
  const list = Array.isArray(items) ? (items as string[]) : [];
  if (list.length === 0) return null;
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-foreground">{title}</p>
      <ul className="space-y-1">
        {list.map((item, i) => (
          <li key={i} className="rounded-md bg-surface-inset px-2.5 py-1.5 text-xs text-muted-foreground">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CreativeCard({ creative }: { creative: Creative }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = TYPE_ICON[creative.type];

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-raised">
            <Icon className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <CardTitle>{creative.name}</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">{creative.marketingAngle}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Flame className="h-3.5 w-3.5 text-muted-foreground" />
          <FatigueBar score={creative.fatigueScore} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        <div className="space-y-1.5">
          <AttributeRow label="Hook type" value={creative.hookType} />
          <AttributeRow label="Pain point" value={creative.painPoint} />
          <AttributeRow label="Audience" value={creative.audience} />
          <AttributeRow label="Emotional trigger" value={creative.emotionalTrigger} />
          <AttributeRow label="CTA style" value={creative.ctaStyle} />
          <AttributeRow label="Trust signals" value={creative.trustSignals} />
        </div>

        {creative.whyItWorks && (
          <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
            <p className="text-xs font-medium text-primary">Why it works</p>
            <p className="mt-1 text-xs text-foreground">{creative.whyItWorks}</p>
          </div>
        )}

        <button
          onClick={() => setExpanded((e) => !e)}
          className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised"
        >
          {expanded ? "Hide" : "Show"} generated headlines, CTAs, angles &amp; variations
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
        </button>

        {expanded && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <GeneratedList title="Headlines" items={creative.generatedHeadlines} />
            <GeneratedList title="CTAs" items={creative.generatedCtas} />
            <GeneratedList title="Angles" items={creative.generatedAngles} />
            <GeneratedList title="Variations" items={creative.generatedVariations} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
