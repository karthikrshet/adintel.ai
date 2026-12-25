import { getTableName, isTable, sql } from "drizzle-orm";
import { handle } from "@/server/api";
import { database, schema } from "@/server/db";
import { forgetEnv } from "@/server/env";
import { sample } from "@/engine";
import type { Row } from "@/engine";

export const SECRET = "a-secret-only-for-the-tests-of-this-repo";

/** PGlite in memory, or a real PostgreSQL if ADINTEL_TEST_POSTGRES is set. That one is emptied. */
export function setEnv(more: Record<string, string> = {}): void {
  for (const key of ["META_APP_ID", "META_APP_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_ADS_DEVELOPER_TOKEN", "AI_PROVIDER", "AI_MODEL", "AI_API_KEY", "ALLOW_SIGNUP", "CRON_SECRET"]) delete process.env[key];
  Object.assign(process.env, { DATA_DIR: "memory://", DATABASE_URL: process.env.ADINTEL_TEST_POSTGRES ?? "", SECRET_KEY: SECRET, APP_URL: "http://localhost:3000", ...more });
  forgetEnv();
}

export async function empty(): Promise<void> {
  const db = await database();
  const names = Object.values(schema).filter((t) => isTable(t)).map((t) => `"${getTableName(t as Parameters<typeof getTableName>[0])}"`);
  await db.execute(sql.raw(`truncate ${names.join(", ")} cascade`));
}

export interface Reply {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Headers;
}

/** A browser: it keeps its cookie. */
export class Browser {
  cookie = "";
  async go(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const response = await handle(
      new Request(`http://localhost:3000${path}`, {
        method,
        headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(this.cookie && { cookie: this.cookie }), ...(method !== "GET" && { "sec-fetch-site": "same-origin" }), ...headers },
        ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
      }),
    );
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0]!.endsWith("=") ? "" : set.split(";")[0]!;
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text.startsWith("{") ? JSON.parse(text) : text };
  }
}

export const PASSWORD = "a long enough password";

export async function person(email: string, invite?: string): Promise<Browser> {
  const browser = new Browser();
  const reply = await browser.go("POST", "/api/signup", { email, password: PASSWORD, name: email.split("@")[0], invite });
  if (reply.status !== 200) throw new Error(reply.body.error);
  return browser;
}

export async function workspace(browser: Browser, name = "Shop", currency = "USD"): Promise<string> {
  return (await browser.go("POST", "/api/workspaces", { name, currency })).body.workspace;
}

const BUDGETS = new Map(sample("2026-12-24").campaigns.map((c) => [c.campaign, c.dailyBudget]));

/** The sample shop, as Meta and the others would export it. */
export function toCsv(rows: Row[], currency = "USD"): string {
  return [
    `Channel,Campaign name,Ad set name,Ad name,Day,Amount spent (${currency}),Impressions,Link clicks,Purchases,Purchases conversion value,Campaign Budget`,
    ...rows.map((r) => [r.platform, `"${r.campaign}"`, r.adset, `"${r.ad}"`, r.from, r.spend, r.impressions, r.clicks, r.conversions, r.revenue, BUDGETS.get(r.campaign) ?? ""].join(",")),
  ].join("\n");
}

export const sampleCsv = () => toCsv(sample("2026-12-24").rows);
