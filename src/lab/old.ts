/**
 * The rules of version 0.1, copied and not improved, to compare with. They looked at the totals of
 * 30 days and never at a change, so there was nothing they could have found a cause with.
 */
import { rates } from "../engine/totals";
import type { Totals } from "../engine/types";

/** What 0.1 gave as the reason. */
export function oldReason(total: Totals): "ad-worn" | "nothing" {
  const { roas, ctr } = rates(total);
  const click = (ctr ?? 0) * 100;
  if (roas && roas < 1.5) return "ad-worn"; // “…consistent with creative fatigue at an implied frequency near 6.1”
  if ((roas ?? 0) >= 3.5) return "nothing";
  return click < 2 && total.spend > 0 ? "ad-worn" : "nothing";
}

/** What 0.1 did with the budget, compared with the average ROAS of the account. */
export function oldStep(total: Totals, average: number): number {
  const roas = rates(total).roas ?? 0;
  if (roas >= average * 1.3 && roas >= 3) return 0.2;
  if (roas > 0 && roas < average * 0.5) return -1;
  if (roas > 0 && roas < average * 0.85) return -0.15;
  return 0;
}

/** The profit in a month that 0.1 promised for it. `total` already was a month. */
export function oldPromise(total: Totals, average: number): number {
  const roas = rates(total).roas ?? 0;
  const step = oldStep(total, average);
  if (step > 0) return total.spend * step * (roas - 1) * 30;
  return total.spend * -step * 30;
}
