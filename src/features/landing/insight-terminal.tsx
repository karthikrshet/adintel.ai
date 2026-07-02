"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";

// The single signature moment of the landing page: a live-typed
// reconstruction of the exact "what / why / action" insight card the
// product shows inside the real dashboard. This is deliberately the same
// visual language a logged-in user will see five minutes later — the
// hero is a thesis, not a mockup of something unrelated.

const LINES = [
  { label: "CAMPAIGN", text: "Weight Loss VSL #4", color: "text-foreground", delay: 0 },
  { label: "WHAT", text: "CPA increased 34% over the last 7 days.", color: "text-warning", delay: 0.4 },
  { label: "WHY", text: "CTR dropped as Creative B fatigued with its core audience.", color: "text-muted-foreground", delay: 0.9 },
  { label: "ACTION", text: "Pause Creative B. Increase budget 20% on Creative D.", color: "text-primary", delay: 1.5 },
];

function useTypewriter(text: string, start: boolean, speed = 18) {
  const [output, setOutput] = useState("");
  useEffect(() => {
    if (!start) return;
    setOutput("");
    let i = 0;
    const interval = setInterval(() => {
      i += 1;
      setOutput(text.slice(0, i));
      if (i >= text.length) clearInterval(interval);
    }, speed);
    return () => clearInterval(interval);
  }, [text, start, speed]);
  return output;
}

function TerminalLine({ label, text, color, delay }: (typeof LINES)[number]) {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setStarted(true), delay * 1000 + 400);
    return () => clearTimeout(t);
  }, [delay]);
  const typed = useTypewriter(text, started);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay }}
      className="flex gap-3 font-mono text-[13px] leading-relaxed"
    >
      <span className="w-16 shrink-0 text-muted-foreground/70">{label}</span>
      <span className={color}>
        {typed}
        {started && typed.length < text.length && <span className="animate-pulse">▍</span>}
      </span>
    </motion.div>
  );
}

export function InsightTerminal() {
  return (
    <div className="w-full max-w-md rounded-xl border border-border bg-surface/90 shadow-2xl shadow-black/40 backdrop-blur">
      <div className="flex items-center gap-1.5 border-b border-border px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-destructive/60" />
        <span className="h-2.5 w-2.5 rounded-full bg-warning/60" />
        <span className="h-2.5 w-2.5 rounded-full bg-success/60" />
        <span className="ml-2 font-mono text-[11px] text-muted-foreground">adintel — root-cause analysis</span>
      </div>
      <div className="space-y-3 p-5">
        {LINES.map((line) => (
          <TerminalLine key={line.label} {...line} />
        ))}
      </div>
    </div>
  );
}
