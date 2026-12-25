import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decode, readExport, readNumber, UnreadableFile } from "@/engine/csv";

const now = "2026-12-25";
const read = (text: string) => readExport(text, { now });

describe("exports of the ad platforms", () => {
  it("Meta, by day, with rupees and Indian commas", () => {
    const p = read(
      `"Reporting starts","Reporting ends","Campaign name","Campaign delivery","Day","Amount spent (INR)",Impressions,"Clicks (all)","Link clicks",Results,"Purchases conversion value",Reach,"Campaign Budget"
2026-12-22,2026-12-22,"Diwali, late",active,2026-12-22,"1,20,000.50",10000,260,200,10,5000,8000,130000
2026-12-23,2026-12-23,"Diwali, late",active,2026-12-23,900.00,9000,190,150,6,3000,7000,130000
`,
    );
    expect(p).toMatchObject({ platform: "META", platformKnown: true, currency: "INR", daily: true, from: "2026-12-22", to: "2026-12-23", skipped: [] });
    expect(p.rows[0]).toMatchObject({ campaign: "Diwali, late", spend: 120000.5, clicks: 200, conversions: 10, revenue: 5000, reach: 8000 });
    expect(p.campaigns).toEqual([{ platform: "META", campaign: "Diwali, late", status: "ACTIVE", dailyBudget: 130000 }]);
    expect(p.columns.clicks).toBe("Link clicks");
  });

  it("Meta, only totals: says so instead of inventing days", () => {
    const p = read(`Reporting starts,Reporting ends,Campaign name,Amount spent (USD),Impressions,Link clicks,Results
2026-12-01,2026-12-14,A,100,1000,50,5`);
    expect(p).toMatchObject({ daily: false, dated: true, from: "2026-12-01", to: "2026-12-14" });
    expect(p.rows).toHaveLength(1);
    expect(p.notes.join()).toContain("Export it by day");
  });

  it("Google, with title lines above and totals below", () => {
    const p = read(`Campaign report
"December 1, 2026 - December 2, 2026"
Day,Campaign state,Campaign,Budget,Currency code,Cost,Impr.,Clicks,Conversions,Conv. value,Avg. CPC
2026-12-01,Enabled,Brand,50.00,EUR,"1,234.56","1,000",50,5.50,900.00,0.40
2026-12-02,Paused,Brand,50.00,EUR,10.00,100,5, --,0.00,2.00
Total: Account,,,,EUR,"1,244.56","1,100",55,5.50,900.00,
`);
    expect(p).toMatchObject({ platform: "GOOGLE", daily: true, level: "campaign" });
    expect(p.rows.map((r) => [r.spend, r.conversions])).toEqual([[1234.56, 5.5], [10, 0]]);
    expect(p.skipped).toEqual([{ line: 6, why: "a line with totals" }]);
    expect(p.campaigns[0]!.status).toBe("PAUSED");
  });

  it("Google from a German Excel: semicolons, decimal commas, UTF-16", () => {
    const text = "Day;Campaign;Cost;Impr.;Clicks;Conversions;Conv. value\r\n24.12.2026;Marke;1.234,56;12.000;50;5,5;1.900,00\r\n23.12.2026;Marke;34,10;900;5;1;9,90\r\n";
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes.set([0xff, 0xfe]);
    [...text].forEach((c, i) => bytes.set([c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8], 2 + 2 * i));
    const p = read(decode(bytes));
    expect(p.rows[0]).toMatchObject({ from: "2026-12-24", spend: 1234.56, impressions: 12000, conversions: 5.5, revenue: 1900 });
    expect(p.rows[1]!.spend).toBe(34.1);
  });

  it("TikTok, by ad", () => {
    const p = read(`Campaign name,Ad group name,Ad name,By Day,Cost,Impression,Clicks (destination),Complete payment,Total complete payment value,Primary status
Spark,Women,Video 1,2026-12-01,20.5,5000,60,2,80,Active
Spark,Women,Video 2,2026-12-01,10.5,3000,20,0,0,Active
Total of 2 results,,,-,31,8000,80,2,80,-`);
    expect(p).toMatchObject({ platform: "TIKTOK", level: "ad" });
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ adset: "Women", ad: "Video 1", clicks: 60, conversions: 2, revenue: 80 });
  });

  it("Taboola", () => {
    const p = read(`Date,Campaign,Spent,Visible Impressions,Clicks,Actions,vCTR,Conversions Value
12/1/2026,Story,$210.10,45000,300,9,0.6%,900
12/13/2026,Story,$190.00,40000,280,8,0.7%,800`);
    expect(p).toMatchObject({ platform: "TABOOLA", from: "2026-12-01", to: "2026-12-13" });
    expect(p.rows[0]).toMatchObject({ spend: 210.1, conversions: 9 });
  });

  it("a sheet of one's own, with all platforms in it", () => {
    const p = read(`Date\tChannel\tCampaign\tSpend\tRevenue\n2026-12-01\tFacebook Ads\tA\t10\t20\n2026-12-01\tGoogle Ads\tA\t10\t30\n2026-12-01\tPinterest\tA\t1\t2`);
    expect(p.rows.map((r) => r.platform)).toEqual(["META", "GOOGLE", "OTHER"]);
    expect(p.notes).toContain("The file has no column for clicks.");
  });
});

