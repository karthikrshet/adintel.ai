import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { handle, routes } from "@/server/api";
import { database, schema } from "@/server/db";
import { open, seal } from "@/server/crypto";
import { Browser, empty, PASSWORD, person, sampleCsv, setEnv, toCsv, workspace } from "./helpers";
import { sample, SAMPLE_SETTINGS } from "@/engine";
import { newPassword } from "../scripts/new-password.mjs";

beforeEach(async () => {
  setEnv();
  await empty();
});
const day = (campaign: string, spend = 10, date = "2026-12-01") => `Day,Campaign,Cost,Impr.,Clicks,Conversions,Conv. value\n${date},${campaign},${spend},1000,50,2,60`;

describe("accounts", () => {
  it("the first person may sign up, the next one needs an invitation", async () => {
    const owner = await person("me@example.com");
    expect((await owner.go("GET", "/api/me")).body).toMatchObject({ user: { email: "me@example.com" }, signup: false });
    await expect(person("stranger@example.com")).rejects.toThrow("need an invitation");
    const id = await workspace(owner);
    const { link } = (await owner.go("POST", `/api/w/${id}/invites`, { role: "viewer" })).body;
    const invite = new URL(link).searchParams.get("invite")!;
    expect((await new Browser().go("GET", `/api/me?invite=${invite}`)).body).toMatchObject({ signup: true, invite: { workspace: "Shop", role: "viewer" } });
    const guest = await person("guest@example.com", invite);
    expect((await guest.go("GET", "/api/me")).body.workspaces).toEqual([{ id, name: "Shop", role: "viewer" }]);
    await expect(person("third@example.com", invite)).rejects.toThrow("need an invitation");
  });
  it("one invitation for two people at the same moment lets one of them in", async () => {
    setEnv({ ALLOW_SIGNUP: "1" });
    const [owner, a, b] = [await person("o@example.com"), await person("a@example.com"), await person("b@example.com")];
    const id = await workspace(owner);
    const invite = new URL((await owner.go("POST", `/api/w/${id}/invites`, { role: "editor" })).body.link).searchParams.get("invite");
    const replies = await Promise.all([a, b].map((x) => x.go("POST", "/api/invites/accept", { invite })));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 404]);
  });
  it("changes a password, and logs out everybody else", async () => {
    const one = await person("asha@example.com");
    const two = new Browser();
    await two.go("POST", "/api/login", { email: "asha@example.com", password: PASSWORD });
    const next = "another long password";
    expect((await one.go("POST", "/api/password", { old: "wrong", password: next })).status).toBe(422);
    expect((await one.go("POST", "/api/password", { old: PASSWORD, password: "short" })).status).toBe(422);
    expect((await two.go("GET", "/api/me")).body.user).not.toBeNull();
    expect((await one.go("POST", "/api/password", { old: PASSWORD, password: next })).status).toBe(200);
    expect((await one.go("GET", "/api/me")).body).toMatchObject({ user: { email: "asha@example.com" }, hasPassword: true });
    expect((await two.go("GET", "/api/me")).body.user).toBeNull();
    expect((await two.go("POST", "/api/login", { email: "asha@example.com", password: PASSWORD })).status).toBe(401);
    expect((await two.go("POST", "/api/login", { email: "asha@example.com", password: next })).status).toBe(200);
  });

  it("the person who runs the server can give somebody a new password", async () => {
    const browser = await person("asha@example.com");
    const db = await database();
    const query = async (text: string, values: string[]) => (await db.execute(sql.raw(text.replace(/\$(\d)/g, (_, n: string) => `'${values[Number(n) - 1]}'`)))) as unknown as { rows: { id: string }[] };
    expect(await newPassword(query, "nobody@example.com")).toBeNull();
    const password = (await newPassword(query, "Asha@Example.com"))!;
    expect(password.length).toBeGreaterThan(15);
    expect((await browser.go("GET", "/api/me")).body.user).toBeNull();
    expect((await browser.go("POST", "/api/login", { email: "asha@example.com", password })).status).toBe(200);
  });

  it("login, logout, and logout everywhere", async () => {
    const one = await person("me@example.com");
    const two = new Browser();
    expect((await two.go("POST", "/api/login", { email: "ME@example.com", password: "wrong password" })).body.error).toBe("Email or password is wrong.");
    expect((await two.go("POST", "/api/login", { email: "nobody@example.com", password: "wrong password" })).body.error).toBe("Email or password is wrong.");
    const reply = await two.go("POST", "/api/login", { email: "ME@example.com", password: PASSWORD });
    expect(reply.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);
    await two.go("POST", "/api/logout?everywhere=1");
    expect((await one.go("GET", "/api/me")).body.user).toBeNull();
  });
  it("uses a protected cookie behind https", async () => {
    setEnv({ APP_URL: "https://ads.example.com" });
    const reply = await new Browser().go("POST", "/api/signup", { email: "a@example.com", password: PASSWORD, name: "A" });
    expect(reply.headers.get("set-cookie")).toMatch(/^__Host-adintel=.*; Secure$/);
  });
  it("stops guessing, for each account", async () => {
    await person("me@example.com");
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await new Browser().go("POST", "/api/login", { email: "me@example.com", password: "guess" }, { "x-forwarded-for": `10.0.0.${i}` })).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });
  it("stores no password and no cookie", async () => {
    const me = await person("me@example.com");
    const db = await database();
    const dump = JSON.stringify([await db.select().from(schema.users), await db.select().from(schema.sessions)]);
    expect(dump).not.toContain(PASSWORD);
    expect(dump).not.toContain(me.cookie.split("=")[1]);
  });
  it("an old session is worth nothing", async () => {
    const me = await person("me@example.com");
    await (await database()).update(schema.sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await me.go("GET", "/api/me")).body.user).toBeNull();
  });
  it("deleting the account deletes the data, but does not leave others without an owner", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    const invite = new URL((await me.go("POST", `/api/w/${id}/invites`, { role: "editor" })).body.link).searchParams.get("invite")!;
    const other = await person("other@example.com", invite);
    expect((await me.go("DELETE", "/api/me", { email: "wrong@example.com" })).status).toBe(422);
    expect((await me.go("DELETE", "/api/me", { email: "me@example.com" })).body.error).toContain("only owner");
    const { people } = (await me.go("GET", `/api/w/${id}/people`)).body;
    await me.go("PATCH", `/api/w/${id}/people/${people[1].id}`, { role: "owner" });
    expect((await me.go("DELETE", "/api/me", { email: "me@example.com" })).status).toBe(200);
    expect((await other.go("GET", `/api/w/${id}`)).body.workspace.role).toBe("owner");
    await other.go("DELETE", "/api/me", { email: "other@example.com" });
    expect(await (await database()).select().from(schema.workspaces)).toEqual([]);
  });
});

