/**
 * Why did the result change?
 *
 *   revenue per rupee = 1000 / price of 1000 views × click rate × conversion rate × basket
 *
 * This is no model, it is how the numbers are defined. So a change can be split into its four
 * causes, and the parts add up to the whole, to the paisa. Whether a part is more than chance is a
 * second question, and it is always asked.
 */
import type { DayTotals } from "./totals";
import { add, rates } from "./totals";
import { compare, poissonCdf, scatter, shape, type Point } from "./stats";
import { sayDay } from "./days";
import { count, list, money, percent, plural, times } from "./say";
import { LINKS, type Day, type Link, type Settings, type Totals } from "./types";

export type Goal = Settings["goal"];

export interface Part {
  link: Link | "mix";
  /** The value before and after: ₹ for 1000 views, a share, or ₹ for one basket. */
  before: number | null;
  after: number | null;
  /** How much of the change of the result comes from here, in the unit of the result. */
  effect: number;
  /** More than chance, at 1 in 100. */
  moved: boolean;
  /** If it moved: its usual value, and its value since then. Not all of the week has to be broken. */
  seen?: { before: number; after: number } | null;
}

export type Cause = "stopped" | "page" | "ad-worn" | "ad-changed" | "price" | "basket";

export interface Diagnosis {
  goal: Goal;
  before: number | null;
  after: number | null;
  verdict: "worse" | "better" | "steady" | "thin" | "stopped";
  parts: Part[];
  cause: Cause | null;
  /** The first day of the change, if it came from one day to the next. */
  since: Day | null;
  what: string;
  why: string;
  action: string;
}

const POINTS: Record<Link, (d: DayTotals) => Point> = {
  price: (d) => ({ count: d.spend, of: d.impressions / 1000 }),
  ad: (d) => ({ count: d.clicks, of: d.impressions }),
  page: (d) => ({ count: d.conversions, of: d.clicks }),
  basket: (d) => ({ count: d.revenue, of: d.conversions }),
};
const isMoney = (link: Link) => link === "price" || link === "basket";
/** A higher price is worse. Everything else is better if it is higher. */
const sign = (link: Link) => (link === "price" ? -1 : 1);
export const linksOf = (goal: Goal): Link[] => LINKS.filter((link) => goal === "roas" || link !== "basket");

export const valueOf = (t: Totals, link: Link): number | null => {
  const r = rates(t);
  return { price: r.cpm, ad: r.ctr, page: r.cvr, basket: r.aov }[link];
};
export const resultOf = (t: Totals, goal: Goal): number | null => rates(t)[goal === "roas" ? "roas" : "cpa"];

export function sayResult(value: number | null, goal: Goal, currency: string): string {
  return goal === "roas" ? times(value) : money(value, currency);
}

export function sayLink(value: number | null, link: Link, currency: string): string {
  if (link === "price" || link === "basket") return money(value, currency);
  return percent(value, value !== null && value < 0.01 ? 2 : 1);
}

/** Between a and b, so that `mean × ln(a / b)` is exactly `a − b`. */
export const logMean = (a: number, b: number): number =>
  Math.abs(a - b) < 1e-12 * Math.max(a, b) ? a : (a - b) / Math.log(a / b);

/**
 * Conversions that simply end while people go on clicking. That is nearly always a broken page or a
 * broken pixel, and the most expensive thing to miss. It has to be found within a day or two.
 */
export function findStop(days: DayTotals[]): { since: Day; expected: number; got: number } | null {
  const last = days.slice(-28);
  let found = null;
  for (let k = 1; k <= Math.min(10, last.length - 5); k++) {
    const [before, after] = [last.slice(0, -k), last.slice(-k)];
    const [b, a] = [add(before), add(after)];
    if (b.conversions < 8 || !(b.clicks > 0)) continue;
    const expected = (a.clicks * b.conversions) / b.clicks;
    const { size } = scatter([before.map(POINTS.page)], false);
    if (a.conversions <= 0.15 * expected && poissonCdf(a.conversions / size, expected / size) < 0.001)
      found = { since: after[0]!.day, expected, got: a.conversions };
  }
  return found;
}

