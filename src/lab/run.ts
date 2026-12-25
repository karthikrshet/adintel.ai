/** Measures the engine, and writes the numbers for the website and the README. `--check` only compares. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scoreCauses, scoreMoney, scoreSureness, type CauseScore } from "./score";

const file = (name: string) => fileURLToPath(new URL(`../../${name}`, import.meta.url));
const round = (x: number, digits = 3) => Number(x.toFixed(digits));

const causes = scoreCauses(2000).map((c: CauseScore) => ({ trouble: c.trouble, right: round(c.right / c.runs), wrong: round(c.wrong / c.runs), old: round(c.old / c.runs) }));
const money = scoreMoney(300);
const sureness = scoreSureness(20_000).map((g) => ({ from: g.from, n: g.n, claimed: round(g.claimed), right: round(g.right) }));
const results = {
  causes,
  money: { accounts: money.accounts, spent: Math.round(money.spent), promised: Math.round(money.promised), scores: money.scores.map((s) => ({ name: s.name, profit: Math.round(s.profit), goodStopped: round(s.goodStopped), wasted: round(s.wasted) })) },
  sureness,
};
export type Results = typeof results;

const NAMES: Record<string, string> = {
  nothing: "Nothing, only chance", "ad-worn": "The ad wears out", "ad-changed": "Somebody changed the ad or the audience", page: "The page sells less", stopped: "Conversions stop", price: "Views get more expensive", basket: "Baskets get smaller",
};
const pc = (x: number) => `${(100 * x).toFixed(x > 0.995 || x === 0 ? 0 : 1).replace(/\.0$/, "")}%`;
const k = (x: number) => `${Math.round(x / 1000).toLocaleString("en")}k`;
const table = (rows: string[][], right: number[]) => {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(rows[0]!), line(rows[0]!.map((_, i) => (right.includes(i) ? "---:" : "---"))), ...rows.slice(1).map(line)].join("\n");
};
const blocks: Record<string, string> = {
  causes: table([["What was broken", "AdIntel names it", "It names something else", "The rules of version 0.1"], ...causes.map((c) => [NAMES[c.trouble]!, pc(c.right), pc(c.wrong), pc(c.old)])], [1, 2, 3]),
  money: table([[`${money.accounts} accounts, 8 weeks`, "Profit", "Good campaigns switched off", "Money in losing campaigns"], ...results.money.scores.map((s) => [s.name, k(s.profit), pc(s.goodStopped), pc(s.wasted)])], [1, 2, 3]),
  sureness: table([["AdIntel says", "It was right"], ...sureness.map((g) => [g.claimed > 0.99 ? "over 99% sure" : `${Math.round(100 * g.claimed)}% sure`, g.right > 0.99 ? "over 99%" : pc(g.right)])], [0, 1]),
};

const json = `${JSON.stringify(results, null, 1)}\n`;
let readme = readFileSync(file("README.md"), "utf8");
for (const [name, text] of Object.entries(blocks)) readme = readme.replace(new RegExp(`(<!-- lab: ${name} -->)[\\s\\S]*?(<!-- /lab -->)`), (_, a: string, b: string) => `${a}\n${text}\n${b}`);

if (process.argv.includes("--check")) {
  if (json !== readFileSync(file("src/lab/results.json"), "utf8") || readme !== readFileSync(file("README.md"), "utf8")) {
    console.error("The numbers in the README or on the website are not what the engine does. Run: npm run lab");
    console.error(Object.values(blocks).join("\n\n"));
    process.exit(1);
  }
} else {
  writeFileSync(file("src/lab/results.json"), json);
  writeFileSync(file("README.md"), readme);
}
console.log(Object.values(blocks).join("\n\n"));
