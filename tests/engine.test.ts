import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addDays, analyse, ask, brief, DEFAULTS, planBudget, readCopy, sample, SAMPLE_SETTINGS, sayLink, split, STORIES, toMarkdown,
  type CampaignInfo, type Row, type Settings,
} from "@/engine";
import { believe, costsMore, decide, plan } from "@/engine/decide";
import { diagnose, findStop } from "@/engine/diagnose";
import { byCampaign, byDay, rates, type DayTotals } from "@/engine/totals";
import { random } from "@/engine/stats";
import { simulate, type Truth } from "@/lab/simulate";

const row = (over: Partial<Row>): Row => ({
  platform: "META", campaign: "A", adset: "", ad: "", from: "2026-12-01", to: "2026-12-01",
  spend: 100, impressions: 10000, clicks: 200, conversions: 10, revenue: 300, reach: null, ...over,
});
const days = (n: number, of: (i: number) => Partial<DayTotals>): DayTotals[] =>
  Array.from({ length: n }, (_, i) => ({
    day: addDays("2026-11-01", i), spend: 100, impressions: 10000, clicks: 200, conversions: 10, revenue: 300, reach: null, ...of(i),
  }));
const context = { goal: "roas" as const, currency: "USD", window: 7 };
const total = fc.record({
  spend: fc.double({ min: 1, max: 1e5, noNaN: true }),
  impressions: fc.integer({ min: 1000, max: 1e7 }),
  clicks: fc.integer({ min: 1, max: 1e5 }),
  conversions: fc.integer({ min: 1, max: 1e4 }),
  revenue: fc.double({ min: 1, max: 1e6, noNaN: true }),
});

describe("totals", () => {
  it("does not know a cost per conversion without conversions", () => {
    expect(rates(row({ conversions: 0 })).cpa).toBeNull();
    expect(rates(row({ spend: 0 })).roas).toBeNull();
  });
  it("does not count money twice if a report by campaign and one by ad are both there", () => {
    const rows = [row({}), row({ adset: "s", ad: "1", spend: 60 }), row({ adset: "s", ad: "2", spend: 40 })];
    expect(byCampaign(rows)).toHaveLength(1);
    expect(byCampaign(rows)[0]!.spend).toBe(100);
    expect(byCampaign(rows.slice(1))[0]!.spend).toBe(100);
  });
  it("shows days without delivery as zero", () => {
    const list = byDay([row({}), row({ from: "2026-12-03", to: "2026-12-03" })], "2026-12-01", "2026-12-04");
    expect(list.map((d) => d.spend)).toEqual([100, 0, 100, 0]);
  });
});

describe("the parts of a change", () => {
  it("add up to the whole change, for one campaign", async () => {
    await fc.assert(
      fc.property(total, total, fc.constantFrom("roas" as const, "cpa" as const), (b, a, goal) => {
        const list = [...days(7, () => b), ...days(7, () => a)];
        const d = diagnose(list, { ...context, goal });
        const whole = d.after! - d.before!;
        if (d.verdict !== "stopped")
          expect(d.parts.reduce((s, p) => s + p.effect, 0)).toBeCloseTo(whole, 6 - Math.ceil(Math.log10(Math.abs(d.after!) + Math.abs(d.before!) + 1)));
      }),
    );
  });
  it("add up to the whole change, for an account, also if campaigns start and end", async () => {
    const zero = { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 };
    const maybe = fc.oneof({ arbitrary: total, weight: 5 }, { arbitrary: fc.constant(zero), weight: 1 });
    await fc.assert(
      fc.property(fc.array(fc.tuple(maybe, maybe), { minLength: 1, maxLength: 8 }), fc.constantFrom("roas" as const, "cpa" as const), (list, goal) => {
        const s = split(list.map(([before, after], i) => ({ name: `${i}`, before, after })), goal);
        if (!s.parts.length) return;
        const [sum, whole] = [s.parts.reduce((t, p) => t + p.effect, 0), s.after! - s.before!];
        expect(Math.abs(sum - whole)).toBeLessThan(1e-6 * (s.after! + s.before!));
      }),
    );
  });
  it("sees that money moved, although no campaign changed", () => {
    const good = { spend: 100, impressions: 1000, clicks: 100, conversions: 10, revenue: 500 };
    const bad = { ...good, revenue: 100 };
    const more = (t: typeof good, k: number) => Object.fromEntries(Object.entries(t).map(([key, v]) => [key, v * k])) as typeof good;
    const s = split([{ name: "good", before: more(good, 3), after: good }, { name: "bad", before: bad, after: more(bad, 3) }], "roas");
    const mix = s.parts.find((p) => p.link === "mix")!;
    expect(mix.effect).toBeCloseTo(s.after! - s.before!, 10);
    expect(mix.effect).toBeLessThan(-1);
  });
});

