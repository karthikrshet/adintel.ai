import { add } from "../engine/totals";
import { believe, costsMore, decide } from "../engine/decide";
import { diagnose } from "../engine/diagnose";
import { DEFAULTS, type Settings, type Totals } from "../engine/types";
import { oldPromise, oldReason, oldStep } from "./old";
import { random, simulate, truth, TROUBLES, WEEK, type Trouble, type Truth } from "./simulate";

const WEEK_AVERAGE = WEEK.reduce((s, x) => s + x, 0) / 7;

const FROM = "2026-09-01";
const DAYS = 35;

export interface CauseScore {
  trouble: Trouble;
  runs: number;
  /** The right cause was named. */
  right: number;
  /** A cause was named, but not this one. */
  wrong: number;
  old: number;
}

/** Breaks one thing in each of many campaigns, and asks what it was. */
export function scoreCauses(runs: number, seed = 1): CauseScore[] {
  return TROUBLES.map((trouble, k) => {
    const score = { trouble, runs, right: 0, wrong: 0, old: 0 };
    for (let i = 0; i < runs; i++) {
      const r = random(seed * 1_000_003 + k * 100_003 + i);
      const days = simulate(r, truth(r, trouble, DAYS), FROM, DAYS);
      const found = diagnose(days, { goal: "roas", currency: "USD", window: 7 }).cause ?? "nothing";
      if (found === trouble) score.right++;
      else if (found !== "nothing") score.wrong++;
      if (oldReason(add(days.slice(-30))) === trouble) score.old++;
    }
    return score;
  });
}

const settings: Settings = { ...DEFAULTS, margin: 0.5 };

/** The true return: the more is spent, the less the next rupee brings. */
const trueProfit = (t: Truth, spend: number, base: number, day: number): number => {
  const perRupee = (1000 / t.cpm) * t.ctr * t.cvr * t.aov * settings.margin;
  const broken = t.trouble === "page" && day >= t.start ? t.left : 1;
  return spend > 0 ? perRupee * broken * base * (spend / base) ** 0.7 - spend : 0;
};

export interface MoneyScore {
  name: string;
  profit: number;
  /** Good campaigns that were switched off. */
  goodStopped: number;
  /** Share of all money that went into campaigns that lost money. */
  wasted: number;
}

/**
 * Two hundred accounts with eight campaigns each run for eight weeks. Every Monday somebody follows
 * the advice, without asking anything. What counts is the true profit, not the measured one.
 */
export function scoreMoney(accounts: number, seed = 1) {
  const names = ["Change nothing", "The rules of 0.1", "AdIntel"] as const;
  const result = names.map((name) => ({ name: name as string, profit: 0, goodStopped: 0, wasted: 0, spent: 0, good: 0 }));
  let promised = 0;
  for (let a = 0; a < accounts; a++) {
    const setup = random(seed * 7_919 + a);
    const campaigns = Array.from({ length: 8 }, () => {
      const t = truth(setup, setup.next() < 0.2 ? "page" : "nothing", 28 + 56);
      const cpa = t.cpm / 1000 / t.ctr / t.cvr;
      // A small account: 0.5 to 6 conversions a day in each campaign, half of them profitable.
      const daily = cpa * Math.exp(setup.between(Math.log(0.5), Math.log(6)));
      const start = t.trouble === "page" ? 28 + Math.floor(setup.between(3, 40)) : 1000;
      return { ...t, daily, start, aov: cpa * setup.between(0.8, 4.5) };
    });
    names.forEach((name, who) => {
      const budget = campaigns.map((c) => c.daily);
      const history = campaigns.map((c, i) => simulate(random(seed * 31 + a * 97 + i), c, FROM, 28));
      for (let week = 0; week < 8; week++) {
        const totals: Totals[] = history.map((days) => add(days.slice(-28)));
        const average = totals.reduce((s, t) => s + t.revenue, 0) / Math.max(1, totals.reduce((s, t) => s + t.spend, 0));
        campaigns.forEach((c, i) => {
          if (!budget[i]) return;
          let step = 0;
          if (name === "The rules of 0.1") {
            step = oldStep(totals[i]!, average);
            if (week === 0) promised += oldPromise(totals[i]!, average);
          } else if (name === "AdIntel") {
            const usual = add(totals.filter((_, j) => j !== i));
            const info = { platform: "META" as const, campaign: "", status: null, dailyBudget: null };
            const diagnosis = diagnose(history[i]!, { goal: "roas", currency: "USD", window: 7 });
            step = decide({ days: history[i]!, info, diagnosis, usual, settings, goal: "roas" })?.step ?? 0;
          }
          budget[i] = budget[i]! * (1 + step);
          if (step === -1 && trueProfit(c, c.daily, c.daily, 28 + week * 7) > 0) result[who]!.goodStopped++;
        });
        campaigns.forEach((c, i) => {
          const day = 28 + week * 7;
          if (budget[i]) {
            const r = random(seed * 131 + a * 1_009 + i * 17 + week);
            // Spending more buys worse views: the click rate falls.
            const worse = (budget[i]! / c.daily) ** -0.3;
            const now = { ...c, daily: budget[i]!, ctr: c.ctr * worse, start: c.start - day };
            history[i]!.push(...simulate(r, now, FROM, 7).map((d, k) => ({ ...d, day: `${week}-${k}` })));
            history[i] = history[i]!.map((d, k) => ({ ...d, day: new Date(Date.UTC(2026, 8, 1 + k)).toISOString().slice(0, 10) }));
          }
          for (let k = 0; k < 7; k++) {
            const profit = trueProfit(c, budget[i]!, c.daily, day + k);
            result[who]!.profit += profit;
            result[who]!.spent += budget[i]!;
            if (profit < 0) result[who]!.wasted += budget[i]!;
          }
        });
      }
      result[who]!.good += campaigns.filter((c) => trueProfit(c, c.daily, c.daily, 84) > 0).length;
    });
  }
  return {
    accounts,
    spent: result[0]!.spent,
    promised,
    scores: result.map(({ name, profit, goodStopped, wasted, spent, good }): MoneyScore => ({ name, profit, goodStopped: goodStopped / good, wasted: wasted / spent })),
  };
}

/** If the engine says "90% sure", is it right in 90% of the cases? */
export function scoreSureness(campaigns: number, seed = 1) {
  const groups = [0.5, 0.8, 0.9, 0.95, 0.99].map((from) => ({ from, claimed: 0, right: 0, n: 0 }));
  for (let i = 0; i < campaigns; i++) {
    const r = random(seed * 65_537 + i);
    const t = { ...truth(r, "nothing", 28), noise: 0.06 };
    const cpa = t.cpm / 1000 / t.ctr / t.cvr;
    const usual = { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 };
    const days = simulate(r, { ...t, daily: cpa * r.between(0.3, 4) }, FROM, 28);
    // The weekday curve of the simulation has an average a little above 1.
    const real = cpa / WEEK_AVERAGE;
    const limit = cpa * r.between(0.6, 1.6);
    const b = believe(days, usual, 1);
    const p = 1 - costsMore(b, limit);
    const [claim, right] = p >= 0.5 ? [p, real <= limit] : [1 - p, real > limit];
    const group = groups.filter((g) => claim >= g.from).at(-1);
    if (!group) continue;
    group.n++;
    group.claimed += claim;
    if (right) group.right++;
  }
  return groups.map((g) => ({ from: g.from, n: g.n, claimed: g.claimed / g.n, right: g.right / g.n }));
}
