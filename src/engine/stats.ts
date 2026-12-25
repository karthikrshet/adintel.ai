/** The few pieces of statistics that the engine needs. Tested against published tables. */

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const y = x - 1;
  let sum = 0.99999999999980993;
  LANCZOS.forEach((c, i) => (sum += c / (y + i + 1)));
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** P(X ≤ x) for a gamma distribution with this shape and a rate of 1. */
export function gammaCdf(shape: number, x: number): number {
  if (x <= 0) return 0;
  if (!Number.isFinite(x)) return 1;
  const front = Math.exp(-x + shape * Math.log(x) - logGamma(shape));
  if (x < shape + 1) {
    let term = 1 / shape;
    let sum = term;
    for (let n = 1; n < 10_000 && term > sum * 1e-15; n++) sum += term *= x / (shape + n);
    return Math.min(1, sum * front);
  }
  let b = x + 1 - shape;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 10_000; i++) {
    const a = -i * (i - shape);
    b += 2;
    d = 1 / (a * d + b || 1e-300);
    c = b + a / c || 1e-300;
    const step = c * d;
    h *= step;
    if (Math.abs(step - 1) < 1e-15) break;
  }
  return Math.max(0, 1 - front * h);
}

/** The x below which a share `p` of a gamma distribution lies. */
export function gammaQuantile(shape: number, p: number): number {
  let low = 0;
  let high = shape + 10 * Math.sqrt(shape) + 10;
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2;
    if (gammaCdf(shape, middle) < p) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** P(X ≤ k) if λ are expected. */
export const poissonCdf = (k: number, expected: number): number =>
  expected <= 0 ? 1 : 1 - gammaCdf(Math.floor(k) + 1, expected);

/**
 * How many standard errors count as "not chance" at 1 in 100, if the noise itself was estimated from
 * a few days. With endless days this is 2.58.
 */
export const threshold = (days: number, z = 2.576): number => z * (1 + (z * z + 1) / (4 * Math.max(2, days)));

export interface Point {
  /** What was counted: clicks, conversions, or money. */
  count: number;
  /** Out of how many: impressions, clicks, or conversions. */
  of: number;
}

const sum = (points: Point[], key: "count" | "of") => points.reduce((s, p) => s + p[key], 0);

/**
 * How much more the days scatter than pure chance would explain. 1 means: like coin tosses.
 * Money is counted in currency, so its scatter has no natural lower end.
 */
export function scatter(groups: Point[][], money: boolean): { size: number; days: number } {
  let squares = 0;
  let days = 0;
  for (const points of groups) {
    const used = points.filter((p) => p.of > 0);
    const rate = sum(used, "count") / sum(used, "of");
    if (used.length < 2 || !(rate > 0)) continue;
    for (const p of used) squares += (p.count - rate * p.of) ** 2 / (rate * p.of);
    days += used.length - 1;
  }
  if (money) return { size: days ? squares / days : 0, days };
  // Few days say little about the scatter, so they are mixed with what is usual.
  return { size: Math.max(1, (squares + 5 * 1.3) / (days + 5)), days: days + 5 };
}

/** The change of a rate between two periods, on a log scale, and how sure it is. */
export function compare(before: Point[], after: Point[], money = false) {
  const [c0, c1] = [sum(before, "count"), sum(after, "count")];
  const [o0, o1] = [sum(before, "of"), sum(after, "of")];
  if (!(c0 > 0 && c1 > 0 && o0 > 0 && o1 > 0)) return null;
  const { size, days } = scatter([before, after], money);
  const change = Math.log(c1 / o1 / (c0 / o0));
  // Three percent of noise stay in any case. Reports are rounded and corrected later.
  const error = Math.sqrt(size * (1 / c0 + 1 / c1) + 0.03 ** 2);
  return { change, error, z: change / error, limit: threshold(days) };
}

export type Shape = { kind: "step"; at: number } | { kind: "slide" } | { kind: "unclear" };

/** Did a rate fall from one day to the next, or bit by bit? `at` is the first day after a step. */
export function shape(points: Point[]): Shape {
  const n = points.length;
  if (n < 8) return { kind: "unclear" };
  const { size } = scatter([points], false);
  const fit = (rate: (i: number) => number) =>
    points.reduce((s, p, i) => {
      const expected = rate(i) * p.of;
      return expected > 0 ? s + p.count * Math.log(expected) - expected : s;
    }, 0);
  const mean = (from: number, to: number) => {
    const part = points.slice(from, to);
    return Math.max(1e-12, sum(part, "count") / Math.max(1e-12, sum(part, "of")));
  };

  let step = { at: 0, score: -Infinity };
  for (let at = 2; at <= n - 2; at++) {
    const [low, high] = [mean(0, at), mean(at, n)];
    const score = fit((i) => (i < at ? low : high));
    if (score > step.score) step = { at, score };
  }

  // An exponential slide, fitted with Newton's method.
  let level = Math.log(mean(0, n));
  let slope = 0;
  for (let round = 0; round < 30; round++) {
    let [g0, g1, h00, h01, h11] = [0, 0, 0, 0, 0];
    points.forEach((p, i) => {
      const x = i - (n - 1) / 2;
      const expected = p.of * Math.exp(level + slope * x);
      g0 += p.count - expected;
      g1 += (p.count - expected) * x;
      h00 += expected;
      h01 += expected * x;
      h11 += expected * x * x;
    });
    const det = h00 * h11 - h01 * h01;
    if (!(det > 0)) break;
    const [d0, d1] = [(h11 * g0 - h01 * g1) / det, (h00 * g1 - h01 * g0) / det];
    level += d0;
    slope += Math.max(-0.5, Math.min(0.5, d1));
    if (Math.abs(d0) + Math.abs(d1) < 1e-9) break;
  }
  const slide = fit((i) => Math.exp(level + slope * (i - (n - 1) / 2)));

  // The step could choose its day, so it has to be better by a little more. `size`: extra scatter.
  const better = (step.score - slide) / Math.max(1, size) - 0.5 * Math.log(n);
  return better > 0 ? { kind: "step", at: step.at } : { kind: "slide" };
}

/** Random numbers that are the same every time, for the lab and the sample account. */
export function random(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const poisson = (mean: number): number => {
    if (mean > 60) return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal()));
    let [k, p] = [0, next()];
    for (const limit = Math.exp(-mean); p > limit; k++) p *= next();
    return k;
  };
  return {
    next,
    normal,
    poisson,
    between: (a: number, b: number) => a + (b - a) * next(),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    /** Around 1, scattering by `sd`. */
    noise: (sd: number) => Math.exp(sd * normal() - (sd * sd) / 2),
  };
}
export type Random = ReturnType<typeof random>;
