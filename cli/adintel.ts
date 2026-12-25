/** AdIntel in the terminal: reads the files, prints the brief, and sends nothing anywhere. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { analyse, brief, decode, DEFAULTS, PLATFORMS, readExport, sample, SAMPLE_SETTINGS, toMarkdown, today, UnreadableFile } from "../src/engine";
import type { CampaignInfo, Day, Platform, Row, Settings } from "../src/engine";

const HELP = `AdIntel reads the reports of ad platforms and says what to do today.

  npm run analyze -- meta.csv google.csv --currency INR --margin 45

Without a file, it shows a shop that is made up.

  --currency EUR     the currency, if the file does not say it
  --margin 45        what is left of 100 in sales before the ads (100)
  --target 3         the ROAS to reach, or with --goal cpa the highest cost per conversion
  --goal cpa         for leads and sign-ups (roas)
  --window 14        compare 14 days with the 14 before: 7, 14 or 28 (7)
  --skip-days 2      leave out the last 2 days, if people buy some days after the click
  --platform meta    if the file does not say where it comes from
  --name "My shop"   the name above the brief
  --json             everything that AdIntel knows, for another program
`;

class Wrong extends Error {}

function number(text: string | undefined, name: string, min: number, max: number): number | null {
  if (text === undefined) return null;
  const value = Number(text);
  if (!(value >= min && value <= max)) throw new Wrong(`--${name} has to be a number from ${min} to ${max}.`);
  return value;
}

function oneOf<T extends string>(text: string | undefined, name: string, list: readonly T[]): T | null {
  if (text === undefined) return null;
  const found = list.find((x) => x.toLowerCase() === text.toLowerCase());
  if (!found) throw new Wrong(`--${name} has to be one of: ${list.map((x) => x.toLowerCase()).join(", ")}.`);
  return found;
}

export function run(args: string[], now: Day, say: (text: string) => void, complain: (text: string) => void): number {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        currency: { type: "string" }, margin: { type: "string" }, target: { type: "string" }, goal: { type: "string" }, window: { type: "string" },
        "skip-days": { type: "string" }, platform: { type: "string" }, name: { type: "string" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      say(HELP);
      return 0;
    }
    const made = positionals.length === 0;
    const base: Settings = made ? SAMPLE_SETTINGS : DEFAULTS;
    const platform: Platform | null = oneOf(values.platform, "platform", PLATFORMS);
    const rows: Row[] = [];
    const campaigns: CampaignInfo[] = [];
    let currency = values.currency?.toUpperCase() ?? null;
    if (made) {
      const shop = sample(now);
      rows.push(...shop.rows);
      campaigns.push(...shop.campaigns);
    }
    for (const file of positionals) {
      const name = path.basename(file);
      let bytes: Buffer;
      try {
        bytes = readFileSync(file);
      } catch {
        throw new Wrong(`${name} cannot be opened.`);
      }
      const read = readExport(decode(bytes), { now, ...(platform && { platform }) });
      if (!read.dated) throw new Wrong(`${name} has no dates. Export it by day.`);
      rows.push(...read.rows);
      campaigns.push(...read.campaigns);
      if (currency && read.currency && read.currency !== currency && !values.currency) throw new Wrong(`${name} is in ${read.currency}, the file before it in ${currency}. They cannot be added up.`);
      currency ??= read.currency;
      for (const note of read.notes) complain(`${name}: ${note}`);
      for (const { line, why } of read.skipped.slice(0, 5)) complain(`${name}, line ${line}: left out, ${why}`);
      if (read.skipped.length > 5) complain(`${name}: ${read.skipped.length - 5} more lines left out`);
    }
    if (currency && !/^[A-Z]{3}$/.test(currency)) throw new Wrong("--currency has to be three letters, like EUR.");
    const margin = number(values.margin, "margin", 1, 100);
    const window = oneOf(values.window, "window", ["7", "14", "28"]);
    const settings: Settings = {
      ...base,
      ...(currency && { currency }),
      ...(margin !== null && { margin: margin / 100 }),
      ...(window && { window: Number(window) as Settings["window"] }),
      goal: oneOf(values.goal, "goal", ["roas", "cpa"]) ?? base.goal,
      target: number(values.target, "target", 0.01, 1e9) ?? base.target,
      skipDays: number(values["skip-days"], "skip-days", 0, 7) ?? base.skipDays,
    };
    const analysis = analyse(rows, campaigns, settings);
    if (!analysis) throw new Wrong("There is nothing to analyse in this file.");
    say(values.json ? JSON.stringify(analysis, null, 2) : toMarkdown(brief(analysis), values.name ?? (made ? "Linen shop (made up)" : positionals.map((f) => path.basename(f)).join(", "))));
    return 0;
  } catch (error) {
    const known = error instanceof Wrong || error instanceof UnreadableFile || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS");
    if (!known) throw error;
    complain((error as Error).message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // "| head" stops reading before we stop writing. That is no error.
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
  });
  process.exitCode = run(process.argv.slice(2), today(), (text) => process.stdout.write(`${text.trimEnd()}\n`), (text) => process.stderr.write(`${text}\n`));
}
