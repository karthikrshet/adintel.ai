"use client";

import { Line, LineChart, ResponsiveContainer } from "recharts";

export function Sparkline({ data, color, height = 32 }: { data: number[]; color: string; height?: number }) {
  const points = data.map((value, i) => ({ i, value }));
  return (
    <ResponsiveContainer width={72} height={height}>
      <LineChart data={points}>
        <Line type="monotone" dataKey="value" stroke={color} strokeWidth={1.75} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