describe("causes", () => {
  it("names the page, and the day on which it broke", () => {
    const d = diagnose(days(28, (i) => (i >= 23 ? { conversions: 4, revenue: 120 } : {})), context);
    expect(d).toMatchObject({ cause: "page", since: "2026-11-24", verdict: "worse" });
    expect(d.why).toContain("5.0%");
  });
  it("shows the same numbers in the chain as in the sentence", () => {
    const { rows, campaigns } = sample("2026-12-24");
    for (const { diagnosis: d } of analyse(rows, campaigns, SAMPLE_SETTINGS)!.campaigns) {
      const link = d?.cause === "ad-worn" || d?.cause === "ad-changed" ? "ad" : d?.cause;
      if (!d || !link || link === "stopped") continue;
      const { seen } = d.parts.find((p) => p.link === link)!;
      expect(d.why).toContain(sayLink(seen!.before, link, "USD"));
      expect(d.why).toContain(sayLink(seen!.after, link, "USD"));
    }
  });
  it("notices within two days that conversions stopped", () => {
    const list = days(28, (i) => (i >= 27 ? { conversions: 0, revenue: 0 } : {}));
    expect(findStop(list)).toMatchObject({ since: "2026-11-28", got: 0 });
    expect(diagnose(list, context).verdict).toBe("stopped");
    expect(findStop(days(28, (i) => (i >= 27 ? { conversions: 0, clicks: 10 } : {})))).toBeNull();
  });
  it("tells a worn out ad from a changed one, and uses reach as proof", () => {
    const worn = diagnose(days(28, (i) => ({ clicks: Math.round(200 * 0.95 ** Math.max(0, i - 8)), reach: Math.round(9000 * 0.97 ** i) })), context);
    expect(worn.cause).toBe("ad-worn");
    expect(worn.why).toContain("The same people see it more often");
    expect(diagnose(days(28, (i) => (i >= 22 ? { clicks: 110 } : {})), context).cause).toBe("ad-changed");
  });
  it("does not make a story out of a few conversions", () => {
    const d = diagnose(days(14, (i) => ({ conversions: i === 3 || i === 12 ? 1 : 0, revenue: 30 })), context);
    expect(d).toMatchObject({ verdict: "thin", cause: null });
  });
  it("does not blame chance", () => {
    const wobble = [9, 12, 10, 8, 11, 10, 10, 8, 9, 12, 9, 10, 7, 9, 10, 11, 9, 10, 8, 10, 12, 9, 7, 10, 9, 8, 10, 9];
    const d = diagnose(days(28, (i) => ({ conversions: wobble[i], revenue: wobble[i]! * 30 })), context);
    expect(d).toMatchObject({ verdict: "steady", cause: null });
  });
});

