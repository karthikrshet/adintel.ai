import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number, opts?: { compact?: boolean }): string {
  if (opts?.compact) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number, opts?: { compact?: boolean }): string {
  return new Intl.NumberFormat("en-US", {
    notation: opts?.compact ? "compact" : "standard",
    maximumFractionDigits: opts?.compact ? 1 : 0,
  }).format(value);
}

export function formatPercent(value: number, opts?: { signed?: boolean }): string {
  const formatted = `${Math.abs(value).toFixed(1)}%`;
  if (opts?.signed) {
    return `${value > 0 ? "+" : value < 0 ? "-" : ""}${formatted}`;
  }
  return formatted;
}

export function formatRoas(value: number): string {
  return `${value.toFixed(2)}x`;
}

export function formatDate(date: Date | string, style: "short" | "long" | "weekday" = "short"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (style === "long") {
    return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(d);
  }
  if (style === "weekday") {
    return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" }).format(d);
  }
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(d);
}

export function pctChange(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / previous) * 100;
}

export function platformLabel(platform: string): string {
  const map: Record<string, string> = {
    META: "Meta",
    GOOGLE: "Google",
    TIKTOK: "TikTok",
    TABOOLA: "Taboola",
  };
  return map[platform] ?? platform;
}

export function severityColor(severity: string): string {
  const map: Record<string, string> = {
    INFO: "text-muted-foreground",
    OPPORTUNITY: "text-primary",
    WARNING: "text-warning",
    CRITICAL: "text-destructive",
  };
  return map[severity] ?? "text-muted-foreground";
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max);
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