const total = (points: Point[], key: keyof Point) => points.reduce((s, p) => s + p[key], 0);

/**
 * Looks for the day that separates "usual" from "now" best. Many looks find something by chance more
 * often than one. How often is measured in the lab: about 3 in 100 healthy campaigns get an alarm.
 */
function scan(days: DayTotals[], link: Link, window: number) {
  let found = null;
  for (let k = 3; k <= 2 * window; k++) {
    const usual = days.slice(-k - 21, -k).map(POINTS[link]);
    if (usual.length < 7) break;
    const now = days.slice(-k).map(POINTS[link]);
    const test = compare(usual, now, isMoney(link));
    // One order of a different size is no trend. Clicks and views are there in large numbers.
    if (!test || (link === "basket" && Math.min(total(usual, "of"), total(now, "of")) < 8)) continue;
    const strength = Math.abs(test.z) / test.limit;
    if (!found || strength > found.strength) {
      const rate = (points: Point[]) => total(points, "count") / total(points, "of");
      found = { strength, change: test.change, before: rate(usual), after: rate(now) };
    }
  }
  return found;
}

const NAMES: Record<Link, string> = {
  price: "the price of the ads",
  ad: "the ad itself",
  page: "what happens after the click",
  basket: "the size of the baskets",
};

export const ACTIONS: Record<Cause, string> = {
  stopped: "Open the page on a phone and buy something as a test. If that works, check the pixel or the conversion tag. Leave the budget alone until this is clear: the ad platform is learning from wrong numbers.",
  page: "Look at what changed on the page: speed, price, stock, form, payment. The ad still brings the clicks, so a new ad will not help.",
  "ad-worn": "Bring a new ad with a new idea, and let it run next to the old one. A new colour for the same picture does not help.",
  "ad-changed": "Look at what was changed in the campaign on that day: the ad, the audience, or the placements. Undo it if you can.",
  price: "Do not touch the ad or the page, they work as before. Try a wider audience or more placements, or accept the price for some days.",
  basket: "People still buy, but for less. Look at discounts, stock of the expensive products, and at what the ad promises.",
};

export interface Context {
  goal: Goal;
  currency: string;
  window: number;
}

