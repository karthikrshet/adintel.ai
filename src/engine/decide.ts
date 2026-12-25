/**
 * What to do with the money. Every advice comes with how sure it is, and that number is worked out
 * from the data. If the data does not allow a decision, the advice is to wait, and until when.
 */
import { addDays, sayDay } from "./days";
import { findStop, type Diagnosis, type Goal } from "./diagnose";
import { count, money, percent, sure, times } from "./say";
import { gammaCdf, gammaQuantile, scatter } from "./stats";
import { add, type DayTotals } from "./totals";
import type { CampaignInfo, Settings, Totals } from "./types";

export type Kind = "stop" | "less" | "more" | "fix" | "wait" | "keep";

export interface Decision {
  kind: Kind;
  /** −0.2 for 20% less. Only for "less" and "more", and −1 for "stop". */
  step: number;
  /** How sure the engine is of the reason, from 0 to 1. `null` if there is nothing to be sure of. */
  sure: number | null;
  title: string;
  reason: string;
  /** Profit in the next 7 days compared with doing nothing: probable range (80%). */
  impact: { low: number; high: number } | null;
}

/** What is known about the return of a campaign. Recent days count more than old ones. */
export interface Belief {
  /** Conversions for 1 of spend follow a gamma distribution with this shape and rate. */
  shape: number;
  rate: number;
  /** What one conversion leaves over before ad cost. `null` without revenue. */
  worth: number | null;
}

const HALF_LIFE = 10;

export interface Limits {
  /** Above this cost, a conversion loses money. */
  breakEven: number | null;
  /** The cost per conversion to reach. */
  target: number | null;
}

function weighted(days: DayTotals[]): Totals {
  return add(
    days.map((d, i) => {
      const w = 0.5 ** ((days.length - 1 - i) / HALF_LIFE);
      return {
        spend: d.spend * w,
        impressions: d.impressions * w,
        clicks: d.clicks * w,
        conversions: d.conversions * w,
        revenue: d.revenue * w,
      };
    }),
  );
}

/** `usual` is what the campaigns around it do. It counts as much as one and a half conversions. */
export function believe(days: DayTotals[], usual: Totals, margin: number): Belief {
  const recent = days.slice(-28);
  const t = weighted(recent);
  const { size } = scatter([recent.map((d) => ({ count: d.conversions, of: d.spend }))], false);
  const usualRate = usual.spend > 0 && usual.conversions > 0 ? usual.conversions / usual.spend : null;
  const prior = usualRate ? 1.5 : 0.5;
  const usualBasket = usual.conversions > 0 ? usual.revenue / usual.conversions : 0;
  const basket = (t.revenue + 3 * usualBasket) / (t.conversions + 3);
  return {
    shape: t.conversions / size + prior,
    rate: Math.max(1e-9, t.spend / size) + (usualRate ? prior / usualRate : 0),
    worth: t.revenue + usual.revenue > 0 ? basket * margin : null,
  };
}

/** P(a conversion costs more than `limit`). */
export const costsMore = (b: Belief, limit: number): number => gammaCdf(b.shape, b.rate / limit);

export function limitsOf(b: Belief, s: Settings, goal: Goal, usual: Totals): Limits {
  const breakEven = b.worth;
  if (goal === "cpa") {
    const average = usual.conversions > 0 ? usual.spend / usual.conversions : null;
    return { breakEven, target: s.target ?? average };
  }
  // Without a target: the point at which one more rupee still brings back more than a rupee.
  const target = b.worth === null ? null : s.target ? b.worth / s.margin / s.target : b.worth * s.nextRupee;
  return { breakEven, target };
}

export interface Input {
  days: DayTotals[];
  info: CampaignInfo;
  diagnosis: Diagnosis | null;
  /** The other campaigns: what is usual in this account. */
  usual: Totals;
  settings: Settings;
  goal: Goal;
  /** How many days one entry of `days` stands for. More than 1 if the file only has totals. */
  span?: number;
}

