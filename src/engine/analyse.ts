import { readAds, type AdFinding } from "./ads";
import { addDays, length } from "./days";
import { believe, decide, limitsOf, plan, type Belief, type Decision, type Limits } from "./decide";
import { diagnose, split, type AccountPart, type Diagnosis, type Goal } from "./diagnose";
import { PLATFORM_NAMES } from "./say";
import { add, between, byCampaign, byDay, idOf, profit, rates, type DayTotals } from "./totals";
import type { CampaignInfo, Day, Platform, Rates, Row, Settings, Totals } from "./types";

export interface Campaign extends CampaignInfo {
  id: string;
  now: Totals;
  before: Totals;
  rates: Rates;
  /** What is left after ad cost. `null` without revenue. */
  profit: number | null;
  days: DayTotals[];
  diagnosis: Diagnosis | null;
  decision: Decision | null;
  belief: Belief | null;
  limits: Limits | null;
}

export interface Analysis {
  settings: Settings;
  goal: Goal;
  /** False: the data has only totals, so nobody can say what changed. */
  daily: boolean;
  from: Day;
  to: Day;
  now: Totals;
  before: Totals;
  rates: { now: Rates; before: Rates };
  profit: { now: number; before: number } | null;
  target: number | null;
  account: Diagnosis | null;
  parts: AccountPart[];
  days: DayTotals[];
  platforms: { platform: Platform; now: Totals; before: Totals; rates: Rates }[];
  campaigns: Campaign[];
  ads: AdFinding[];
  notes: string[];
}

const ORDER = { fix: 0, stop: 1, more: 2, less: 3, wait: 4, keep: 5 } as const;