describe("who may do what", () => {
  const paths = Object.entries(routes).filter(([name]) => name.includes("/api/w/:id"));
  it("a stranger finds nothing, and somebody without a login gets nothing", async () => {
    setEnv({ ALLOW_SIGNUP: "1" });
    const [owner, stranger] = [await person("o@example.com"), await person("s@example.com")];
    const id = await workspace(owner);
    expect(paths.length).toBeGreaterThan(20);
    for (const [name] of paths) {
      const [method, path] = name.split(" ") as [string, string];
      const real = path.replace(":id", id).replace(":item", id).replace(":platform", "meta");
      const body = method === "GET" ? undefined : {};
      expect([name, (await stranger.go(method, real, body)).status]).toEqual([name, 404]);
      expect([name, (await new Browser().go(method, real, body)).status]).toEqual([name, 401]);
    }
  });
  it("viewers look, editors work, owners manage", async () => {
    const owner = await person("o@example.com");
    const id = await workspace(owner);
    const join = async (role: string) => person(`${role}@example.com`, new URL((await owner.go("POST", `/api/w/${id}/invites`, { role })).body.link).searchParams.get("invite")!);
    const rank = { viewer: 0, editor: 1, owner: 2 } as const;
    const people = { viewer: await join("viewer"), editor: await join("editor") };
    for (const [name, route] of paths) {
      const [method, path] = name.split(" ") as [string, string];
      const real = path.replace(":id", id).replace(":item", crypto.randomUUID()).replace(":platform", "meta");
      for (const role of ["viewer", "editor"] as const) {
        if (rank[role] >= rank[route.who as keyof typeof rank]) continue;
        expect([name, role, (await people[role].go(method, real, method === "GET" ? undefined : {})).status]).toEqual([name, role, 403]);
      }
    }
    const { people: list } = (await owner.go("GET", `/api/w/${id}/people`)).body;
    const editor = list.find((p: { role: string }) => p.role === "editor").id;
    expect((await people.viewer.go("DELETE", `/api/w/${id}/people/${editor}`)).status).toBe(403);
    expect((await people.editor.go("DELETE", `/api/w/${id}/people/${editor}`)).status).toBe(200);
    expect((await people.editor.go("GET", `/api/w/${id}`)).status).toBe(404);
  });
  it("there is always an owner, also if two leave at the same moment", async () => {
    const owner = await person("o@example.com");
    const id = await workspace(owner);
    const second = await person("p@example.com", new URL((await owner.go("POST", `/api/w/${id}/invites`, { role: "owner" })).body.link).searchParams.get("invite")!);
    const { people } = (await owner.go("GET", `/api/w/${id}/people`)).body;
    const replies = await Promise.all([owner.go("DELETE", `/api/w/${id}/people/${people[0].id}`), second.go("DELETE", `/api/w/${id}/people/${people[1].id}`)]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("refuses what comes from another website", async () => {
    const me = await person("me@example.com");
    expect((await me.go("POST", "/api/workspaces", { name: "x", currency: "USD" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    const old = await handle(new Request("http://localhost:3000/api/workspaces", { method: "POST", headers: { origin: "https://evil.example", cookie: me.cookie, "content-type": "application/json" }, body: "{}" }));
    expect(old.status).toBe(403);
  });
});

describe("data", () => {
  it("loads an export, and shows the same as the engine", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    await me.go("PATCH", `/api/w/${id}`, { settings: SAMPLE_SETTINGS });
    const loaded = await me.go("POST", `/api/w/${id}/import`, { name: "ads.csv", text: sampleCsv() });
    expect(loaded.body).toMatchObject({ rows: sample("2026-12-24").rows.length, skipped: [] });
    const view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.analysis.campaigns.find((c: { campaign: string }) => c.campaign.startsWith("Linen")).diagnosis.cause).toBe("page");
    expect(view.brief.title).toBe("6 things to do today");
  });
  it("the same file twice changes nothing, and a newer one replaces the numbers", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    for (const spend of [10, 10, 12]) await me.go("POST", `/api/w/${id}/import`, { name: `a${spend}.csv`, text: day("A", spend) });
    const view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.analysis.now.spend).toBe(12);
    expect(view.imports.map((i: { name: string }) => i.name)).toEqual(["a12.csv"]);
  });
  it("an import can be taken back", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    await me.go("POST", `/api/w/${id}/import`, { name: "a.csv", text: day("A") });
    await me.go("POST", `/api/w/${id}/import`, { name: "b.csv", text: day("B") });
    const { imports } = (await me.go("GET", `/api/w/${id}`)).body;
    expect((await me.go("DELETE", `/api/w/${id}/imports/${imports[0].id}`)).status).toBe(200);
    const view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.analysis.campaigns.map((c: { campaign: string }) => c.campaign)).toEqual(["A"]);
    expect((await me.go("DELETE", `/api/w/${id}/imports/${imports[0].id}`)).status).toBe(404);
  });
  it("does not mix currencies", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    const { rows } = sample("2026-12-24");
    await me.go("POST", `/api/w/${id}/import`, { name: "inr.csv", text: toCsv(rows.slice(0, 5), "INR") });
    expect((await me.go("GET", `/api/w/${id}`)).body.workspace.settings.currency).toBe("INR");
    expect((await me.go("POST", `/api/w/${id}/import`, { name: "usd.csv", text: toCsv(rows.slice(0, 5), "USD") })).body.error).toContain("another workspace");
    expect((await me.go("PATCH", `/api/w/${id}`, { settings: { ...SAMPLE_SETTINGS, currency: "EUR" } })).body.error).toContain("does not convert");
  });
  it("asks for the days if the file has none, and never invents them", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    const file = { name: "x.csv", text: "Campaign,Cost,Clicks\nA,100,50" };
    expect((await me.go("POST", `/api/w/${id}/import`, file)).body.error).toContain("which days");
    await me.go("POST", `/api/w/${id}/import`, { ...file, from: "2026-12-01", to: "2026-12-14" });
    expect(await (await database()).select().from(schema.metrics)).toHaveLength(1);
    expect((await me.go("GET", `/api/w/${id}`)).body.analysis.daily).toBe(false);
  });
  it.each([
    ["not json", 400], ["[]", 422], ['{"name":"x","text":""}', 422], ['{"name":"x","text":"hello"}', 422],
  ])("refuses %s", async (text, status) => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    expect((await me.go("POST", `/api/w/${id}/import`, text)).status).toBe(status);
  });
  it("exports without formulas that Excel would run", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    await me.go("POST", `/api/w/${id}/import`, { name: "a.csv", text: day('"=HYPERLINK(""http://x"")"') });
    const reply = await me.go("GET", `/api/w/${id}/export`);
    expect(reply.body).toContain(`"'=HYPERLINK(""http://x"")"`);
  });
});

