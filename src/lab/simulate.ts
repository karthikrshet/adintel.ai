/**
 * Makes ad accounts of which the truth is known. A campaign gets a price, a click rate, a conversion
 * rate and a basket, then something breaks in it on a known day, and chance does the rest.
 */
import { addDays } from "../engine/days";
import { random, type Random } from "../engine/stats";
import type { DayTotals } from "../engine/totals";
import type { Day } from "../engine/types";

export const TROUBLES = ["nothing", "ad-worn", "ad-changed", "page", "stopped", "price", "basket"] as const;
export type Trouble = (typeof TROUBLES)[number];

export interface Truth {
  cpm: number;
  ctr: number;
  cvr: number;
  aov: number;
  daily: number;
  /** How much a day scatters around the truth, on top of chance. */
  noise: number;
  trouble: Trouble;
  /** What is left after the trouble: 0.6 means 40% less. */
  left: number;
  /** Days from the first one. */
  start: number;
  /** How often one person sees the ad in a day. */
  often: number;
}

export const WEEK = [1.08, 1.03, 1, 0.98, 0.97, 0.94, 1.0];

export function truth(r: Random, trouble: Trouble, days: number): Truth {
  const cvr = Math.exp(r.between(Math.log(0.015), Math.log(0.08)));
  const ctr = Math.exp(r.between(Math.log(0.006), Math.log(0.05)));
  const cpm = r.between(3, 20);
  const cpa = cpm / 1000 / ctr / cvr;
  return {
    cpm,
    ctr,
    cvr,
    aov: cpa * r.between(0.8, 4),
    // Between 4 and 40 conversions a day.
    daily: cpa * Math.exp(r.between(Math.log(4), Math.log(40))),
    noise: r.between(0.04, 0.12),
    trouble,
    left: r.between(0.5, 0.75),
    start: trouble === "ad-worn" ? days - Math.round(r.between(16, 24)) : days - Math.round(r.between(4, 9)),
    often: r.between(1.1, 1.5),
  };
}

export function simulate(r: Random, t: Truth, from: Day, days: number): DayTotals[] {
  return Array.from({ length: days }, (_, i) => {
    const on = i >= t.start;
    // Wearing out takes its time. Everything else happens over night.
    const worn = on ? t.left ** Math.min(1.3, (i - t.start) / 14) : 1;
    const broken = (kind: Trouble) => (t.trouble === kind && on ? t.left : 1);
    const cpm = (t.cpm / broken("price")) * r.noise(t.noise);
    const ctr = t.ctr * broken("ad-changed") * (t.trouble === "ad-worn" ? worn : 1) * r.noise(t.noise);
    const cvr = t.trouble === "stopped" && on ? 0 : t.cvr * broken("page") * WEEK[i % 7]! * r.noise(t.noise);
    const spend = t.daily * r.noise(0.08);
    const impressions = Math.round((spend / cpm) * 1000);
    const clicks = Math.min(impressions, r.poisson(impressions * ctr));
    const conversions = Math.min(clicks, r.poisson(clicks * cvr));
    let revenue = 0;
    for (let k = 0; k < conversions; k++) revenue += t.aov * broken("basket") * r.noise(0.35);
    const often = t.often * (t.trouble === "ad-worn" ? 1 / worn ** 0.7 : 1);
    return {
      day: addDays(from, i),
      spend: Math.round(spend * 100) / 100,
      impressions,
      clicks,
      conversions,
      revenue: Math.round(revenue * 100) / 100,
      reach: Math.round(impressions / often),
    };
  });
}

export { random };