describe("decisions", () => {
  const settings: Settings = { ...DEFAULTS, margin: 1 };
  const info: CampaignInfo = { platform: "META", campaign: "A", status: "ACTIVE", dailyBudget: null };
  const usual = { spend: 5000, impressions: 5e5, clicks: 1e4, conversions: 500, revenue: 15000 };
  const say = (list: DayTotals[], over: Partial<Parameters<typeof decide>[0]> = {}) =>
    decide({ days: list, info, diagnosis: diagnose(list, context), usual, settings, goal: "roas", ...over })!;

  it("stops what surely loses money, and says how much that is worth", () => {
    const d = say(days(28, () => ({ revenue: 50 })));
    expect(d.kind).toBe("stop");
    // It loses 50 a day, so 350 a week. 0.1 did not use a week but the total of a month, times 30.
    expect(d.impact!.low).toBeGreaterThan(200);
    expect(d.impact!.high).toBeLessThan(500);
  });
  it("never stops a campaign that earns well", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000 }), (seed) => {
        const t: Truth = { cpm: 10, ctr: 0.02, cvr: 0.05, aov: 40, daily: 100, noise: 0.08, trouble: "nothing", left: 1, start: 99, often: 1.2 };
        const d = say(simulate(random(seed), t, "2026-11-01", 28));
        expect(["more", "keep", "fix", "wait"]).toContain(d.kind);
      }),
      { numRuns: 200 },
    );
  });
  it("does not give more to a campaign that cannot spend what it has", () => {
    const list = days(28, () => ({ revenue: 600 }));
    expect(say(list).kind).toBe("more");
    expect(say(list, { info: { ...info, dailyBudget: 105 } }).kind).toBe("more");
    expect(say(list, { info: { ...info, dailyBudget: 400 } }).kind).toBe("keep");
  });
  it("knows that the next rupee brings less than the average one", () => {
    const list = days(28, () => ({ conversions: 40, revenue: 120 }));
    expect(say(list, { settings: { ...settings, target: 1.05 } }).kind).toBe("keep");
  });
  it("puts tracking before everything else", () => {
    const list = days(28, (i) => (i >= 25 ? { conversions: 0, revenue: 0 } : {}));
    expect(say(list)).toMatchObject({ kind: "fix", step: 0 });
  });
  it("says how long to wait, instead of guessing", () => {
    const d = say(days(5, () => ({ conversions: 1, revenue: 30, spend: 18 })));
    expect(d.kind).toBe("wait");
    expect(d.title).toMatch(/Wait about \d+ more days|Wait one more day/);
  });
  it("says nothing about campaigns that do not run", () => {
    expect(say(days(28, () => ({ spend: 0 })))).toBeNull();
    expect(say(days(28, () => ({})), { info: { ...info, status: "PAUSED" } })).toBeNull();
  });
  it("without revenue, needs a target or compares with the account", () => {
    const list = days(28, () => ({ revenue: 0, conversions: 5 }));
    const none = { ...usual, revenue: 0 };
    expect(say(list, { goal: "cpa", usual: none })).toMatchObject({ kind: "less", impact: null });
    expect(say(list, { goal: "cpa", usual: none, settings: { ...settings, goal: "cpa", target: 40 } }).kind).toBe("more");
  });
  it("is surer with more data", () => {
    const less = believe(days(4, () => ({ conversions: 2 })), usual, 1);
    const more = believe(days(28, () => ({ conversions: 2 })), usual, 1);
    expect(costsMore(more, 20)).toBeGreaterThan(costsMore(less, 20));
  });
});

describe("the budget plan", () => {
  const campaigns = [1, 2, 4].map((revenue, i) => ({
    id: `${i}`, daily: 100, low: 80, high: 120,
    belief: believe(days(28, () => ({ revenue: revenue * 100 })), { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 }, 1),
  }));
  it("moves money to where it brings more, and keeps the sum", () => {
    const p = plan(campaigns, 300, DEFAULTS);
    expect(p.total).toBeCloseTo(300, 6);
    expect(p.lines[2]!.next).toBeGreaterThan(p.lines[0]!.next);
    expect(p.perWeek).toBeGreaterThan(0);
    for (const line of p.lines) {
      expect(line.next).toBeGreaterThanOrEqual(80 - 1e-9);
      expect(line.next).toBeLessThanOrEqual(120 + 1e-9);
    }
  });
  it("does not go beyond the limits", () => {
    const p = plan(campaigns.map((c, i) => ({ ...c, ...(i === 0 && { low: 100, high: 100 }) })), 1000, DEFAULTS);
    expect(p.lines.map((l) => Math.round(l.next))).toEqual([100, 120, 120]);
  });
  it("says the same as the advice", () => {
    const { rows, campaigns: infos } = sample("2026-12-24");
    const a = analyse(rows, infos, SAMPLE_SETTINGS)!;
    const p = planBudget(a, 1);
    const of = (name: string) => p.lines.find((l) => l.id.includes(name))!;
    expect(of("Broad test")).toMatchObject({ next: 0, why: "stop" });
    expect(of("Our own name").next).toBeLessThanOrEqual(of("Our own name").now);
    expect(of("Linen shirts")).toMatchObject({ next: of("Linen shirts").now, why: "repair" });
    expect(of("Visitors").next).toBeCloseTo(1.2 * of("Visitors").now, 6);
    expect(p.perWeek).toBeGreaterThan(0);
  });
});