/** Everything that the app shows. The same function runs in the browser, on the server and in the CLI. */
export function analyse(rows: Row[], infos: CampaignInfo[], settings: Settings): Analysis | null {
  const lines = byCampaign(rows.filter((r) => r.from && r.to));
  if (!lines.length) return null;
  const single = lines.filter((r) => r.from === r.to);
  const several = new Set(single.map((r) => r.from)).size > 1;
  const daily = several && single.length >= lines.length / 2;
  const used = daily ? single : lines;

  const lastDay = used.reduce((max, r) => (r.to > max ? r.to : max), "");
  const to = daily ? addDays(lastDay, -settings.skipDays) : lastDay;
  const latest = used.filter((r) => r.to === to);
  const from = daily ? addDays(to, 1 - settings.window) : latest.reduce((min, r) => (r.from < min ? r.from : min), to);
  const span = length(from, to);
  const [beforeFrom, beforeTo] = [addDays(from, -span), addDays(from, -1)];
  const start = addDays(to, 1 - Math.max(56, 2 * settings.window));

  const goal: Goal = settings.goal === "roas" && used.some((r) => r.revenue > 0) ? "roas" : "cpa";
  const context = { goal, currency: settings.currency, window: settings.window };
  const known = new Map(infos.map((info) => [idOf(info.platform, info.campaign), info]));

  const groups = [...Map.groupBy(used, (r) => idOf(r.platform, r.campaign))].map(([id, own]) => ({
    id,
    own,
    info: known.get(id) ?? { platform: own[0]!.platform, campaign: own[0]!.campaign, status: null, dailyBudget: null },
    now: add(between(own, from, to)),
    before: add(between(own, beforeFrom, beforeTo)),
  }));

  const [now, before] = [add(groups.map((g) => g.now)), add(groups.map((g) => g.before))];
  const seen = groups.filter((g) => g.now.spend > 0 || g.before.spend > 0);
  const recent = new Map(seen.map((g) => [g.id, daily ? add(between(g.own, addDays(to, -27), to)) : g.now]));

  const campaigns = seen.map(({ id, own, info, now, before }): Campaign => {
    const all = daily ? byDay(own, start, to) : [{ ...now, day: to, reach: null }];
    // A campaign that is three weeks old has no days before that. Zeros there would look like news.
    const first = all.findIndex((d) => d.impressions > 0 || d.spend > 0);
    const days = all.slice(Math.max(0, first));
    const usual = add([...recent].filter(([other]) => other !== id).map(([, t]) => t));
    const running = now.spend > 0;
    const diagnosis = daily && running ? diagnose(days, context) : null;
    const belief = running ? believe(days, usual, settings.margin) : null;
    return {
      ...info,
      id,
      now,
      before,
      rates: rates(now),
      profit: goal === "roas" ? profit(now, settings.margin) : null,
      days: daily ? days : [],
      diagnosis,
      decision: running ? decide({ days, info, diagnosis, usual, settings, goal, span: daily ? 1 : span }) : null,
      belief,
      limits: belief && limitsOf(belief, settings, goal, usual),
    };
  });
  campaigns.sort(
    (a, b) =>
      (a.decision ? ORDER[a.decision.kind] : 9) - (b.decision ? ORDER[b.decision.kind] : 9) || b.now.spend - a.now.spend,
  );

  const notes: string[] = [];
  // If the views got more expensive everywhere on a platform, it is the season and not a campaign.
  for (const [platform, own] of Map.groupBy(campaigns.filter((c) => c.diagnosis), (c) => c.platform)) {
    const dearer = own.filter((c) => {
      const price = c.diagnosis!.parts.find((p) => p.link === "price");
      return price?.before && price.after && price.after > 1.08 * price.before;
    });
    if (own.length >= 3 && dearer.length >= 0.7 * own.length)
      notes.push(
        `Views got more expensive in ${dearer.length} of ${own.length} campaigns on ${PLATFORM_NAMES[platform]}. That is the auction or the season, not a single campaign.`,
      );
  }
  if (settings.goal === "roas" && goal === "cpa")
    notes.push("The data has no revenue, so campaigns are judged by the cost per conversion.");

  const parts = daily ? split(seen.map((g) => ({ name: g.info.campaign, before: g.before, after: g.now })), goal).parts : [];
  const days = daily ? byDay(used, start, to) : [];
  const firstDay = days.findIndex((d) => d.spend > 0);
  const whole = believe([{ ...now, day: to, reach: null }], add([]), settings.margin);
  const limits = limitsOf(whole, settings, goal, now);
  return {
    settings,
    goal,
    daily,
    from,
    to,
    now,
    before,
    rates: { now: rates(now), before: rates(before) },
    profit: goal === "roas" ? { now: profit(now, settings.margin), before: profit(before, settings.margin) } : null,
    target: goal === "cpa" ? limits.target : (settings.target ?? 1 / (settings.margin * settings.nextRupee)),
    account: daily ? diagnose(days.slice(Math.max(0, firstDay)), context) : null,
    parts,
    days: days.slice(Math.max(0, firstDay)),
    platforms: [...Map.groupBy(seen, (g) => g.info.platform)]
      .map(([platform, own]) => {
        const total = add(own.map((g) => g.now));
        return { platform, now: total, before: add(own.map((g) => g.before)), rates: rates(total) };
      })
      .sort((a, b) => b.now.spend - a.now.spend),
    campaigns,
    ads: readAds(rows, to, settings),
    notes,
  };
}

export type Why = "repair" | "new" | "stop" | "full" | null;

/**
 * The budget plan for a whole account. It follows the advice: what loses money gets nothing, what is
 * broken or new stays, and what cannot spend its budget gets no more. Everybody else moves by one
 * step at most, because a campaign that changes too fast has to learn again.
 */
export function planBudget(a: Analysis, share: number) {
  const span = a.daily ? a.settings.window : length(a.from, a.to);
  const list = a.campaigns
    .filter((c) => c.now.spend > 0 && c.belief)
    .map((c) => {
      const daily = c.now.spend / span;
      const kind = c.decision?.kind;
      const full = c.dailyBudget !== null && daily < 0.75 * c.dailyBudget;
      const why: Why = kind === "stop" ? "stop" : kind === "fix" ? "repair" : kind === "wait" ? "new" : full ? "full" : null;
      const stays = why === "repair" || why === "new";
      return {
        ...{ id: c.id, daily, belief: c.belief!, why },
        low: why === "stop" ? 0 : stays ? daily : daily * (1 - a.settings.maxStep),
        high: why === "stop" ? 0 : stays || full ? daily : daily * (1 + a.settings.maxStep),
      };
    });
  const today = list.reduce((sum, c) => sum + c.daily, 0);
  const p = plan(list, today * share, a.settings);
  return { ...p, today, wanted: today * share, lines: p.lines.map((l, i) => ({ ...l, why: list[i]!.why })) };
}
