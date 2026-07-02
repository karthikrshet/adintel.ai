"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartTooltip } from "./chart-theme";
import { formatRoas } from "@/lib/utils";

interface ComparisonEntry {
  name: string;
  roas: number;
}

export function CampaignComparisonChart({ data }: { data: ComparisonEntry[] }) {
  const trimmed = data.map((d) => ({ ...d, name: d.name.length > 18 ? `${d.name.slice(0, 18)}…` : d.name }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, trimmed.length * 34)}>
      <BarChart data={trimmed} layout="vertical" margin={{ top: 4, right: 24, left: 0, bottom: 4 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis type="number" tickFormatter={(v) => formatRoas(v)} tick={{ fontSize: 11, fill: CHART_COLORS.axis, fontFamily: "var(--font-mono)" }} axisLine={false} tickLine={false} />
        <YAxis dataKey="name" type="category" width={140} tick={{ fontSize: 12, fill: "hsl(210 20% 88%)" }} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip formatter={(_k, v) => formatRoas(v)} />} cursor={{ fill: "hsl(220 13% 16% / 0.4)" }} />
        <Bar dataKey="roas" name="ROAS" fill={CHART_COLORS.roas} radius={[0, 3, 3, 0]} maxBarSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}