describe("decisions", () => {
  const setup = async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    await me.go("PATCH", `/api/w/${id}`, { settings: SAMPLE_SETTINGS });
    await me.go("POST", `/api/w/${id}/import`, { name: "ads.csv", text: sampleCsv() });
    return { me, id };
  };
  const broad = { platform: "META", campaign: "Broad test, home textiles" };
  it("are remembered with the advice, once, and can be taken back", async () => {
    const { me, id } = await setup();
    const replies = await Promise.all([1, 2].map(() => me.go("POST", `/api/w/${id}/decisions`, { ...broad, answer: "done" })));
    expect(replies.map((r) => r.status)).toContain(200);
    let view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.answers).toHaveLength(1);
    expect(view.answers[0]).toMatchObject({ kind: "stop", step: -1, answer: "done", day: "2026-12-24", by: "me" });
    expect(view.brief.title).toBe("5 things to do today");
    expect(view.outcomes[0].verdict).toBe("waiting");
    expect((await me.go("POST", `/api/w/${id}/decisions`, { ...broad, answer: "no" })).status).toBe(409);
    await me.go("DELETE", `/api/w/${id}/decisions`, { ...broad, day: "2026-12-24" });
    view = (await me.go("GET", `/api/w/${id}`)).body;
    expect(view.answers).toHaveLength(0);
  });
  it("shows a week later whether it worked", async () => {
    const { me, id } = await setup();
    await me.go("POST", `/api/w/${id}/decisions`, { ...broad, answer: "done" });
    const later = sample("2026-12-31").rows.filter((r) => r.from > "2026-12-24" && r.campaign !== broad.campaign);
    await me.go("POST", `/api/w/${id}/import`, { name: "next.csv", text: toCsv(later) });
    const { outcomes } = (await me.go("GET", `/api/w/${id}`)).body;
    expect(outcomes[0]).toMatchObject({ verdict: "better", days: 7 });
    expect(outcomes[0].profit).toBeGreaterThan(200);
  });
  it("cannot be made for a campaign that is not there", async () => {
    const { me, id } = await setup();
    expect((await me.go("POST", `/api/w/${id}/decisions`, { platform: "META", campaign: "Nothing", answer: "done" })).status).toBe(409);
  });
  it("questions are answered without an AI", async () => {
    const { me, id } = await setup();
    expect((await me.go("POST", `/api/w/${id}/ask`, { question: "Where do I lose money?" })).body).toMatchObject({ by: "engine", understood: true });
    expect((await me.go("POST", `/api/w/${id}/copy`, { platform: "META", headline: "x", text: "y" })).status).toBe(409);
  });
});