const nothing = (kind: Kind, title: string, reason: string, p: number | null = null): Decision => ({
  kind,
  step: 0,
  sure: p,
  title,
  reason,
  impact: null,
});

export function decide({ days, info, diagnosis, usual, settings: s, goal, span = 1 }: Input): Decision | null {
  if (info.status === "PAUSED" || info.status === "ENDED") return null;
  const recent = days.slice(-7);
  const daily = add(recent).spend / (recent.length * span);
  if (!(daily > 0)) return null;
  const week = 7 * daily;

  const cash = (value: number) => money(value, s.currency);
  const stop = findStop(days);
  if (stop)
    return nothing(
      "fix",
      "Check the page and the tracking first",
      `Conversions stopped on ${sayDay(stop.since)} while people go on clicking. As long as that is not clear, every other number here is wrong.`,
      0.999,
    );

  // After something broke or was repaired from one day to the next, the days before are history.
  const since = diagnosis?.since;
  const fresh = since && days.at(-1)!.day >= addDays(since, 4) ? days.filter((d) => d.day >= since) : days;
  const belief = believe(fresh, usual, s.margin);
  const { breakEven, target } = limitsOf(belief, s, goal, usual);
  if (target === null) return nothing("wait", "Set a target", "Without revenue in the data, I need to know what a conversion may cost.");

  const roas = goal === "roas";
  const cost = belief.rate / belief.shape;
  const now =
    roas && belief.worth !== null
      ? `about ${times(belief.worth / s.margin / cost)} ROAS`
      : `about ${cash(cost)} per conversion`;
  const goalText = roas ? `${times(belief.worth! / s.margin / target)} ROAS` : `${cash(target)} per conversion`;

  /** Profit of one week at today's spend, at the given percentile of what we believe. */
  const back = (p: number) => (belief.worth! * gammaQuantile(belief.shape, p)) / belief.rate;
  const range = (f: (back: number) => number) => {
    if (belief.worth === null) return null;
    const [x, y] = [f(back(0.1)), f(back(0.9))];
    return { low: Math.min(x, y), high: Math.max(x, y) };
  };

  const losing = breakEven === null ? 0 : costsMore(belief, breakEven);
  const tooDear = costsMore(belief, target);
  const cheap = 1 - tooDear;
  const broken = diagnosis?.cause ?? null;

  if (losing >= 0.95) {
    const reason = `It is ${sure(losing)} sure that this campaign loses money: ${now}, and it needs ${times(1 / s.margin)} to break even.`;
    if (broken && diagnosis!.before !== null && diagnosis!.verdict === "worse" && roas && diagnosis!.before > 1 / s.margin)
      return {
        kind: "stop",
        step: -1,
        sure: losing,
        title: "Pause it, repair it, start it again",
        reason: `${reason} It was good before. ${diagnosis!.why}`,
        impact: range((r) => week * (1 - r)),
      };
    return { kind: "stop", step: -1, sure: losing, title: "Stop it", reason, impact: range((r) => week * (1 - r)) };
  }

  if (tooDear >= 0.9) {
    if (broken && broken !== "price")
      return nothing("fix", FIXES[broken], `${now[0]!.toUpperCase()}${now.slice(1)}, the target is ${goalText}. ${diagnosis!.why}`, tooDear);
    return {
      kind: "less",
      step: -s.maxStep,
      sure: tooDear,
      title: `${percent(s.maxStep, 0)} less budget`,
      reason: `${now[0]!.toUpperCase()}${now.slice(1)}, the target is ${goalText}. It is ${sure(tooDear)} sure that it is below the target.`,
      impact: range((r) => s.maxStep * week * (1 - s.nextRupee * r)),
    };
  }

  if (broken) return nothing(broken === "price" ? "keep" : "fix", FIXES[broken], `${diagnosis!.what}. ${diagnosis!.why}`);

  if (cheap >= 0.9) {
    if (info.dailyBudget && daily < 0.75 * info.dailyBudget)
      return nothing(
        "keep",
        "Keep it",
        `It works (${now}), but it only spends ${cash(daily)} of its ${cash(info.dailyBudget)} a day. More budget would change nothing. A wider audience might.`,
        cheap,
      );
    // The next rupee brings less than the average one. That is where scaling usually goes wrong.
    const pays = belief.worth === null ? 1 : 1 - gammaCdf(belief.shape, belief.rate / (belief.worth * s.nextRupee));
    if (pays < 0.8)
      return nothing("keep", "Keep it", `It reaches the target (${now}), but not by enough that more budget would pay off.`, cheap);
    return {
      kind: "more",
      step: s.maxStep,
      sure: cheap,
      title: `${percent(s.maxStep, 0)} more budget`,
      reason: `${now[0]!.toUpperCase()}${now.slice(1)}, the target is ${goalText}. It is ${sure(cheap)} sure that it is better than the target.`,
      impact: range((r) => s.maxStep * week * (s.nextRupee * r - 1)),
    };
  }

  // Undecided. How much more has to be spent until it is clear, if it goes on like this?
  const seen = add(fresh.slice(-28));
  let factor = 1;
  for (; factor < 60; factor *= 1.15) {
    const more = { ...belief, shape: belief.shape * factor, rate: belief.rate * factor };
    const p = costsMore(more, target);
    if (p >= 0.9 || p <= 0.1) break;
  }
  const extra = (factor - 1) * seen.spend;
  const wait = Math.ceil(extra / (daily));
  if (factor >= 60 || wait > 45 || seen.conversions >= 60)
    return nothing("keep", "Keep it", `${now[0]!.toUpperCase()}${now.slice(1)}. That is on target (${goalText}), as far as one can tell.`);
  return nothing(
    "wait",
    wait > 1 ? `Wait about ${wait} more days` : "Wait one more day",
    `${count(seen.conversions, s.currency)} conversions are too few to decide. After about ${cash(extra)} more it should be clear.`,
  );
}