describe("the sample shop", () => {
  const { rows, campaigns } = sample("2026-12-24");
  const a = analyse(rows, campaigns, SAMPLE_SETTINGS)!;
  it.each(STORIES.map((s) => [s.name, s.expect]))("%s: %s", (name, expected) => {
    const c = a.campaigns.find((x) => x.campaign === name)!;
    expect([c.diagnosis!.cause ?? "nothing", c.decision!.kind]).toContain(expected);
    if (["nothing", "stop", "more", "keep", "wait"].includes(expected)) expect(c.diagnosis!.cause).toBeNull();
  });
  it("finds the worn out film and the ad that sells", () => {
    expect(a.ads.find((x) => x.ad.startsWith("Beach"))).toMatchObject({ verdict: "loser", worn: { from: expect.any(Number) } });
    expect(a.ads.find((x) => x.ad.startsWith("Founder"))!.verdict).toBe("winner");
  });
  it("finds the same on any day of the year", () => {
    for (const seed of [2, 3, 5, 8, 13, 21, 34]) {
      const s = sample("2027-03-02", seed);
      const b = analyse(s.rows, s.campaigns, SAMPLE_SETTINGS)!;
      expect(b.campaigns.find((c) => c.campaign.startsWith("Creators"))!.diagnosis!.cause).toBe("stopped");
      expect(b.campaigns.find((c) => c.campaign.startsWith("Linen"))!.diagnosis!.cause).toBe("page");
    }
  });
  it("puts what is urgent first in the brief", () => {
    const b = brief(a);
    expect(b.title).toBe("6 things to do today");
    expect(toMarkdown(b, "Shop")).toContain("| ROAS | 4.08x | −13% |");
    expect(b.todo[0]!.title).toBe("Repair the page");
  });
  it.each([
    ["Why did the result change?", "conversion rate"],
    ["where are we wasting money", "Broad test"],
    ["What should I scale?", "Visitors of the last 14 days"],
    ["which ads are tired?", "Beach film"],
    ["How much did I spend on Google?", "on Google: $8,427"],
    ["compare platforms", "Taboola"],
    ["why is linen shirts worse?", "19 Dec"],
    ["how is the broad test doing", "1.16x"],
    ["campaigns with ROAS below 2", "New colours"],
    ["CPA above 9999", "No campaign has that"],
    ["what should I do today", "Repair the page"],
  ])("answers “%s”", (question, part) => {
    const answer = ask(a, question);
    expect(answer.understood).toBe(true);
    expect(answer.text).toContain(part);
  });
  it("admits that it did not understand", () => expect(ask(a, "tell me a joke").understood).toBe(false));
});

