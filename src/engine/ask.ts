/**
 * Answers questions about the account without any AI: it finds out what is meant, and reads the
 * answer from the analysis. If it does not understand a question, it says so.
 */
import type { Analysis, Campaign } from "./analyse";
import { sayImpact } from "./brief";
import { sayLink, sayResult } from "./diagnose";
import { change, count, list, money, PLATFORM_NAMES, plural, sure } from "./say";
import { add, rates } from "./totals";
import type { Platform, Totals } from "./types";

export interface Answer {
  text: string;
  /** The campaigns that the answer is about. */
  campaigns: string[];
  understood: boolean;
}

export const EXAMPLES = [
  "Why did the result change?",
  "Where do I lose money?",
  "What should get more budget?",
  "Which ads are worn out?",
  "How much did I spend on Google?",
  "Compare the platforms",
];

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The campaign whose name shares the most unusual words with the question. */
function findCampaigns(a: Analysis, question: string): Campaign[] {
  const asked = new Set(words(question));
  const names = a.campaigns.map((c) => ({ c, own: words(c.campaign).filter((w) => w.length > 2) }));
  const often = new Map<string, number>();
  for (const { own } of names) for (const w of new Set(own)) often.set(w, (often.get(w) ?? 0) + 1);
  const scored = names
    .map(({ c, own }) => {
      const hits = own.filter((w) => asked.has(w) && !COMMON.has(w));
      return { c, score: hits.reduce((s, w) => s + 1 / often.get(w)!, 0), share: hits.length / Math.max(1, own.length) };
    })
    .filter((x) => x.score >= 1 && (x.share >= 0.2 || x.score >= 2))
    .sort((x, y) => y.score - x.score || y.share - x.share);
  return scored.map((x) => x.c);
}
const COMMON = new Set("the and for our with campaign campaigns ads search last days new more budget google meta tiktok taboola spend cost what why how whole test".split(" "));

const PLATFORM_WORDS: [RegExp, Platform][] = [
  [/\b(meta|facebook|instagram)\b/, "META"],
  [/\bgoogle\b/, "GOOGLE"],
  [/\btik ?tok\b/, "TIKTOK"],
  [/\btaboola\b/, "TABOOLA"],
];

/** One campaign in one sentence. */
export function describe(a: Analysis, c: Campaign): string {
  const { currency } = a.settings;
  const name = a.goal === "roas" ? "ROAS" : "cost per conversion";
  return `${c.campaign}: ${money(Math.round(c.now.spend), currency)} spent, ${count(c.now.conversions, currency)} conversions, ${sayResult(c.rates[a.goal], a.goal, currency)} ${name}.`;
}

