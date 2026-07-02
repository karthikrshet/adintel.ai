"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { PLATFORM_COLORS } from "./chart-theme";
import { formatCurrency, platformLabel } from "@/lib/utils";
import type { PlatformBreakdownEntry } from "@/types";

export function PlatformBreakdownChart({ data }: { data: PlatformBreakdownEntry[] }) {
  return (
    <div className="flex items-center gap-6">
      <ResponsiveContainer width={140} height={140}>
        <PieChart>
          <Pie data={data} dataKey="spend" nameKey="platform" innerRadius={42} outerRadius={62} paddingAngle={3} stroke="none">
            {data.map((entry) => (
              <Cell key={entry.platform} fill={PLATFORM_COLORS[entry.platform]} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              const entry = payload?.[0]?.payload as PlatformBreakdownEntry | undefined;
              if (!entry) return null;
              return (
                <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-xl">
                  <p className="font-medium text-foreground">{platformLabel(entry.platform)}</p>
                  <p className="font-mono text-muted-foreground font-tabular">{formatCurrency(entry.spend, { compact: true })}</p>
                </div>
              );
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="flex flex-1 flex-col gap-2.5">
        {data
          .slice()
          .sort((a, b) => b.spend - a.spend)
          .map((entry) => (
            <div key={entry.platform} className="flex items-center gap-2 text-sm">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PLATFORM_COLORS[entry.platform] }} />
              <span className="text-foreground">{platformLabel(entry.platform)}</span>
              <span className="ml-auto font-mono text-xs text-muted-foreground font-tabular">{entry.share.toFixed(0)}%</span>
            </div>
          ))}
      </div>
    </div>
  );
}
