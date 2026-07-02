"use client";

import { formatCurrency, formatDate, formatRoas } from "@/lib/utils";

export const CHART_COLORS = {
  spend: "hsl(199 89% 64%)",
  revenue: "hsl(168 76% 58%)",
  roas: "hsl(168 76% 58%)",
  conversions: "hsl(266 70% 70%)",
  cpa: "hsl(38 92% 58%)",
  grid: "hsl(220 13% 16%)",
  axis: "hsl(218 11% 55%)",
};

export const PLATFORM_COLORS: Record<string, string> = {
  META: "hsl(221 83% 66%)",
  GOOGLE: "hsl(38 92% 58%)",
  TIKTOK: "hsl(340 75% 65%)",
  TABOOLA: "hsl(168 76% 58%)",
};

interface TooltipPayloadItem {
  name: string;
  value: number;
  color?: string;
  dataKey?: string;
}

export function ChartTooltip({
  active,
  payload,
  label,
  formatter,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  formatter?: (key: string, value: number) => string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 shadow-xl">
      {label && <p className="mb-1.5 text-xs font-medium text-muted-foreground">{formatDate(label)}</p>}
      <div className="space-y-1">
        {payload.map((item) => (
          <div key={item.name} className="flex items-center gap-2 text-xs">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.color }} />
            <span className="text-muted-foreground">{item.name}</span>
            <span className="ml-auto font-mono font-medium text-foreground font-tabular">
              {formatter ? formatter(item.dataKey ?? item.name, item.value) : item.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const defaultTooltipFormatter = (key: string, value: number) => {
  if (key === "roas") return formatRoas(value);
  if (key === "spend" || key === "revenue" || key === "cpa") return formatCurrency(value);
  return value.toLocaleString();
};
