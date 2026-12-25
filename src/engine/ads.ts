/** Which ad wins its ad set, and which one is worn out. Only for reports that go down to the ads. */
import { believe } from "./decide";
import { gammaCdf, gammaQuantile } from "./stats";
import { compare } from "./stats";
import { add, byDay, rates } from "./totals";
import { addDays } from "./days";
import type { Day, Platform, Row, Settings, Totals } from "./types";

export interface AdFinding {
  platform: Platform;
  campaign: string;
  adset: string;
  ad: string;
  /** The last 14 days. */
  now: Totals;
  /** How probable it is that this one brings the most conversions for the money. */
  best: number;
  verdict: "winner" | "loser" | "open" | "alone";
  /** Click rate of the first seven days with delivery and of the last seven. */
  worn: { from: number; to: number } | null;
}

const STEPS = Array.from({ length: 60 }, (_, i) => (i + 0.5) / 60);

export function readAds(rows: Row[], to: Day, settings: Settings): AdFinding[] {
  const daily = rows.filter((r) => r.ad && r.from === r.to);
  const sets = Map.groupBy(daily, (r) => JSON.stringify([r.platform, r.campaign, r.adset]));
  const found: AdFinding[] = [];
  for (const set of sets.values()) {
    const from = addDays(to, -13);
    const ads = [...Map.groupBy(set, (r) => r.ad)].map(([ad, own]) => {
      const days = byDay(own, addDays(to, -89), to);
      return { ad, days, now: add(days.filter((d) => d.day >= from)) };
    });
    const running = ads.filter((a) => a.now.spend > 0);
    const usual = add(running.map((a) => a.now));
    const beliefs = running.map((a) => believe(a.days.slice(-14), usual, settings.margin));
    const tops = beliefs.map((b, i) =>
      STEPS.reduce((s, p) => {
        const x = gammaQuantile(b.shape, p) / b.rate;
        return s + beliefs.reduce((q, other, j) => (i === j ? q : q * gammaCdf(other.shape, x * other.rate)), 1);
      }, 0) / STEPS.length,
    );
    const leader = tops.indexOf(Math.max(...tops));
    running.forEach((a, i) => {
      const b = beliefs[i]!;
      const top = beliefs[leader]!;
      // Clearly behind: at least a fifth fewer conversions for the same money.
      const behind = STEPS.reduce((s, p) => s + gammaCdf(b.shape, 0.8 * (gammaQuantile(top.shape, p) / top.rate) * b.rate), 0) / STEPS.length;
      const seen = a.days.filter((d) => d.impressions > 0);
      const points = seen.map((d) => ({ count: d.clicks, of: d.impressions }));
      const test = seen.length >= 17 ? compare(points.slice(0, 7), points.slice(-7)) : null;
      const first = seen[0]!;
      found.push({
        ...{ platform: set[0]!.platform, campaign: set[0]!.campaign, adset: set[0]!.adset, ad: a.ad },
        now: a.now,
        best: tops[i]!,
        verdict: running.length < 2 ? "alone" : tops[i]! >= 0.95 ? "winner" : i !== leader && (behind >= 0.95 || tops[i]! < 0.02) ? "loser" : "open",
        worn:
          test && first && test.z <= -test.limit && test.change <= -0.25
            ? { from: rates(add(seen.slice(0, 7))).ctr!, to: rates(add(seen.slice(-7))).ctr! }
            : null,
      });
    });
  }
  return found.sort((x, y) => y.now.spend - x.now.spend);
}
