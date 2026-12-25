"use client";

import { useEffect, useId, useRef, useState } from "react";
import { add, sayDay, type DayTotals, type Totals } from "@/engine";

const H = 230;
const PAD = { left: 8, right: 8, top: 18, bottom: 26 };

/** One line: the average of seven days. The dots behind it are the single days. */
export function Trend({ days, value, say, label, since }: { days: DayTotals[]; value: (t: Totals) => number | null; say: (v: number | null) => string; label: string; since?: string | null }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  // The drawing is as wide as its place, so that the text in it keeps its size on a phone.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry!.contentRect.width))));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const single = days.map(value);
  const smooth = days.map((_, i) => (i < 6 ? null : value(add(days.slice(i - 6, i + 1)))));
  const known = [...single, ...smooth].filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (known.length < 4) return null;
  // One wild day must not press everything else flat.
  const max = Math.min(known.at(-1)!, 1.6 * known[Math.floor(known.length * 0.95)]!) * 1.05 || 1;
  const x = (i: number) => PAD.left + (i / Math.max(1, days.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - (Math.min(v, max) / max) * (H - PAD.top - PAD.bottom);
  let path = "";
  smooth.forEach((v, i) => {
    if (v !== null) path += `${path && smooth[i - 1] !== null ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
  });
  const mark = since ? days.findIndex((d) => d.day === since) : -1;
  const shown = at ?? days.length - 1;
  return (
    <figure className="trend" ref={box}>
      <figcaption>
        <strong>{label}</strong>
        <span>
          {sayDay(days[shown]!.day)}: <b>{say(smooth[shown]!)}</b> <span className="quiet">on average, {say(single[shown]!)} on the day</span>
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={id}
        onPointerMove={(e) => {
          const { left, width } = e.currentTarget.getBoundingClientRect();
          setAt(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - left) / width) * (days.length - 1)))));
        }}
        onPointerLeave={() => setAt(null)}
      >
        <title id={id}>{`${label} from ${say(smooth.find((v) => v !== null) ?? null)} on ${sayDay(days[0]!.day)} to ${say(smooth.at(-1)!)} on ${sayDay(days.at(-1)!.day)}`}</title>
        {[0, 0.5, 1].map((f) => (
          <line key={f} className="grid" x1={PAD.left} x2={W - PAD.right} y1={y((f * max) / 1.05)} y2={y((f * max) / 1.05)} />
        ))}
        <text className="tick" x={PAD.left} y={y(max / 1.05) - 5}>{say(max / 1.05)}</text>
        {mark > 0 && (
          <g className="mark">
            <line x1={x(mark - 0.5)} x2={x(mark - 0.5)} y1={PAD.top} y2={H - PAD.bottom} />
            <text x={x(mark - 0.5) - 6} y={H - PAD.bottom - 8} textAnchor="end">{sayDay(since!)}</text>
          </g>
        )}
        {single.map((v, i) => v !== null && <circle key={i} className="dot" cx={x(i)} cy={y(v)} r={2.6} />)}
        <path className="line" d={path} />
        {smooth[shown] !== null && <circle className="now" cx={x(shown)} cy={y(smooth[shown]!)} r={5} />}
        <text className="tick" x={PAD.left} y={H - 6}>{sayDay(days[0]!.day)}</text>
        <text className="tick" x={W - PAD.right} y={H - 6} textAnchor="end">{sayDay(days.at(-1)!.day)}</text>
      </svg>
    </figure>
  );
}
