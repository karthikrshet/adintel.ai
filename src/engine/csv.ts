/**
 * Reads the files that ad platforms really export: with title lines above the header, totals below
 * the data, "1.234,56" or "1,20,000.50", UTF-16, semicolons, and dates that could be read two ways.
 * What it cannot read it says, with the line. It never fills a gap with an invented number.
 */
import { length, readDay, toNumber } from "./days";
import type { CampaignInfo, Day, Platform, Row, Status } from "./types";

type Field =
  | "platform"
  | "campaign"
  | "adset"
  | "ad"
  | "day"
  | "from"
  | "to"
  | "status"
  | "budget"
  | "spend"
  | "impressions"
  | "clicks"
  | "conversions"
  | "revenue"
  | "reach"
  | "roas";

/** In order: the first name that a file has is used. So link clicks win over all clicks. */
const NAMES: Record<Field, string[]> = {
  platform: ["platform", "channel", "network", "ad platform"],
  campaign: ["campaign name", "campaign"],
  adset: ["ad set name", "ad group name", "ad group", "adgroup name", "ad set", "adset name", "adset"],
  ad: ["ad name", "ad", "item", "creative name", "title"],
  day: ["day", "date", "by day", "stat time day", "reporting date"],
  from: ["reporting starts", "start date", "date start", "from"],
  to: ["reporting ends", "end date", "date stop", "to"],
  status: ["campaign delivery", "campaign status", "campaign state", "delivery status", "status", "ad set delivery", "ad delivery", "primary status"],
  budget: ["campaign budget", "daily budget", "budget", "campaign daily budget", "daily cap"],
  spend: ["amount spent", "spend", "cost", "spent", "total cost", "total spent"],
  impressions: ["impressions", "impr", "impression", "visible impressions"],
  clicks: ["link clicks", "clicks destination", "clicks", "click", "clicks all"],
  conversions: ["purchases", "website purchases", "conversions", "results", "complete payment", "total complete payment", "actions", "leads", "conversion", "result"],
  revenue: ["purchases conversion value", "website purchases conversion value", "purchase conversion value", "conv value", "conversion value", "total conversion value", "all conv value", "total purchase value", "total complete payment value", "complete payment value", "conversions value", "revenue", "sales"],
  reach: ["reach"],
  roas: ["purchase roas return on ad spend", "purchase roas", "website purchase roas return on advertising spend", "conv value cost", "roas"],
};
const NEEDED: Field[] = ["campaign", "spend"];

export interface Skipped {
  line: number;
  why: string;
}

export interface Parsed {
  platform: Platform;
  /** Whether the file itself told the platform. If not, a person should choose. */
  platformKnown: boolean;
  level: "campaign" | "adset" | "ad";
  currency: string | null;
  rows: Row[];
  campaigns: CampaignInfo[];
  /** False if the file only has totals. Then nobody can say what changed, or when. */
  daily: boolean;
  /** False if the file has no dates at all. Then a person has to say which days it covers. */
  dated: boolean;
  from: Day | null;
  to: Day | null;
  /** Which column was read as what. */
  columns: Partial<Record<Field, string>>;
  skipped: Skipped[];
  notes: string[];
}

export class UnreadableFile extends Error {}

/** Excel saves "CSV" as UTF-16 or Windows-1252 too. */
export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b)
    throw new UnreadableFile("This is an Excel file. Export it as CSV, please.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

interface Line {
  line: number;
  cells: string[];
}

export function split(text: string, delimiter: string): Line[] {
  const lines: Line[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const end = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) lines.push({ line: start, cells });
    [cells, cell] = [[], ""];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      [quoted, cell] = [true, ""];
    } else if (c === delimiter) {
      cells.push(cell.trim());
      cell = "";
    } else if (c === "\n" || (c === "\r" && text[i + 1] !== "\n")) {
      end();
      start = line;
    } else if (c !== "\r") cell += c;
  }
  end();
  return lines;
}

