import { addDays, length } from "./days";
import type { Day, Platform, Rates, Row, Totals } from "./types";

export const NOTHING: Totals = { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 };

export function add(rows: Iterable<Totals>): Totals {
  const total = { ...NOTHING };
  for (const r of rows) {
    total.spend += r.spend;
    total.impressions += r.impressions;
    total.clicks += r.clicks;
    total.conversions += r.conversions;
    total.revenue += r.revenue;
  }
  return total;
}

const over = (a: number, b: number) => (b > 0 ? a / b : null);

export function rates(t: Totals): Rates {
  return {
    cpm: over(t.spend * 1000, t.impressions),
    ctr: over(t.clicks, t.impressions),
    cvr: over(t.conversions, t.clicks),
    aov: over(t.revenue, t.conversions),
    cpa: over(t.spend, t.conversions),
    roas: over(t.revenue, t.spend),
    cpc: over(t.spend, t.clicks),
  };
}

export const profit = (t: Totals, margin: number): number => t.revenue * margin - t.spend;

export const idOf = (platform: Platform, campaign: string): string => `${platform}:${campaign}`;

/**
 * People who see two ads count twice here. That is wanted: views divided by this number is how often
 * a person sees the same ad, and that is what wears an ad out.
 */
const addReach = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

const depth = (row: Row) => (row.ad ? 2 : row.adset ? 1 : 0);

/**
 * One line for each campaign and period. Somebody may have loaded a report by campaign and another
 * one by ad for the same days. Adding both would count the money twice, so only one level is used:
 * the campaign's own line if there is one.
 */
export function byCampaign(rows: Row[]): Row[] {
  const groups = new Map<string, { level: number; row: Row }>();
  for (const row of rows) {
    const key = JSON.stringify([row.platform, row.campaign, row.from, row.to]);
    const level = depth(row);
    const group = groups.get(key);
    if (!group || level < group.level) {
      groups.set(key, { level, row: { ...row, adset: "", ad: "" } });
    } else if (level === group.level) {
      Object.assign(group.row, add([group.row, row]), { reach: addReach(group.row.reach, row.reach) });
    }
  }
  return [...groups.values()].map((group) => group.row);
}

export interface DayTotals extends Totals {
  day: Day;
  reach: number | null;
}

/** One entry for every day, also for days without any delivery. */
export function byDay(rows: Row[], from: Day, to: Day): DayTotals[] {
  const days = new Map<Day, DayTotals>();
  for (let i = 0, n = length(from, to); i < n; i++) {
    const day = addDays(from, i);
    days.set(day, { ...NOTHING, day, reach: null });
  }
  const seen = new Set<Day>();
  for (const row of rows) {
    const entry = row.from === row.to ? days.get(row.from) : undefined;
    if (!entry) continue;
    Object.assign(entry, add([entry, row]));
    entry.reach = seen.has(row.from) ? addReach(entry.reach, row.reach) : row.reach;
    seen.add(row.from);
  }
  return [...days.values()];
}

export const between = (rows: Row[], from: Day, to: Day): Row[] => rows.filter((r) => r.from >= from && r.to <= to);