describe("difficult files", () => {
  it("adds breakdowns together, and says so", () => {
    const p = read(`Day,Campaign name,Age,Amount spent (USD),Impressions,Reach\n2026-12-01,A,18-24,5,100,90\n2026-12-01,A,25-34,7,200,150\n2026-12-02,A,18-24,1,1,1`);
    expect(p.rows[0]).toMatchObject({ spend: 12, impressions: 300 });
    expect(p.notes.join()).toContain("added together");
  });
  it("works out revenue from ROAS if there is nothing else", () => {
    const p = read(`Day,Campaign name,Amount spent (USD),Purchase ROAS (return on ad spend)\n2026-12-01,A,50,3.5`);
    expect(p.rows[0]!.revenue).toBeCloseTo(175);
    expect(p.notes.join()).toContain("ROAS × cost");
  });
  it("finds out whether the month comes first", () => {
    const days = (texts: string[]) => read(`Date,Campaign,Cost\n${texts.map((t) => `${t},A,1`).join("\n")}`);
    expect(days(["12/01/2026", "12/02/2026", "12/03/2026"])).toMatchObject({ from: "2026-12-01", to: "2026-12-03" });
    expect(days(["01/12/2026", "02/12/2026", "03/12/2026"])).toMatchObject({ from: "2026-12-01", to: "2026-12-03" });
    expect(days(["05/06/2026"]).notes.join()).toContain("two ways");
  });
  it("skips what it cannot read, with the line and the reason", () => {
    const p = read(`Day,Campaign,Cost,Clicks\n2026-12-01,A,abc,1\n2026-12-01,B,5,1\nsoon,C,5,1\n2026-12-01,,5,1\n2026-12-01,D,-5,1`);
    expect(p.rows.map((r) => r.campaign)).toEqual(["B"]);
    expect(p.skipped.map((s) => s.line)).toEqual([2, 4, 5, 6]);
    expect(p.skipped[0]!.why).toBe("“abc” is not a number for spend");
  });
  it("keeps quotes, commas and line breaks inside a name", () => {
    const p = read('Day,Campaign,Cost\n2026-12-01,"A ""new"" one,\nlong",5');
    expect(p.rows[0]!.campaign).toBe('A "new" one,\nlong');
  });
  it.each([
    ["", "empty"],
    ["hello\nworld", "no column “Campaign”"],
    ["Campaign,Clicks\nA,5", "“Cost” or “Amount spent”"],
    ["Campaign,Cost\n", "no line with a campaign"],
    ["Campaign,Cost\nTotal,5", "no line with a campaign"],
  ])("refuses %j", (text, why) => expect(() => read(text)).toThrow(why));
  it("knows an Excel file", () => expect(() => decode(new Uint8Array([0x50, 0x4b, 3, 4]))).toThrow(UnreadableFile));
  it.each([
    ["1,234.50", false, 1234.5],
    ["1.234,50", true, 1234.5],
    ["₹1,20,000", false, 120000],
    ["USD 12.5", false, 12.5],
    ["12.5%", false, 12.5],
    ["1 234,5", true, 1234.5],
    [" -- ", false, 0],
    ["", false, 0],
    ["12a", false, null],
    ["1e3", false, 1000],
  ])("reads the number %j", (text, comma, value) => expect(readNumber(text, comma)).toBe(value));

  it("never crashes in a strange way, whatever the text is", async () => {
    const piece = fc.constantFrom("Campaign", "Cost", "Day", ",", ";", "\n", '"', "2026-12-01", "5", "A", "Total", "\t", "--", "1.000,5");
    await fc.assert(
      fc.property(fc.array(piece, { maxLength: 60 }), (pieces) => {
        try {
          for (const row of read(pieces.join("")).rows) expect(row.spend).toBeGreaterThanOrEqual(0);
        } catch (error) {
          expect(error).toBeInstanceOf(UnreadableFile);
        }
      }),
      { numRuns: 1000 },
    );
  });
});
