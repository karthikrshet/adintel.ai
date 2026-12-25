import { describe, expect, it } from "vitest";
import { scoreCauses, scoreMoney, scoreSureness } from "@/lab/score";

/** The lines below are what the README promises, with some room. The exact numbers come from `npm run lab`. */
describe("on accounts of which the truth is known", () => {
  it("names the right cause, and rarely gives a false alarm", () => {
    const share = Object.fromEntries(scoreCauses(300, 77).map((s) => [s.trouble, { right: s.right / s.runs, wrong: s.wrong / s.runs }]));
    expect(share.nothing!.right).toBeGreaterThan(0.94);
    for (const trouble of ["ad-worn", "ad-changed", "stopped", "price", "basket"]) expect(share[trouble]!.right).toBeGreaterThan(0.88);
    expect(share.page!.right).toBeGreaterThan(0.5);
    for (const s of Object.values(share)) expect(s.wrong).toBeLessThan(0.1);
  });
  it("is right at least as often as it says", () => {
    for (const g of scoreSureness(3000, 5)) expect(g.right).toBeGreaterThan(g.claimed - 0.03);
  });
  it("earns more than doing nothing and more than the old rules", () => {
    const [nothing, old, now] = scoreMoney(40, 9).scores;
    expect(now!.profit).toBeGreaterThan(nothing!.profit);
    expect(now!.profit).toBeGreaterThan(old!.profit);
  });
});