const FIXES: Record<NonNullable<Diagnosis["cause"]>, string> = {
  stopped: "Check the page and the tracking first",
  page: "Repair the page",
  "ad-worn": "Bring a new ad",
  "ad-changed": "Undo the last change of the ad",
  price: "Keep it, although the views got more expensive",
  basket: "Look at the baskets",
};

export interface PlanLine {
  id: string;
  now: number;
  next: number;
}

export interface Planned {
  id: string;
  daily: number;
  belief: Belief;
  /** The least and the most that it may get a day. */
  low: number;
  high: number;
}

/** Shares out a daily budget so that the next rupee brings the same everywhere. */
export function plan(
  campaigns: Planned[],
  total: number,
  s: Settings,
): { lines: PlanLine[]; total: number; perWeek: number | null } {
  const e = s.nextRupee;
  const value = (b: Belief) => (b.worth ?? 1) * (b.shape / b.rate);
  // Return of a campaign: value × daily × (x / daily)^e. Its slope falls as x grows.
  const at = (slope: number) =>
    campaigns.map((c) => {
      const x = c.daily * ((e * value(c.belief)) / slope) ** (1 / Math.max(0.05, 1 - e));
      return Math.min(c.high, Math.max(c.low, x));
    });
  const sum = (xs: number[]) => xs.reduce((p, x) => p + x, 0);
  let [low, high] = [-60, 60];
  for (let i = 0; i < 100; i++) {
    const middle = (low + high) / 2;
    if (sum(at(Math.exp(middle))) > total) low = middle;
    else high = middle;
  }
  const next = at(Math.exp(high));
  const known = campaigns.every((c) => c.belief.worth !== null);
  const profit = (xs: number[]) =>
    campaigns.reduce((p, c, i) => p + (c.daily > 0 ? value(c.belief) * c.daily * (xs[i]! / c.daily) ** e : 0) - xs[i]!, 0);
  return {
    lines: campaigns.map((c, i) => ({ id: c.id, now: c.daily, next: next[i]! })),
    total: sum(next),
    perWeek: known ? 7 * (profit(next) - profit(campaigns.map((c) => c.daily))) : null,
  };
}
