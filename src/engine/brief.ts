/** One page for the morning: what happened, and what to do today. */
import type { Analysis, Campaign } from "./analyse";
import { sayDay } from "./days";
import { sayResult } from "./diagnose";
import { change, count, money, plural } from "./say";

export interface Brief {
  title: string;
  period: string;
  headline: string;
  why: string;
  numbers: { name: string; now: string; change: string; good: boolean | null }[];
  todo: { campaign: string; id: string; title: string; reason: string; money: string | null }[];
  /** What is fine or cannot be decided yet, in one sentence. */
  rest: string;
  notes: string[];
}

export function sayImpact(c: Campaign, currency: string): string | null {
  const impact = c.decision?.impact;
  if (!impact || impact.high <= 0) return null;
  const low = Math.max(0, impact.low);
  return low < 1
    ? `up to ${money(Math.round(impact.high), currency)} a week`
    : `${money(Math.round(low), currency)} to ${money(Math.round(impact.high), currency)} a week`;
}

export function brief(a: Analysis): Brief {
  const { currency } = a.settings;
  const ratio = (now: number | null, before: number | null) => (now !== null && before ? now / before - 1 : null);
  const number = (name: string, now: number | null, before: number | null, text: string, up: boolean | null) => {
    const r = a.daily ? ratio(now, before) : null;
    return { name, now: text, change: change(r), good: r === null || up === null || Math.abs(r) < 0.03 ? null : r > 0 === up };
  };
  const cash = (v: number | null) => money(v === null ? null : Math.round(v), currency);
  const result = a.goal === "roas" ? "roas" : "cpa";
  const numbers = [
    number("Spend", a.now.spend, a.before.spend, cash(a.now.spend), null),
    ...(a.profit
      ? [
          number("Revenue", a.now.revenue, a.before.revenue, cash(a.now.revenue), true),
          { ...number("Profit after ads", a.profit.now, a.profit.before > 0 ? a.profit.before : null, cash(a.profit.now), true) },
        ]
      : []),
    number("Conversions", a.now.conversions, a.before.conversions, count(a.now.conversions, currency), true),
    number(a.goal === "roas" ? "ROAS" : "Cost per conversion", a.rates.now[result], a.rates.before[result], sayResult(a.rates.now[result], a.goal, currency), a.goal === "roas"),
  ];
  const act = a.campaigns.filter((c) => c.decision && ["fix", "stop", "more", "less"].includes(c.decision.kind));
  const wait = a.campaigns.filter((c) => c.decision?.kind === "wait").length;
  const keep = a.campaigns.filter((c) => c.decision?.kind === "keep").length;
  const rest = [
    keep && `${plural(keep, "campaign")} can stay as ${keep === 1 ? "it is" : "they are"}`,
    wait && `${plural(wait, "campaign")} ${wait === 1 ? "has" : "have"} too little data to decide`,
  ].filter(Boolean);
  return {
    title: act.length ? `${plural(act.length, "thing")} to do today` : "Nothing to do today",
    period: a.from === a.to ? sayDay(a.to) : `${sayDay(a.from)} to ${sayDay(a.to)}`,
    headline: a.account?.what ?? `The data covers ${sayDay(a.from)} to ${sayDay(a.to)}`,
    why: a.account?.why ?? "The export has only totals. Export it by day, and AdIntel can say what changed and when.",
    numbers,
    todo: act.map((c) => ({ campaign: c.campaign, id: c.id, title: c.decision!.title, reason: c.decision!.reason, money: sayImpact(c, currency) })),
    rest: rest.length ? `${rest.join(", and ")}.` : "",
    notes: a.notes,
  };
}

export function toMarkdown(b: Brief, account: string): string {
  return [
    `# ${account}: ${b.title}`,
    `_${b.period}, compared with the same number of days before_`,
    `**${b.headline}.** ${b.why}`,
    ["| | Now | Change |", "| --- | ---: | ---: |", ...b.numbers.map((n) => `| ${n.name} | ${n.now} | ${n.change} |`)].join("\n"),
    ...(b.todo.length ? ["## To do", b.todo.map((t, i) => `${i + 1}. **${t.campaign}: ${t.title}.** ${t.reason}${t.money ? ` Worth ${t.money}.` : ""}`).join("\n")] : []),
    b.rest,
    ...b.notes.map((n) => `> ${n}`),
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n");
}
