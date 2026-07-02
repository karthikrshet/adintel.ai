// Minimal, dependency-free CSV parser tuned for campaign exports.
//
// Deliberately not using a library here: campaign export CSVs from ad
// platforms are simple (no embedded newlines in practice), and a 40-line
// parser is easier to audit for the security team than pulling in a new
// dependency for something this small.

export interface ParsedCsvRow {
  [key: string]: string;
}

export function parseCsv(text: string): ParsedCsvRow[] {
  const lines = text
    .split(/\r\n|\n|\r/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]!).map((h) => h.trim().toLowerCase());
  const rows: ParsedCsvRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]!);
    const row: ParsedCsvRow = {};
    headers.forEach((header, idx) => {
      row[header] = (cells[idx] ?? "").trim();
    });
    rows.push(row);
  }

  return rows;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

// Header aliases so exports from different platforms (or a buyer's own
// spreadsheet naming) still map cleanly onto our schema.
const FIELD_ALIASES: Record<string, string[]> = {
  name: ["campaign", "campaign name", "name"],
  platform: ["platform", "channel", "network"],
  status: ["status"],
  spend: ["spend", "cost", "amount spent"],
  revenue: ["revenue", "conversion value", "purchase value"],
  impressions: ["impressions", "impr."],
  clicks: ["clicks", "link clicks"],
  conversions: ["conversions", "purchases", "results", "leads"],
  dailyBudget: ["daily budget", "budget"],
  vertical: ["vertical", "category"],
};

export interface ParsedCampaignRow {
  name: string;
  platform: "META" | "GOOGLE" | "TIKTOK" | "TABOOLA";
  status: "ACTIVE" | "PAUSED" | "ENDED" | "DRAFT";
  spend: number;
  revenue: number;
  impressions: number;
  clicks: number;
  conversions: number;
  dailyBudget: number;
  vertical?: string;
}

export interface CsvImportResult {
  rows: ParsedCampaignRow[];
  errors: string[];
  skipped: number;
}

function findField(row: ParsedCsvRow, canonical: string): string | undefined {
  const aliases = FIELD_ALIASES[canonical] ?? [canonical];
  for (const alias of aliases) {
    if (row[alias] !== undefined) return row[alias];
  }
  return undefined;
}

function parseNumber(value: string | undefined): number {
  if (!value) return 0;
  const cleaned = value.replace(/[$,%\s]/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizePlatform(value: string | undefined): ParsedCampaignRow["platform"] {
  const v = (value ?? "").toLowerCase();
  if (v.includes("google")) return "GOOGLE";
  if (v.includes("tiktok")) return "TIKTOK";
  if (v.includes("taboola")) return "TABOOLA";
  return "META";
}

function normalizeStatus(value: string | undefined): ParsedCampaignRow["status"] {
  const v = (value ?? "active").toLowerCase();
  if (v.includes("pause")) return "PAUSED";
  if (v.includes("end") || v.includes("archiv") || v.includes("delet")) return "ENDED";
  if (v.includes("draft")) return "DRAFT";
  return "ACTIVE";
}

export function parseCampaignCsv(text: string): CsvImportResult {
  const rawRows = parseCsv(text);
  const rows: ParsedCampaignRow[] = [];
  const errors: string[] = [];
  let skipped = 0;

  rawRows.forEach((raw, idx) => {
    const name = findField(raw, "name");
    if (!name) {
      errors.push(`Row ${idx + 2}: missing a campaign name column — skipped.`);
      skipped++;
      return;
    }

    rows.push({
      name,
      platform: normalizePlatform(findField(raw, "platform")),
      status: normalizeStatus(findField(raw, "status")),
      spend: parseNumber(findField(raw, "spend")),
      revenue: parseNumber(findField(raw, "revenue")),
      impressions: parseNumber(findField(raw, "impressions")),
      clicks: parseNumber(findField(raw, "clicks")),
      conversions: parseNumber(findField(raw, "conversions")),
      dailyBudget: parseNumber(findField(raw, "dailyBudget")),
      vertical: findField(raw, "vertical"),
    });
  });

  if (rawRows.length === 0) {
    errors.push("The file appears to be empty or not a valid CSV.");
  }

  return { rows, errors, skipped };
}