const clean = (header: string): string =>
  header
    .toLowerCase()
    .replace(/\(([a-z]{3})\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function findColumns(cells: string[]): Partial<Record<Field, number>> {
  const names = cells.map(clean);
  const found: Partial<Record<Field, number>> = {};
  for (const [field, options] of Object.entries(NAMES) as [Field, string[]][]) {
    for (const option of options) {
      const at = names.indexOf(option);
      if (at >= 0) {
        found[field] = at;
        break;
      }
    }
  }
  return found;
}

function guessPlatform(headers: string[]): Platform | null {
  const has = (...names: string[]) => names.some((name) => headers.includes(name));
  if (has("reporting starts", "amount spent", "ad set name", "campaign delivery")) return "META";
  if (has("impr", "campaign state", "conv value", "avg cpc", "conv value cost", "cost conv")) return "GOOGLE";
  if (has("adgroup name", "complete payment", "clicks destination", "stat time day", "primary status")) return "TIKTOK";
  if (has("spent", "vctr", "visible impressions", "actual cpc", "site")) return "TABOOLA";
  return null;
}

function namePlatform(text: string): Platform | null {
  const t = text.toLowerCase();
  if (/meta|facebook|instagram|\bfb\b/.test(t)) return "META";
  if (/google|adwords|youtube/.test(t)) return "GOOGLE";
  if (/tik ?tok/.test(t)) return "TIKTOK";
  if (/taboola/.test(t)) return "TABOOLA";
  return t.trim() ? "OTHER" : null;
}

const SIGNS: Record<string, string> = { "₹": "INR", "€": "EUR", "£": "GBP", "¥": "JPY", "₩": "KRW" };

function findCurrency(header: string[], lines: Line[]): string | null {
  for (const name of header) {
    const m = /\(([A-Z]{3})\)/.exec(name);
    if (m) return m[1]!;
  }
  for (const { cells } of lines.slice(0, 20))
    for (const cell of cells) {
      const sign = /[₹€£¥₩]/.exec(cell);
      if (sign && /\d/.test(cell)) return SIGNS[sign[0]]!;
      const code = /^([A-Z]{3})\s?[\d.,]+$/.exec(cell);
      if (code) return code[1]!;
    }
  return null;
}

/** Finds out from the whole file whether "1.234" is a thousand or a bit more than one. */
function commaIsDecimal(cells: string[]): boolean {
  let [comma, point] = [0, 0];
  for (const cell of cells) {
    const t = cell.replace(/[^\d.,]/g, "");
    const [lastComma, lastPoint] = [t.lastIndexOf(","), t.lastIndexOf(".")];
    if (lastComma >= 0 && lastPoint > lastComma) point += 5;
    else if (lastPoint >= 0 && lastComma > lastPoint) comma += 5;
    else if (/^\d+,\d{1,2}$/.test(t)) comma++;
    else if (/^\d+\.\d{1,2}$/.test(t) || /^\d{1,3}(,\d{2,3})+$/.test(t)) point++;
    else if (/^\d{1,3}(\.\d{3}){2,}$/.test(t)) comma += 5;
  }
  return comma > point;
}

/** `null` if there is something that is not a number. Empty cells and dashes are 0. */
export function readNumber(cell: string | undefined, decimalComma: boolean): number | null {
  let t = (cell ?? "").replace(/\s|\u00a0|\u202f|'/g, "");
  if (!t || /^(-+|–|—|n\/?a|null)$/i.test(t)) return 0;
  t = t.replace(/^[<>≈~]/, "").replace(/^[A-Za-z]{0,3}[₹€£¥₩$.]*|[A-Z]{3}$|[%₹€£¥₩$]$/g, "");
  t = decimalComma ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  return /^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(t) || /^-?\d+\.$/.test(t) ? Number(t) : null;
}

function readStatus(text: string): Status | null {
  const t = text.toLowerCase();
  if (!t) return null;
  if (/not.?deliver|inactive|paused|off|disabled|not running|stopped/.test(t)) return "PAUSED";
  if (/complete|end|archiv|delet|remov|expired/.test(t)) return "ENDED";
  if (/active|enabled|eligible|running|learning|on\b|deliver/.test(t)) return "ACTIVE";
  return null;
}

/** Which of the two readings of 03/04/2026 gives days without holes, and none in the future? */
function monthComesFirst(texts: string[], now: Day): { monthFirst: boolean; sure: boolean } {
  const score = (monthFirst: boolean) => {
    const days = texts.map((t) => readDay(t, monthFirst));
    if (days.some((d) => d === null || d > now)) return -Infinity;
    const all = [...new Set(days as Day[])].map(toNumber);
    return -(Math.max(...all) - Math.min(...all) + 1 - all.length);
  };
  const [first, second] = [score(true), score(false)];
  return { monthFirst: first > second, sure: first !== second };
}

const TOTAL = /^(total|totals|grand total|summary|results from)\b/i;

export function readExport(text: string, options: { now: Day; platform?: Platform }): Parsed {
  const body = text.replace(/^\ufeff/, "");
  if (!body.trim()) throw new UnreadableFile("The file is empty.");
  if (body.includes("\u0000")) throw new UnreadableFile("This is not a text file. Export it as CSV, please.");

  // The header is the line that knows the most column names, whatever separates them.
  let best = { score: 0, at: 0, lines: [] as Line[], columns: {} as Partial<Record<Field, number>> };
  for (const delimiter of [",", ";", "\t", "|"]) {
    const lines = split(body, delimiter);
    lines.slice(0, 15).forEach(({ cells }, at) => {
      const columns = findColumns(cells);
      const score = Object.keys(columns).length;
      if (score > best.score) best = { score, at, lines, columns };
    });
  }
  const { columns } = best;
  const missing = NEEDED.filter((field) => columns[field] === undefined);
  if (missing.length) {
    const what = missing.map((field) => (field === "campaign" ? "“Campaign”" : "“Cost” or “Amount spent”"));
    throw new UnreadableFile(`I found no column ${what.join(" and no column ")}. Is this a campaign export?`);
  }

  const header = best.lines[best.at]!.cells;
  const lines = best.lines.slice(best.at + 1);
  const cell = (line: Line, field: Field) => {
    const at = columns[field];
    return at === undefined ? "" : (line.cells[at] ?? "");
  };
  const guessed = guessPlatform(header.map(clean));
  const notes: string[] = [];
  const skipped: Skipped[] = [];

  const amounts = lines.flatMap((l) => [cell(l, "spend"), cell(l, "revenue"), cell(l, "budget"), cell(l, "impressions")]);
  const decimalComma = commaIsDecimal(amounts);

  const dateFields = (["day", "from", "to"] as const).filter((field) => columns[field] !== undefined);
  const texts = lines.flatMap((l) => dateFields.map((field) => cell(l, field))).filter((t) => /\d/.test(t));
  const { monthFirst, sure } = monthComesFirst(texts, options.now);
  if (!sure && texts.some((t) => /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(t)))
    notes.push(`Dates such as ${texts[0]} can be read in two ways. They were read as day/month.`);
  // "Day" beats the reporting period, which Meta writes next to it.
  const useDay = columns.day !== undefined && lines.some((l) => readDay(cell(l, "day"), monthFirst));
  const usePeriod = !useDay && columns.from !== undefined && lines.some((l) => readDay(cell(l, "from"), monthFirst));

  const rows = new Map<string, Row>();
  const campaigns = new Map<string, CampaignInfo>();
  let [added, derived] = [0, 0];

  for (const line of lines) {
    const skip = (why: string) => void skipped.push({ line: line.line, why });
    const campaign = cell(line, "campaign");
    if (TOTAL.test(campaign) || line.cells.some((c) => /^total\b\s*[:\-–—]/i.test(c)) || (!campaign && TOTAL.test(line.cells[0]!))) {
      skip("a line with totals");
      continue;
    }
    if (!campaign) {
      skip(line.cells.length < header.length / 2 ? "not a data line" : "no campaign name, probably a total");
      continue;
    }
    const values = {} as Record<"spend" | "impressions" | "clicks" | "conversions" | "revenue" | "reach" | "roas", number>;
    let bad = "";
    for (const field of ["spend", "impressions", "clicks", "conversions", "revenue", "reach", "roas"] as const) {
      const value = readNumber(cell(line, field), decimalComma);
      if (value === null || value < 0) bad ||= `“${cell(line, field)}” is not a number for ${field}`;
      values[field] = value ?? 0;
    }
    if (bad) {
      skip(bad);
      continue;
    }
    let [from, to]: [Day | null, Day | null] = [null, null];
    if (useDay) from = to = readDay(cell(line, "day"), monthFirst);
    else if (usePeriod) {
      from = readDay(cell(line, "from"), monthFirst);
      to = columns.to === undefined ? from : readDay(cell(line, "to"), monthFirst);
    }
    if ((useDay || usePeriod) && (!from || !to || from > to)) {
      skip(`“${cell(line, useDay ? "day" : "from")}” is not a date`);
      continue;
    }
    const platform = namePlatform(cell(line, "platform")) ?? options.platform ?? guessed ?? "OTHER";
    let revenue = values.revenue;
    if (columns.revenue === undefined && values.roas > 0) {
      revenue = values.roas * values.spend;
      derived++;
    }
    const row: Row = {
      platform,
      campaign,
      adset: cell(line, "adset"),
      ad: cell(line, "ad"),
      from: from ?? "",
      to: to ?? "",
      spend: values.spend,
      impressions: values.impressions,
      clicks: values.clicks,
      conversions: values.conversions,
      revenue,
      reach: columns.reach === undefined ? null : values.reach,
    };
    const key = JSON.stringify([platform, campaign, row.adset, row.ad, from, to]);
    const same = rows.get(key);
    if (same) {
      for (const f of ["spend", "impressions", "clicks", "conversions", "revenue"] as const) same[f] += row[f];
      same.reach = null; // The same people may be in both lines.
      added++;
    } else rows.set(key, row);

    const id = JSON.stringify([platform, campaign]);
    const info = campaigns.get(id) ?? { platform, campaign, status: null, dailyBudget: null };
    info.status = readStatus(cell(line, "status")) ?? info.status;
    const budget = readNumber(cell(line, "budget"), decimalComma);
    if (budget) info.dailyBudget = budget;
    campaigns.set(id, info);
  }

  if (!rows.size) throw new UnreadableFile("I found the header, but no line with a campaign under it.");
  if (added) notes.push(`${added} lines had the same campaign and day as another one. They were added together.`);
  if (derived) notes.push("The file has no column for revenue. It was worked out from ROAS × cost.");
  for (const [field, what] of [["impressions", "impressions"], ["clicks", "clicks"], ["conversions", "conversions"]] as const)
    if (columns[field] === undefined) notes.push(`The file has no column for ${what}.`);

  const all = [...rows.values()];
  const dated = useDay || usePeriod;
  const daily = dated && all.every((r) => r.from === r.to);
  if (dated && !daily) notes.push("The file has one total for several days. Export it by day to see what changed, and when.");
  const days = dated ? all.flatMap((r) => [r.from, r.to]).sort() : [];
  if (dated && !daily && all.some((r) => length(r.from, r.to) > 1) && new Set(all.map((r) => r.from + r.to)).size > 1)
    notes.push("The lines cover different periods.");

  return {
    platform: all[0]!.platform,
    platformKnown: guessed !== null || columns.platform !== undefined || options.platform !== undefined,
    level: all.some((r) => r.ad) ? "ad" : all.some((r) => r.adset) ? "adset" : "campaign",
    currency: findCurrency(header, lines),
    rows: all,
    campaigns: [...campaigns.values()],
    daily,
    dated,
    from: days[0] ?? null,
    to: days.at(-1) ?? null,
    columns: Object.fromEntries(Object.entries(columns).map(([field, at]) => [field, header[at]!])),
    skipped,
    notes,
  };
}