describe("other data", () => {
  it("a file with only totals: compares campaigns, but explains no change", () => {
    const period = { from: "2026-12-01", to: "2026-12-14" };
    const a = analyse([row({ ...period, spend: 1400, revenue: 700, conversions: 40 }), row({ ...period, campaign: "B", spend: 1400, revenue: 9000, conversions: 200 })], [], DEFAULTS)!;
    expect(a.daily).toBe(false);
    expect(a.account).toBeNull();
    expect(a.campaigns.map((c) => [c.campaign, c.decision!.kind])).toEqual([["A", "stop"], ["B", "more"]]);
    // 14 days: 700 lost in two weeks are 350 a week.
    expect(a.campaigns[0]!.decision!.impact!.high).toBeLessThan(500);
    expect(ask(a, "why did it change").text).toContain("only totals");
  });
  it("leaves out the last days if asked to", () => {
    const rows = Array.from({ length: 20 }, (_, i) => row({ from: addDays("2026-12-01", i), to: addDays("2026-12-01", i) }));
    expect(analyse(rows, [], { ...DEFAULTS, skipDays: 2 })!.to).toBe("2026-12-18");
  });
  it("sees when the auction got more expensive for everybody", () => {
    const rows = ["A", "B", "C", "D"].flatMap((campaign) =>
      Array.from({ length: 28 }, (_, i) => row({ campaign, from: addDays("2026-11-01", i), to: addDays("2026-11-01", i), impressions: i >= 21 ? 6000 : 10000, clicks: i >= 21 ? 120 : 200, conversions: i >= 21 ? 6 : 10 })),
    );
    expect(analyse(rows, [], DEFAULTS)!.notes.join()).toContain("4 of 4 campaigns on Meta");
  });
  it("never shows NaN or Infinity, whatever the numbers are", async () => {
    const some = fc.record({
      campaign: fc.constantFrom("A", "B", "C"), ad: fc.constantFrom("", "x", "y"), day: fc.integer({ min: 0, max: 40 }),
      spend: fc.constantFrom(0, 0.01, 5, 1e6), impressions: fc.constantFrom(0, 1, 5000), clicks: fc.constantFrom(0, 1, 90),
      conversions: fc.constantFrom(0, 0.5, 3, 80), revenue: fc.constantFrom(0, 1, 1e5), reach: fc.constantFrom(null, 0, 900),
    });
    await fc.assert(
      fc.property(fc.array(some, { minLength: 1, maxLength: 80 }), fc.constantFrom("roas" as const, "cpa" as const), (list, goal) => {
        const rows = list.map(({ day, ...r }) => row({ ...r, adset: r.ad && "s", from: addDays("2026-11-01", day), to: addDays("2026-11-01", day) }));
        const a = analyse(rows, [], { ...DEFAULTS, goal })!;
        const text = JSON.stringify([a, brief(a), ask(a, "why"), ask(a, "scale")], (_, v) => (typeof v === "number" && !Number.isFinite(v) ? "BROKEN" : v));
        expect(text).not.toMatch(/BROKEN|NaN|Infinity|undefined/);
      }),
      { numRuns: 400 },
    );
  });
  it("is quick enough for a big account", () => {
    const rows = Array.from({ length: 150 }, (_, c) => Array.from({ length: 90 }, (_, i) => row({ campaign: `C${c}`, from: addDays("2026-10-01", i), to: addDays("2026-10-01", i) }))).flat();
    const start = performance.now();
    analyse(rows, [], DEFAULTS);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe("ad copy", () => {
  const titles = (platform: "META" | "GOOGLE" | "TIKTOK", headline: string, text: string) => readCopy({ platform, headline, text }).map((f) => f.title);
  it.each([
    ["Are you overweight?", "Talks about something personal of the reader"],
    ["If you suffer from diabetes, read this", "Talks about something personal of the reader"],
    ["Tired of your debts?", "Talks about something personal of the reader"],
    ["Lose 10 kg in 3 weeks", "Promises a result that nobody can promise"],
    ["Earn ₹5,000 a day from home", "Promises a result that nobody can promise"],
    ["See the before and after pictures", "Before and after"],
  ])("Meta: %s", (text, title) => expect(titles("META", "", text)).toContain(title));
  it("Meta: lets normal sentences through", () => {
    for (const text of ["Are you ready for summer? Shop linen from ₹1,999.", "Your new favourite shirt. See 12 colours.", "Meet other seniors on 5 guided walks. Join us."])
      expect(readCopy({ platform: "META", headline: "Linen for hot days", text }).filter((f) => f.kind === "rule")).toEqual([]);
  });
  it("Google", () => {
    expect(titles("GOOGLE", "Linen Shirts Sale!", "SHIRTS from $20!! Click here")).toEqual(
      expect.arrayContaining(["Exclamation mark in the headline", "Repeated signs or symbols", "“Click here”", "Words in capital letters"]),
    );
    expect(titles("GOOGLE", "Linen shirts made in India, all sizes", "Order today from $20.")).toEqual(["Headline too long"]);
    expect(titles("GOOGLE", "亚麻衬衫亚麻衬衫亚麻衬衫亚麻衬衫", "Order from $20.")).toContain("Headline too long");
    expect(titles("GOOGLE", "Linen shirts", "Free delivery in the UK and EU. Order from $20.")).toEqual([]);
  });
  it("gives advice about everything else", () => {
    expect(titles("TIKTOK", "", "A shirt that is made of linen and that is very nice to wear on warm days in every place that you can think of and more")).toEqual(
      expect.arrayContaining(["Text too long", "No next step", "A very long sentence"]),
    );
  });
});