/** `days` has to be without holes. The last `window` days are compared with the ones before. */
export function diagnose(days: DayTotals[], { goal, currency, window }: Context): Diagnosis {
  const after = days.slice(-window);
  const before = days.slice(-2 * window, -window);
  const [a, b] = [add(after), add(before)];
  const result: Diagnosis = {
    goal,
    before: resultOf(b, goal),
    after: resultOf(a, goal),
    verdict: "thin",
    parts: [],
    cause: null,
    since: null,
    what: "",
    why: "",
    action: "",
  };
  const say = (value: number | null) => sayResult(value, goal, currency);
  const name = goal === "roas" ? "ROAS" : "Cost per conversion";

  const tests = linksOf(goal).map((link) => ({
    link,
    before: valueOf(b, link),
    after: valueOf(a, link),
    test: compare(before.map(POINTS[link]), after.map(POINTS[link]), isMoney(link)),
    seen: scan(days, link, window),
  }));
  const found = (seen: (typeof tests)[number]["seen"]) => {
    const moved = seen !== null && seen.strength >= 1 && Math.abs(seen.change) >= 0.1;
    return { moved, seen: moved ? { before: seen.before, after: seen.after } : null };
  };
  const whole = result.before && result.after ? result.after - result.before : null;
  const gain = tests.reduce((s, t) => s + (t.test ? sign(t.link) * t.test.change : 0), 0);
  const unit = whole === null ? 0 : (goal === "roas" ? 1 : -1) * logMean(result.after!, result.before!);
  const complete = whole !== null && tests.every((t) => t.test);
  result.parts = tests.map(({ link, before, after, test, seen }) => ({
    link,
    before,
    after,
    effect: complete ? unit * sign(link) * test!.change : 0,
    ...found(seen),
  }));

  const stop = findStop(days);
  if (stop) {
    const got = stop.got > 0 ? `only ${plural(Math.round(stop.got), "conversion")}` : "not a single conversion";
    result.verdict = "stopped";
    result.cause = "stopped";
    result.since = stop.since;
    result.what = `Conversions stopped on ${sayDay(stop.since)}`;
    result.why = `People click as before. About ${Math.round(stop.expected)} conversions should have come since then, but there was ${got}. Chance does not do that.`;
    result.action = ACTIONS.stopped;
    return result;
  }

  const effect = (t: (typeof tests)[number]) => sign(t.link) * (t.seen?.change ?? 0);
  const moved = tests.filter((_, i) => result.parts[i]!.moved).sort((x, y) => effect(x) - effect(y));
  const harm = moved.filter((t) => effect(t) < 0);
  const help = moved.filter((t) => effect(t) > 0).reverse();

  const error = Math.sqrt(tests.reduce((s, t) => s + (t.test?.error ?? 0) ** 2, 0));
  const enough = complete && a.conversions >= 5 && b.conversions >= 5;
  if (enough) {
    const real = Math.abs(gain) >= 0.1 && Math.abs(gain) >= 2 * error;
    result.verdict = real ? (gain < 0 ? "worse" : "better") : "steady";
    const moved = `${name} went from ${say(result.before)} to ${say(result.after)}`;
    if (!real) {
      const flat = Math.abs(gain) < 0.05;
      result.what = flat ? `${name} is steady at ${say(result.after)}` : moved;
      result.why = flat
        ? "Nothing here changed by more than usual."
        : `With ${count(b.conversions)} and ${count(a.conversions)} conversions, chance alone often makes such a difference.`;
      result.action = "Nothing to do.";
    } else {
      result.what = moved;
      result.why = "Several small changes add up. None of them stands out.";
      result.action = gain < 0 ? "Watch it for some more days before you change anything." : "Nothing to do. Enjoy it.";
    }
  } else {
    const n = Math.round(a.conversions + b.conversions);
    result.what = n ? `${plural(n, "conversion")} in ${2 * window} days` : `No conversions in ${2 * window} days`;
    result.why = "That is too little to compare two periods. Any number here would be a guess.";
    result.action = "Give it more time, or compare longer periods.";
  }

  const worst = harm[0];
  if (worst) {
    const { link } = worst;
    // Three weeks show better than two whether something broke, or slowly wore out.
    const points = days.slice(-Math.max(21, 2 * window)).filter((d) => POINTS[link](d).of > 0);
    const form = shape(points.map(POINTS[link]));
    result.cause = link === "ad" ? (form.kind === "step" ? "ad-changed" : "ad-worn") : link;
    if (form.kind === "step") result.since = points[form.at]!.day;
    const part = result.parts.find((p) => p.link === link)!;
    const from = sayLink(worst.seen!.before, link, currency);
    const to = sayLink(worst.seen!.after, link, currency);
    const sentence = {
      price: `1,000 views cost ${to} instead of ${from}`,
      ad: `${to} of the people who see the ad click on it, before it was ${from}`,
      page: `${to} of the clicks become a conversion, before it was ${from}`,
      basket: `one conversion brings ${to} instead of ${from}`,
    }[link];
    const step = form.kind === "step";
    const when = step ? " It came from one day to the next." : form.kind === "slide" ? " It gets worse bit by bit." : "";
    const share = result.verdict === "worse" && whole ? Math.min(1, part.effect / whole) : 0;
    const role =
      share > 0.55
        ? `Most of it comes from ${NAMES[link]}`
        : share > 0
          ? `The biggest part comes from ${NAMES[link]}`
          : `Something changed in ${NAMES[link]}`;
    result.why = `${role}: ${step ? `since ${sayDay(result.since!)}, ` : ""}${sentence}.${when}`;
    if (result.verdict !== "worse" && help.length)
      result.why += ` ${list(help.map((t) => NAMES[t.link])).replace(/^t/, "T")} made up for it so far.`;
    result.action = ACTIONS[result.cause];

    if (result.cause === "ad-worn") {
      const often = (part: DayTotals[]) => {
        const known = part.filter((d) => d.reach);
        return known.length ? add(known).impressions / known.reduce((s, d) => s + d.reach!, 0) : null;
      };
      const [f0, f1] = [often(before), often(after)];
      if (f0 && f1 && f1 > 1.1 * f0)
        result.why += ` The same people see it more often: ${f1.toFixed(1)} times a day instead of ${f0.toFixed(1)}. It is worn out.`;
      else if (!f1) result.why += " That is how a worn out ad looks. A report with “Reach” would prove it.";
    }
  } else if (result.verdict === "better" && help.length) {
    const best = help[0]!;
    result.why = `It comes from ${NAMES[best.link]}: ${sayLink(best.seen!.before, best.link, currency)} before, ${sayLink(best.seen!.after, best.link, currency)} now.`;
    result.action = "Find out what was changed, and do it again elsewhere.";
  }
  return result;
}

