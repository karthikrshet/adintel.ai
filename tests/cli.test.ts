import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../cli/adintel";

const folder = mkdtempSync(path.join(tmpdir(), "adintel-"));
const file = (name: string, text: string) => {
  writeFileSync(path.join(folder, name), text);
  return path.join(folder, name);
};
function cli(...args: string[]) {
  let [out, err] = ["", ""];
  const code = run(args, "2026-12-24", (t) => void (out += t), (t) => void (err += `${t}\n`));
  return { code, out, err };
}
/** Three weeks of one campaign that earns twice what it costs. */
const days = Array.from({ length: 21 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")},Shop,100.00,10000,200,8,200.00`).join("\n");
const good = (currency: string) => `Day,Campaign name,Amount spent (${currency}),Impressions,Link clicks,Purchases,Purchases conversion value\n${days}\n`;

describe("the terminal", () => {
  it("shows the shop that is made up when there is no file", () => {
    const { code, out } = cli();
    expect(code).toBe(0);
    expect(out).toContain("6 things to do today");
    expect(out).toContain("Broad test, home textiles: Stop it.");
  });

  it("reads a file, and takes the currency from it", () => {
    const { code, out, err } = cli(file("meta.csv", good("INR")), "--margin", "80");
    expect([code, err]).toEqual([0, ""]);
    expect(out).toContain("# meta.csv: ");
    expect(out).toContain("₹700");
    expect(out).toContain("2.00x");
  });

  it("gives everything as JSON", () => {
    const { out } = cli(file("meta.csv", good("INR")), "--json", "--window", "14", "--skip-days", "2", "--target", "3");
    const a = JSON.parse(out);
    expect(a.settings).toMatchObject({ currency: "INR", window: 14, skipDays: 2, target: 3 });
    expect(a.campaigns).toHaveLength(1);
  });

  it("explains what is wrong, and does not go on", () => {
    const meta = file("meta.csv", good("INR"));
    for (const [args, why] of [
      [["nowhere.csv"], "nowhere.csv cannot be opened"],
      [[file("empty.csv", "")], "The file is empty"],
      [[meta, "--margin", "0"], "--margin has to be a number from 1 to 100"],
      [[meta, "--window", "10"], "--window has to be one of: 7, 14, 28"],
      [[meta, "--platform", "myspace"], "--platform has to be one of: meta, google"],
      [[meta, "--currency", "rupees"], "three letters"],
      [[meta, "--margn", "50"], "--margn"],
      [[meta, file("usd.csv", good("USD"))], "cannot be added up"],
      [[file("total.csv", "Campaign name,Amount spent (INR),Impressions\nShop,100,1000\n")], "no dates"],
    ] as const) {
      const { code, out, err } = cli(...args);
      expect([code, out], why).toEqual([1, ""]);
      expect(err).toContain(why);
    }
  });

  it("says which lines it left out", () => {
    const { code, err } = cli(file("odd.csv", `${good("INR")}2026-12-22,Shop,a lot,10000,200,8,200\n`));
    expect(code).toBe(0);
    expect(err).toContain("odd.csv, line 23: left out");
  });

  it("has a help text", () => expect(cli("--help").out).toContain("--margin 45"));
});
