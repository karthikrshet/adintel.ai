/** What somebody did with an advice, and whether it worked. */
import type { Analysis, Campaign } from "./analyse";
import { addDays, length, sayDay } from "./days";
import { diagnose, resultOf } from "./diagnose";
import { add, byCampaign, byDay, idOf, profit } from "./totals";
import type { Kind } from "./decide";
import type { Day, Platform, Row, Settings } from "./types";

export interface Answered {
  platform: Platform;
  campaign: string;
  kind: Kind;
  title: string;
  step: number;
  answer: "done" | "no";
  /** The last day of the data at that time. */
  day: Day;
  by: string | null;
}

/** An ad platform needs some days after a change. Until then there is no new advice. */
const REST = { done: 4, no: 7 };

export const openUntil = (x: Answered): Day => addDays(x.day, REST[x.answer]);

export function answerOf(c: Campaign, answers: Answered[], to: Day): Answered | null {
  const last = answers
    .filter((x) => x.platform === c.platform && x.campaign === c.campaign)
    .sort((x, y) => y.day.localeCompare(x.day))[0];
  if (!last || to >= openUntil(last)) return null;
  // Something new and more urgent has the right to be heard.
  if (last.kind !== c.decision?.kind && c.decision?.kind === "fix" && c.diagnosis?.cause === "stopped") return null;
  return last;
}

/** The same analysis without the campaigns that somebody has just taken care of. */
export function withoutAnswered(a: Analysis, answers: Answered[]): Analysis {
  return { ...a, campaigns: a.campaigns.map((c) => (answerOf(c, answers, a.to) ? { ...c, decision: null } : c)) };
}

export interface Outcome {
  answered: Answered;
  /** `null` while there is not a full week after it. */
  days: number;
  before: number | null;
  after: number | null;
  profit: number | null;
  verdict: "better" | "worse" | "steady" | "unclear" | "waiting";
  text: string;
}

/** One week before against one week after. That is no experiment: the season changes too. */
export function outcome(x: Answered, rows: Row[], settings: Settings, to: Day): Outcome {
  const own = byCampaign(rows).filter((r) => idOf(r.platform, r.campaign) === idOf(x.platform, x.campaign));
  const goal = settings.goal === "roas" && own.some((r) => r.revenue > 0) ? "roas" : "cpa";
  const known = to > x.day ? length(addDays(x.day, 1), to) : 0;
  const base = { answered: x, days: Math.min(7, known), before: null, after: null, profit: null };
  if (x.answer === "no") return { ...base, verdict: "unclear", text: "You decided against it." };
  if (known < 7) return { ...base, verdict: "waiting", text: `Too early to say. Look again after ${sayDay(addDays(x.day, 7))}.` };
  const days = byDay(own, addDays(x.day, -6), addDays(x.day, 7));
  const [b, a] = [add(days.slice(0, 7)), add(days.slice(7))];
  const [before, after] = [resultOf(b, goal), resultOf(a, goal)];
  const gain = goal === "roas" ? profit(a, settings.margin) - profit(b, settings.margin) : null;
  const seen = { ...base, before, after, profit: gain };
  if (a.spend === 0) return { ...seen, verdict: gain === null ? "unclear" : gain > 0 ? "better" : "worse", text: "It has not spent anything since then." };
  const d = diagnose(days, { goal, currency: settings.currency, window: 7 });
  if (d.verdict === "thin" || d.verdict === "stopped") return { ...seen, verdict: d.verdict === "thin" ? "unclear" : "worse", text: `${d.what}.` };
  return { ...seen, verdict: d.verdict, text: `${d.what}.` };
}