describe("the server", () => {
  it("keeps secrets sealed, each for its own workspace", () => {
    const sealed = seal("token", "a:META");
    expect(sealed).not.toContain("token");
    expect(open(sealed, "a:META")).toBe("token");
    expect(() => open(sealed, "b:META")).toThrow();
    process.env.SECRET_KEY = "";
    setEnv({ SECRET_KEY: "short", NODE_ENV: "production" });
    expect(() => seal("x", "a")).toThrow("at least 32 characters");
    setEnv({ NODE_ENV: "test" });
  });
  it("does not tell strangers what broke", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    const db = await database();
    await db.execute(sql`alter table imports rename to gone`);
    const quiet = console.error;
    console.error = () => undefined;
    const reply = await me.go("GET", `/api/w/${id}`);
    console.error = quiet;
    await db.execute(sql`alter table gone rename to imports`);
    expect(reply.status).toBe(500);
    expect(reply.body.error).toMatch(/^Something went wrong on our side\. \(\w{8}\)$/);
  });
  it("knows its addresses", async () => {
    const browser = new Browser();
    expect((await browser.go("GET", "/api/health")).body).toEqual({ ok: true });
    expect((await browser.go("GET", "/api/nothing")).status).toBe(404);
    expect((await browser.go("PUT", "/api/health")).status).toBe(405);
    expect((await browser.go("GET", "/api/w/1' or '1'='1")).status).toBe(404);
  });
  it("a workspace is gone completely", async () => {
    const me = await person("me@example.com");
    const id = await workspace(me);
    await me.go("POST", `/api/w/${id}/import`, { name: "a.csv", text: day("A") });
    expect((await me.go("DELETE", `/api/w/${id}`, { name: "wrong" })).status).toBe(422);
    await me.go("DELETE", `/api/w/${id}`, { name: "Shop" });
    const db = await database();
    expect(await db.select().from(schema.metrics).where(eq(schema.metrics.workspaceId, id))).toEqual([]);
  });
});
