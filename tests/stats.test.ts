import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, length, readDay } from "@/engine/days";
import { compare, gammaCdf, gammaQuantile, logGamma, poissonCdf, random, shape, threshold } from "@/engine/stats";
import { change, count, list, money, sure } from "@/engine/say";

describe("distributions, compared with published values", () => {
  it("gamma function", () => {
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
  });
  it("gamma distribution: the 5% points of chi-squared", () => {
    // Chi-squared with k degrees of freedom is a gamma distribution with shape k/2 and scale 2.
    for (const [k, x] of [[1, 3.841459], [4, 9.487729], [10, 18.307038], [30, 43.772972]] as const)
      expect(gammaCdf(k / 2, x / 2)).toBeCloseTo(0.95, 6);
  });
  it("Poisson", () => {
    expect(poissonCdf(0, 3)).toBeCloseTo(Math.exp(-3), 10);
    expect(poissonCdf(2, 3)).toBeCloseTo(0.4231900811, 8);
  });
  it("quantile and distribution are the reverse of each other", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.3, max: 5000, noNaN: true }), fc.double({ min: 0.001, max: 0.999, noNaN: true }), (a, p) => {
        expect(gammaCdf(a, gammaQuantile(a, p))).toBeCloseTo(p, 6);
      }),
    );
  });
  it("the threshold is higher with fewer days", () => {
    expect(threshold(6)).toBeGreaterThan(threshold(20));
    expect(threshold(1e9)).toBeCloseTo(2.576, 3);
  });
});

describe("changes", () => {
  const flat = (rate: number, n = 14, of = 10_000) => Array.from({ length: n }, () => ({ count: rate * of, of }));
  it("sees a clear change, and nothing in nothing", () => {
    const test = compare(flat(0.02, 7), flat(0.012, 7))!;
    expect(test.change).toBeCloseTo(Math.log(0.6), 10);
    expect(Math.abs(test.z)).toBeGreaterThan(test.limit);
    expect(compare(flat(0.02, 7), flat(0.02, 7))!.z).toBe(0);
    expect(compare([], flat(0.02, 7))).toBeNull();
  });
  it("tells a break from a slow slide, and finds the day", () => {
    expect(shape([...flat(0.02, 12), ...flat(0.01, 5)])).toEqual({ kind: "step", at: 12 });
    expect(shape(Array.from({ length: 21 }, (_, i) => ({ count: 200 * 0.95 ** i, of: 10_000 }))).kind).toBe("slide");
    expect(shape(flat(0.02, 5)).kind).toBe("unclear");
  });
  it("random numbers have the mean that they should have", () => {
    const r = random(3);
    for (const mean of [0.4, 7, 300]) {
      const n = 4000;
      let sum = 0;
      for (let i = 0; i < n; i++) sum += r.poisson(mean);
      expect(sum / n).toBeGreaterThan(mean - (5 * Math.sqrt(mean)) / Math.sqrt(n));
      expect(sum / n).toBeLessThan(mean + (5 * Math.sqrt(mean)) / Math.sqrt(n));
    }
  });
});

describe("days", () => {
  it.each([
    ["2026-12-24", "2026-12-24"],
    ["20261224", "2026-12-24"],
    ["2026-12-24 00:00:00", "2026-12-24"],
    ["Dec 24, 2026", "2026-12-24"],
    ["24 December 2026", "2026-12-24"],
    ["Thu, Dec 24, 2026", "2026-12-24"],
    ["24.12.2026", "2026-12-24"],
    ["24/12/26", "2026-12-24"],
    ["31/02/2026", null],
    ["yesterday", null],
    ["", null],
  ])("reads %s", (text, day) => expect(readDay(text, false)).toBe(day));
  it("knows that 03/04 is two days", () => {
    expect(readDay("03/04/2026", true)).toBe("2026-03-04");
    expect(readDay("03/04/2026", false)).toBe("2026-04-03");
  });
  it("counts over the end of a year and through February", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(length("2028-02-28", "2028-03-01")).toBe(3);
  });
});

describe("numbers for people", () => {
  it("writes money as people in that country do", () => {
    expect(money(1234567, "INR")).toBe("₹12,34,567");
    expect(money(1234567, "USD")).toBe("$1,234,567");
    expect(money(3.5, "USD")).toBe("$3.50");
    expect(money(null, "USD")).toBe("–");
    expect(money(-0.001, "USD")).not.toContain("-");
    expect(count(1234567, "INR")).toBe("12,34,567");
  });
  it("never claims to be certain", () => {
    expect(sure(1)).toBe("over 99%");
    expect(change(-0.123)).toBe("−12%");
    expect(change(0)).toBe("0%");
    expect(list(["a", "b", "c"])).toBe("a, b and c");
  });
});
