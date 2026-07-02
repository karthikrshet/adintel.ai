"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartTooltip, defaultTooltipFormatter } from "./chart-theme";
import { formatDate, formatRoas } from "@/lib/utils";
import type { TrendPoint } from "@/types";

export function RoasTrendChart({ data, targetRoas = 3 }: { data: TrendPoint[]; targetRoas?: number }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(d) => formatDate(d)}
          tick={{ fontSize: 11, fill: CHART_COLORS.axis, fontFamily: "var(--font-mono)" }}
          axisLine={false}
          tickLine={false}
          minTickGap={32}
        />
        <YAxis
          tickFormatter={(v) => formatRoas(v)}
          tick={{ fontSize: 11, fill: CHART_COLORS.axis, fontFamily: "var(--font-mono)" }}
          axisLine={false}
          tickLine={false}
          width={48}
        />
        <ReferenceLine y={targetRoas} stroke={CHART_COLORS.axis} strokeDasharray="4 4" strokeOpacity={0.5} />
        <Tooltip content={<ChartTooltip formatter={defaultTooltipFormatter} />} />
        <Line
          type="monotone"
          dataKey="roas"
          name="ROAS"
          stroke={CHART_COLORS.roas}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
