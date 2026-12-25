/** Answers in the form that the documentation of Meta, Google, OpenAI, Anthropic and Slack describes. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, analyse, sample, SAMPLE_SETTINGS } from "@/engine";
import { today } from "@/engine/days";
import { answer, facts, inventedNumbers } from "@/server/ai";
import { database, schema } from "@/server/db";
import { waits } from "@/server/platforms";
import { dailyRun, toSlack } from "@/server/sync";
import { Browser, empty, person, setEnv, workspace } from "./helpers";
import { brief } from "@/engine/brief";

type Handler = (url: URL, init: RequestInit) => unknown;
let calls: { url: URL; init: RequestInit }[] = [];
let handler: Handler;
class Status {
  constructor(readonly status: number, readonly body: unknown) {}
}

const KEYS = { META_APP_ID: "app", META_APP_SECRET: "app-secret", GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "client-secret", GOOGLE_ADS_DEVELOPER_TOKEN: "developer", CRON_SECRET: "a-long-enough-cron-secret" };
beforeEach(async () => {
  waits.first = 1;
  setEnv(KEYS);
  await empty();
  calls = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    const result = handler(url, init);
    return result instanceof Status ? Response.json(result.body, { status: result.status }) : Response.json(result);
  });
});
afterEach(() => void vi.unstubAllGlobals());

const yesterday = addDays(today(), -1);
const insight = (ad: string, date: string, over = {}) => ({
  campaign_name: "Linen", adset_name: "Women", ad_name: ad, date_start: date, date_stop: date, spend: "12.50", impressions: "1000", reach: "800", inline_link_clicks: "30",
  actions: [{ action_type: "link_click", value: "30" }, { action_type: "omni_purchase", value: "2" }, { action_type: "purchase", value: "2" }],
  action_values: [{ action_type: "omni_purchase", value: "90.5" }, { action_type: "purchase", value: "90.5" }], ...over,
});

const metaServer = (over: Handler = () => undefined): Handler => (url, init) => {
  const special = over(url, init);
  if (special !== undefined) return special;
  const path = url.pathname.replace(/^\/v[\d.]+\//, "");
  if (path === "oauth/access_token") return { access_token: url.searchParams.get("grant_type") ? "long-token" : "short-token", expires_in: 5_184_000 };
  if (path === "me/adaccounts") return { data: [{ account_id: "123", name: "Shop", currency: "USD", account_status: 1 }, { account_id: "9", name: "Closed", currency: "USD", account_status: 2 }] };
  if (path === "act_123/insights") {
    const { until } = JSON.parse(url.searchParams.get("time_range")!);
    if (until !== yesterday) return { data: [] };
    return url.searchParams.get("after") ? { data: [insight("B", yesterday)], paging: { cursors: { after: "end" } } } : { data: [insight("A", yesterday)], paging: { cursors: { after: "next" }, next: "https://graph.facebook.com/next" } };
  }
  if (path === "act_123/campaigns") return { data: [{ id: "1", name: "Linen", effective_status: "ACTIVE" }] };
  if (path === "act_123/adsets") return { data: [{ campaign_id: "1", effective_status: "ACTIVE", daily_budget: "2500" }, { campaign_id: "1", effective_status: "PAUSED", daily_budget: "9900" }] };
  if (path === "act_123") return { currency: "USD" };
  throw new Error(`Not expected: ${url}`);
};

async function connect(platform: "meta" | "google", account: string) {
  const me = await person("me@example.com");
  const id = await workspace(me);
  const start = await me.go("GET", `/api/w/${id}/connect/${platform}/start`);
  const dialog = new URL(start.headers.get("location")!);
  const back = `/api/oauth/${platform === "meta" ? "meta" : "google-ads"}/callback?code=c&state=${dialog.searchParams.get("state")}`;
  const landed = await me.go("GET", back);
  expect(landed.headers.get("location")).toBe(`/w/${id}?view=data&choose=${platform}`);
  await me.go("PUT", `/api/w/${id}/connect/${platform}`, { account });
  return { me, id, dialog, back };
}

describe("Meta", () => {
  it("connects, reads all pages, and counts every purchase once", async () => {
    handler = metaServer();
    const { me, id, dialog } = await connect("meta", "123");
    expect(dialog.searchParams.get("scope")).toBe("ads_read");
    expect((await me.go("GET", `/api/w/${id}/connect/meta`)).body.accounts).toEqual([{ id: "123", name: "Shop", currency: "USD" }]);
    expect((await me.go("POST", `/api/w/${id}/connect/meta/sync`)).body).toEqual({ rows: 2 });
    const view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.analysis.now).toMatchObject({ spend: 25, clicks: 60, conversions: 4, revenue: 181 });
    expect(view.analysis.campaigns[0]).toMatchObject({ campaign: "Linen", status: "ACTIVE", dailyBudget: 25 });
    expect(view.connections[0]).toMatchObject({ platform: "META", accountName: "Shop", error: null });
  });
  it("sends the token in a header, signed, and stores it encrypted", async () => {
    handler = metaServer();
    const { me, id } = await connect("meta", "123");
    await me.go("POST", `/api/w/${id}/connect/meta/sync`);
    const call = calls.find((c) => c.url.pathname.endsWith("/insights"))!;
    expect(call.url.href).not.toContain("long-token");
    expect(new Headers(call.init.headers).get("authorization")).toBe("Bearer long-token");
    expect(call.url.searchParams.get("appsecret_proof")).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(await (await database()).select().from(schema.connections))).not.toContain("long-token");
  });
  it("tries again when Meta is busy", async () => {
    let busy = 2;
    handler = metaServer((url) => (url.pathname.endsWith("/insights") && busy-- > 0 ? new Status(400, { error: { message: "limit", code: 17 } }) : undefined));
    const { me, id } = await connect("meta", "123");
    expect((await me.go("POST", `/api/w/${id}/connect/meta/sync`)).status).toBe(200);
  });
  it("keeps the old numbers if something fails, says what, and is free for the next try", async () => {
    let broken = false;
    handler = metaServer((url) => (broken && url.pathname.endsWith("/campaigns") ? new Status(400, { error: { message: "Unsupported request", code: 100 } }) : undefined));
    const { me, id } = await connect("meta", "123");
    await me.go("POST", `/api/w/${id}/connect/meta/sync`);
    broken = true;
    expect((await me.go("POST", `/api/w/${id}/connect/meta/sync`)).body.error).toBe("Meta says: Unsupported request");
    const view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.analysis.now.spend).toBe(25);
    expect(view.connections[0].error).toContain("Unsupported request");
    broken = false;
    expect((await me.go("POST", `/api/w/${id}/connect/meta/sync`)).status).toBe(200);
  });
  it("asks to connect again when the token has ended", async () => {
    let ended = false;
    handler = metaServer(() => (ended ? new Status(400, { error: { message: "expired", code: 190 } }) : undefined));
    const { me, id } = await connect("meta", "123");
    ended = true;
    expect((await me.go("POST", `/api/w/${id}/connect/meta/sync`)).body.error).toContain("Connect the account again");
  });
  it("does not keep a renamed campaign next to its new name", async () => {
    let name = "Linen";
    handler = metaServer((url) => {
      if (url.pathname.endsWith("/insights") && url.searchParams.get("time_range")!.includes(`"until":"${yesterday}"`)) return { data: [insight("A", yesterday, { campaign_name: name })] };
      return undefined;
    });
    const { me, id } = await connect("meta", "123");
    await me.go("POST", `/api/w/${id}/connect/meta/sync`);
    name = "Linen 2027";
    await me.go("POST", `/api/w/${id}/connect/meta/sync`);
    const view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.analysis.campaigns.map((c: { campaign: string }) => c.campaign)).toEqual(["Linen 2027"]);
    expect(view.imports).toHaveLength(1);
  });
  it("two syncs at the same moment: one runs", async () => {
    handler = metaServer();
    const { me, id } = await connect("meta", "123");
    const replies = await Promise.all([1, 2].map(() => me.go("POST", `/api/w/${id}/connect/meta/sync`)));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("a login link works once, and only for the one who started it", async () => {
    handler = metaServer();
    setEnv({ ...KEYS, ALLOW_SIGNUP: "1" });
    const { me, id, back } = await connect("meta", "123");
    expect((await me.go("GET", back)).headers.get("location")).toContain("/problem?why=This%20link%20is%20too%20old");
    const dialog = new URL((await me.go("GET", `/api/w/${id}/connect/meta/start`)).headers.get("location")!);
    const other = await person("other@example.com");
    const reply = await other.go("GET", `/api/oauth/meta/callback?code=c&state=${dialog.searchParams.get("state")}`);
    expect(reply.headers.get("location")).toContain("another%20account");
  });
  it("is not offered without keys, and never shows invented campaigns", async () => {
    setEnv();
    const me = await person("me@example.com");
    const id = await workspace(me);
    expect((await me.go("GET", `/api/w/${id}`)).body.available).toEqual({ META: false, GOOGLE: false });
    expect((await me.go("GET", `/api/w/${id}/connect/meta/start`)).body.error).toContain("not set up");
  });
});

describe("Google Ads", () => {
  const googleServer: Handler = (url, init) => {
    if (url.hostname === "oauth2.googleapis.com") return { access_token: "access", ...(String(init.body).includes("authorization_code") && { refresh_token: "refresh" }) };
    if (url.pathname.endsWith("listAccessibleCustomers")) return { resourceNames: ["customers/111", "customers/222", "customers/333"] };
    const { query } = JSON.parse(String(init.body));
    const customer = url.pathname.split("/")[3];
    if (query.includes("FROM customer")) return customer === "333" ? new Status(403, [{ error: { message: "not enabled" } }]) : [{ results: [{ customer: { descriptiveName: `Account ${customer}`, currencyCode: "USD", manager: customer === "222" } }] }];
    const line = (cost: string) => ({ campaign: { name: "Brand", status: "ENABLED" }, campaignBudget: { amountMicros: "50000000" }, segments: { date: yesterday }, metrics: { costMicros: cost, impressions: "100", clicks: "9", conversions: 1.5, conversionsValue: 80 } });
    return [{ results: [line("12340000")] }, { results: [{ ...line("1000000"), campaign: { name: "Shop", status: "PAUSED" } }] }];
  };
  it("uses a fresh access token, and reads every part of the stream", async () => {
    handler = googleServer;
    const { me, id, dialog } = await connect("google", "111");
    expect(dialog.searchParams.get("code_challenge_method")).toBe("S256");
    expect((await me.go("GET", `/api/w/${id}/connect/google`)).body.accounts).toEqual([{ id: "111", name: "Account 111", currency: "USD" }]);
    await me.go("POST", `/api/w/${id}/connect/google/sync`);
    const call = calls.find((c) => c.url.pathname.endsWith("searchStream"))!;
    expect(new Headers(call.init.headers).get("authorization")).toBe("Bearer access");
    const { analysis } = (await me.go("GET", `/api/w/${id}`)).body;
    expect(analysis.now).toMatchObject({ spend: 13.34, conversions: 3 });
    expect(analysis.campaigns.find((c: { campaign: string }) => c.campaign === "Brand").dailyBudget).toBe(50);
  });
  it("logs people in, but not into an account with a password", async () => {
    const claims = { aud: "client", iss: "https://accounts.google.com", exp: Date.now() / 1000 + 600, sub: "g1", email: "ann@example.com", email_verified: true, name: "Ann" };
    let sent: object = claims;
    handler = () => ({ access_token: "a", id_token: `x.${Buffer.from(JSON.stringify(sent)).toString("base64url")}.y` });
    const login = async () => {
      const browser = new Browser();
      const start = new URL((await browser.go("GET", "/api/oauth/google/start")).headers.get("location")!);
      return { browser, reply: await browser.go("GET", `/api/oauth/google/callback?code=c&state=${start.searchParams.get("state")}`) };
    };
    const first = await login();
    expect(first.reply.headers.get("location")).toBe("/start");
    expect((await first.browser.go("GET", "/api/me")).body.user.email).toBe("ann@example.com");
    for (const wrong of [{ aud: "other" }, { email_verified: false }, { exp: 1 }, { iss: "https://evil.example" }]) {
      sent = { ...claims, ...wrong };
      expect((await login()).reply.headers.get("location")).toContain("did%20not%20confirm");
    }
    await empty();
    await person("ann@example.com");
    sent = claims;
    expect((await login()).reply.headers.get("location")).toContain("with%20the%20password");
  });
});

describe("the daily run", () => {
  it("syncs what is due once a day, keeps a brief, and tells Slack", async () => {
    let slack = "";
    handler = metaServer((url, init) => (url.hostname === "hooks.slack.com" ? ((slack = String(init.body)), {}) : undefined));
    const { me, id } = await connect("meta", "123");
    expect((await me.go("PATCH", `/api/w/${id}`, { slack: "https://evil.example/hook" })).status).toBe(422);
    expect((await me.go("PATCH", `/api/w/${id}`, { slack: "https://hooks.slack.com/services/T0/B0/xyz" })).status).toBe(200);
    const cron = (secret: string) => new Browser().go("GET", "/api/cron", undefined, { authorization: `Bearer ${secret}` });
    expect((await cron("wrong")).status).toBe(401);
    expect((await cron(KEYS.CRON_SECRET)).body).toEqual({ synced: 1, briefs: 1, failed: 0, left: 0 });
    expect(slack).toContain(`Open AdIntel`);
    expect((await dailyRun()).synced).toBe(0);
    expect((await me.go("GET", `/api/w/${id}/briefs`)).body.briefs).toHaveLength(1);
  });
  it("a campaign name cannot call everybody in Slack", async () => {
    let sent = "";
    handler = (_, init) => ((sent = String(init.body)), {});
    const { rows, campaigns } = sample("2026-12-24");
    const b = brief(analyse(rows.map((r) => ({ ...r, campaign: `<!channel> ${r.campaign}` })), campaigns, SAMPLE_SETTINGS)!);
    await toSlack("https://hooks.slack.com/services/T0/B0/xyz", "Shop", b, "http://x");
    expect(sent).not.toContain("<!channel>");
  });
});

describe("the AI", () => {
  const { rows, campaigns } = sample("2026-12-24");
  const a = analyse(rows, campaigns, SAMPLE_SETTINGS)!;
  const say = (text: string) => ({ choices: [{ message: { content: text } }] });
  it("may answer with numbers that are in the data", async () => {
    setEnv({ AI_PROVIDER: "openai", AI_MODEL: "m", AI_API_KEY: "k" });
    handler = () => say("Linen shirts, search fell from 5.33x to 2.83x, because only 2.0% of the clicks buy.");
    expect(await answer(a, "Why?")).toMatchObject({ by: "ai", campaigns: ["GOOGLE:Linen shirts, search"] });
  });
  it("is not shown if it invents a number", async () => {
    setEnv({ AI_PROVIDER: "openai", AI_MODEL: "m", AI_API_KEY: "k" });
    handler = () => say("Raise the budget by 35% and you earn $12,400 more.");
    const reply = await answer(a, "What should I scale?");
    expect(reply).toMatchObject({ by: "engine" });
    expect(reply.note).toContain("35, 12400");
    expect(reply.text).toContain("Visitors of the last 14 days");
  });
  it("the engine answers if the AI does not, for every provider", async () => {
    for (const provider of ["openai", "anthropic", "google"]) {
      setEnv({ AI_PROVIDER: provider, AI_MODEL: "m", AI_API_KEY: "k" });
      handler = () => new Status(500, {});
      expect((await answer(a, "Why did it change?")).note).toContain("did not answer");
      handler = () => (provider === "anthropic" ? { content: [{ type: "text", text: "All good." }] } : provider === "google" ? { candidates: [{ content: { parts: [{ text: "All good." }] } }] } : say("All good."));
      expect((await answer(a, "Why did it change?")).by).toBe("ai");
    }
  });
  it("sees numbers however they are written", () => {
    expect(inventedNumbers("It costs ₹1,20,000 and 5 campaigns", "₹1,20,000")).toEqual([]);
    expect(inventedNumbers("It is 4.10x", "4.1x")).toEqual([]);
    expect(inventedNumbers("about 40%", "39.6%")).toEqual(["40"]);
    expect(facts(a)).toContain("Linen shirts, search");
  });
  it("its ad texts go through the same check, and may not add numbers", async () => {
    setEnv({ AI_PROVIDER: "openai", AI_MODEL: "m", AI_API_KEY: "k" });
    handler = () => say('Here: [{"idea":"Direct","headline":"Are you overweight?","text":"Lose 10 kg in 3 weeks. Shop now."}]');
    const me = await person("me@example.com");
    const id = await workspace(me);
    const { variants } = (await me.go("POST", `/api/w/${id}/copy`, { platform: "META", headline: "Linen", text: "Shop linen shirts." })).body;
    expect(variants[0].findings.map((f: { title: string }) => f.title)).toEqual(expect.arrayContaining(["A number that is not in your text", "Talks about something personal of the reader"]));
    handler = () => say("sorry");
    expect((await me.go("POST", `/api/w/${id}/copy`, { platform: "META", headline: "Linen", text: "Shop." })).status).toBe(502);
  });
});