export function ask(a: Analysis, question: string): Answer {
  const q = question.toLowerCase();
  const { currency } = a.settings;
  const cash = (v: number | null) => money(v === null ? null : Math.round(v), currency);
  const result = (t: Totals) => sayResult(rates(t)[a.goal], a.goal, currency);
  const name = a.goal === "roas" ? "ROAS" : "cost per conversion";
  const span = `the last ${a.daily ? a.settings.window : ""} days`.replace("  ", " ");
  const say = (text: string, campaigns: Campaign[] = []): Answer => ({ text, campaigns: campaigns.map((c) => c.id), understood: true });
  const line = (c: Campaign) => `${c.campaign} (${PLATFORM_NAMES[c.platform]}): ${c.decision!.title}. ${c.decision!.reason}${sayImpact(c, currency) ? ` Worth ${sayImpact(c, currency)}.` : ""}`;

  const platform = PLATFORM_WORDS.find(([re]) => re.test(q))?.[1];
  const running = a.campaigns.filter((c) => c.now.spend > 0 && (!platform || c.platform === platform));
  const named = findCampaigns(a, question);
  const of = (kinds: string[]) => running.filter((c) => c.decision && kinds.includes(c.decision.kind));

  if (named.length >= 2 && /\b(compare|versus|vs|better|or|than|and)\b/.test(q))
    return say(named.slice(0, 3).map((c) => describe(a, c)).join("\n"), named.slice(0, 3));

  if (named.length) {
    const c = named[0]!;
    if (/\b(why|change|changed|happen|happened|wrong|drop|dropped|worse|better|down|up)\b/.test(q) && c.diagnosis)
      return say(`${c.campaign}: ${c.diagnosis.what}. ${c.diagnosis.why} ${c.diagnosis.action}`, [c]);
    return say(`${describe(a, c)}${c.decision ? ` ${c.decision.title}. ${c.decision.reason}` : ""}`, [c]);
  }

  const limit = /\b(cpa|cost per \w+|roas)\b[^\d]{0,20}\b(above|over|more than|higher than|below|under|less than)\b[^\d]{0,4}([\d.,]+)/.exec(q);
  if (limit) {
    const metric = limit[1] === "roas" ? "roas" : "cpa";
    const value = Number(limit[3]!.replace(/,/g, "").replace(/\.$/, ""));
    const above = /above|over|more|higher/.test(limit[2]!);
    const hits = running.filter((c) => c.rates[metric] !== null && (above ? c.rates[metric]! > value : c.rates[metric]! < value));
    return say(hits.length ? hits.map((c) => describe(a, c)).join("\n") : `No campaign has that. ${plural(running.length, "campaign")} spent money in ${span}.`, hits);
  }

  if (/\b(worn|fatigu\w*|tired|creatives?|which ads?|best ads?|winning ads?)\b/.test(q)) {
    const worn = a.ads.filter((x) => x.worn);
    const winners = a.ads.filter((x) => x.verdict === "winner");
    const byRate = running.filter((c) => c.diagnosis?.cause === "ad-worn");
    if (!a.ads.length)
      return say(
        byRate.length
          ? `Without a report by ad I cannot name the ad. But the click rate is falling bit by bit in ${list(byRate.map((c) => c.campaign))}.`
          : "The data has no single ads in it. Export a report by ad and by day, and I can compare them.",
        byRate,
      );
    const text = [
      ...worn.map((x) => `“${x.ad}” in ${x.campaign} is worn out: ${sayLink(x.worn!.from, "ad", currency)} clicked at first, now ${sayLink(x.worn!.to, "ad", currency)}.`),
      ...winners.map((x) => `“${x.ad}” wins in ${x.campaign} (${sure(x.best)} sure). It gets ${cash(x.now.spend)} of the last 14 days.`),
    ];
    return say(text.join("\n") || "No ad is worn out, and no ad is clearly the best yet.", a.campaigns.filter((c) => [...worn, ...winners].some((x) => x.campaign === c.campaign)));
  }

  if (/\b(platforms?|channels?)\b/.test(q) || /\bcompare\b/.test(q))
    return say(a.platforms.map((p) => `${PLATFORM_NAMES[p.platform]}: ${cash(p.now.spend)} spent, ${result(p.now)} ${name}, ${change(p.before.spend ? p.now.spend / p.before.spend - 1 : null)} spend.`).join("\n"));

  if (/\b(wast\w*|los\w*|bleed\w*|burn\w*|worst|bad|stop|pause|cut|less|unprofitable)\b/.test(q)) {
    const bad = of(["stop", "less"]);
    const broken = of(["fix"]);
    if (!bad.length && !broken.length) return say(`Nothing clearly loses money in ${span}.`);
    return say([...bad, ...broken].map(line).join("\n"), [...bad, ...broken]);
  }

  if (/\b(scal\w*|more budget|increase|raise|grow|double|winners?|best|top|good)\b/.test(q)) {
    const more = of(["more"]);
    if (more.length) return say(more.map(line).join("\n"), more);
    const best = running.filter((c) => c.rates[a.goal] !== null).sort((x, y) => (a.goal === "roas" ? y.rates.roas! - x.rates.roas! : x.rates.cpa! - y.rates.cpa!))[0];
    return say(`No campaign is surely good enough for more budget.${best ? ` The best one is ${describe(a, best)}` : ""}`, best ? [best] : []);
  }

  if (/\b(why|chang\w*|happen\w*|drop\w*|fell|fall\w*|increas\w*|rise|rose|down|up|worse|better)\b/.test(q)) {
    if (!a.account) return say("The data has only totals. Export it by day, and I can say what changed, and when.");
    const names = { price: "the price of the views", ad: "the click rate", page: "the conversion rate", basket: "the size of the baskets", mix: "money that moved between campaigns" };
    const whole = (a.account.after ?? 0) - (a.account.before ?? 0);
    const parts = a.parts
      .filter((p) => Math.abs(p.effect) >= 0.04 * Math.abs(whole) && Math.abs(p.effect) >= 0.005)
      .sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect))
      .map((p) => `${p.effect > 0 ? "+" : "−"}${sayResult(Math.abs(p.effect), a.goal, currency)} from ${names[p.link]}${p.mainly ? ` (mainly ${p.mainly})` : ""}`);
    const main = a.campaigns.filter((c) => a.parts.some((p) => p.moved && p.mainly === c.campaign));
    return say(`${a.account.what}.${parts.length ? ` Split up: ${list(parts)}.` : ` ${a.account.why}`}`, main);
  }

  if (/\b(what (should|can|to)|todo|to do|recommend\w*|next|today|focus|advice)\b/.test(q)) {
    const act = of(["fix", "stop", "more", "less"]);
    return act.length ? say(act.map(line).join("\n"), act) : say("Nothing needs to be done today.");
  }

  if (/\b(spen[dt]|cost|revenue|profit|sales|conversions?|roas|cpa|how much|how many|total)\b/.test(q)) {
    const t = platform ? add(running.map((c) => c.now)) : a.now;
    const where = platform ? ` on ${PLATFORM_NAMES[platform]}` : "";
    const profit = a.goal === "roas" ? `, ${cash(t.revenue)} revenue, ${cash(t.revenue * a.settings.margin - t.spend)} profit after ads` : "";
    return say(t.spend ? `In ${span}${where}: ${cash(t.spend)} spent, ${count(t.conversions, currency)} conversions, ${result(t)} ${name}${profit}.` : `Nothing was spent${where} in ${span}.`);
  }

  return {
    understood: false,
    campaigns: [],
    text: `I did not understand that. I can say why something changed, where money is lost, what deserves more budget, which ads are worn out, and how much was spent. Or ask about a campaign by its name.`,
  };
}

