"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartTooltip, defaultTooltipFormatter } from "./chart-theme";
import { formatDate } from "@/lib/utils";
import type { TrendPoint } from "@/types";

export function ConversionTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(d) => formatDate(d)}
          tick={{ fontSize: 11, fill: CHART_COLORS.axis, fontFamily: "var(--font-mono)" }}
          axisLine={false}
          tickLine={false}
          minTickGap={32}
        />
        <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axis, fontFamily: "var(--font-mono)" }} axisLine={false} tickLine={false} width={36} />
        <Tooltip content={<ChartTooltip formatter={defaultTooltipFormatter} />} />
        <Bar dataKey="conversions" name="Conversions" fill={CHART_COLORS.conversions} radius={[3, 3, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}