export interface AccountPart extends Part {
  /** The campaign from which most of this part comes. */
  mainly: string | null;
}

/**
 * The same for the whole account. Here is a fifth cause: money that moved between campaigns. An
 * account can get worse although every single campaign got better.
 */
export function split(
  campaigns: { name: string; before: Totals; after: Totals }[],
  goal: Goal,
): { before: number | null; after: number | null; parts: AccountPart[] } {
  const [b, a] = [add(campaigns.map((c) => c.before)), add(campaigns.map((c) => c.after))];
  const gain = (t: Totals) => (goal === "roas" ? t.revenue : t.conversions);
  const links = linksOf(goal);
  const effects = new Map<Link | "mix", { sum: number; by: Map<string, number> }>(
    [...links, "mix" as const].map((link) => [link, { sum: 0, by: new Map() }]),
  );
  const give = (link: Link | "mix", name: string, value: number) => {
    const entry = effects.get(link)!;
    entry.sum += value;
    entry.by.set(name, (entry.by.get(name) ?? 0) + value);
  };
  // A report without clicks, for example, has conversions out of nothing. That cannot be split up.
  const unclear = (c: (typeof campaigns)[number]) =>
    gain(c.before) > 0 && gain(c.after) > 0 && links.some((l) => !(valueOf(c.before, l)! > 0 && valueOf(c.after, l)! > 0));
  const dark = campaigns.filter(unclear).reduce((s, c) => s + c.after.spend, 0);
  const possible = b.spend > 0 && a.spend > 0 && gain(b) > 0 && gain(a) > 0 && dark <= 0.1 * a.spend;
  if (possible)
    for (const c of campaigns) {
      const [g0, g1] = [gain(c.before) / b.spend, gain(c.after) / a.spend];
      if (!(c.before.spend > 0 && c.after.spend > 0)) give("mix", c.name, g1 - g0);
      else if (!(g0 > 0 && g1 > 0) || unclear(c)) give("page", c.name, g1 - g0);
      else {
        const weight = logMean(g1, g0);
        give("mix", c.name, weight * Math.log(c.after.spend / a.spend / (c.before.spend / b.spend)));
        for (const link of links)
          give(link, c.name, weight * sign(link) * Math.log(valueOf(c.after, link)! / valueOf(c.before, link)!));
      }
    }
  const [r0, r1] = [resultOf(b, goal), resultOf(a, goal)];
  const unit = goal === "roas" ? 1 : -(r0 ?? 0) * (r1 ?? 0);
  return {
    before: r0,
    after: r1,
    parts: possible
      ? [...effects].map(([link, { sum, by }]) => {
          const main = [...by].sort((x, y) => (y[1] - x[1]) * Math.sign(sum))[0];
          return {
            link,
            before: link === "mix" ? null : valueOf(b, link),
            after: link === "mix" ? null : valueOf(a, link),
            effect: unit * sum,
            moved: Math.abs(sum) >= 0.05 * (gain(b) / b.spend),
            mainly: main && Math.abs(main[1]) >= 0.4 * Math.abs(sum) ? main[0] : null,
          };
        })
      : [],
  };
}
