/**
 * The whole API as one table. Every line says who may call it, and what a valid request looks like.
 * `handle` takes a normal Request, so tests can call it without a server.
 */
import { z } from "zod";
import { PLATFORMS, type Settings } from "../engine/types";
import { aiReady, env, NotConfigured } from "./env";
import { database, ping, schema } from "./db";
import { same } from "./crypto";
import { limit } from "./limits";
import { Problem } from "./problem";
import { acceptInvite, changePassword, createWorkspace, endSession, findInvite, hasPassword, logIn, noCookie, signUp, startSession, whoIs, type User } from "./auth";
import { finishOAuth, googleUser, startOAuth } from "./oauth";
import { answer, writeVariants } from "./ai";
import { accounts, available, chooseAccount, connect, dailyRun, disconnect, sync, toSlack } from "./sync";
import * as ws from "./workspace";
import type { Role } from "./schema";
import { brief as makeBrief } from "../engine/brief";

interface Context {
  request: Request;
  url: URL;
  params: Record<string, string>;
  user: User;
}
type Result = Response | object | null;

const text = (max: number) => z.string().trim().min(1).max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "is not a day");
const email = z.email().max(200);
const password = z.string().min(10, "needs at least 10 characters").max(200);
const currency = z.string().regex(/^[A-Z]{3}$/).refine((c) => Intl.supportedValuesOf("currency").includes(c), "is not a currency");
const role = z.enum(["owner", "editor", "viewer"]);
const platform = z.enum(PLATFORMS);

export const SettingsShape = z.object({
  currency,
  goal: z.enum(["roas", "cpa"]),
  target: z.number().positive().max(1e9).nullable(),
  margin: z.number().min(0.01).max(1),
  window: z.union([z.literal(7), z.literal(14), z.literal(28)]),
  skipDays: z.number().int().min(0).max(7),
  maxStep: z.number().min(0.05).max(0.5),
  nextRupee: z.number().min(0.3).max(1),
}) satisfies z.ZodType<Settings>;

const MAX_BODY = 25 * 1024 * 1024;

async function body<T>(request: Request, shape: z.ZodType<T>, max = 64 * 1024): Promise<T> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) throw new Problem(415, "Send JSON, please.");
  if (Number(request.headers.get("content-length") ?? 0) > max) throw new Problem(413, "This is too large.");
  const raw = await request.text();
  if (raw.length > max) throw new Problem(413, "This is too large.");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Problem(400, "This is no valid JSON.");
  }
  const parsed = shape.safeParse(value);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    const name = first.path.join(" ") || "The request";
    throw new Problem(422, `${name[0]!.toUpperCase()}${name.slice(1)} ${/^(needs|is not)/.test(first.message) ? first.message : "is not valid"}.`);
  }
  return parsed.data;
}

const address = (request: Request) => (request.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "here";
const go = (to: string, cookie?: string) => new Response(null, { status: 303, headers: { location: to, ...(cookie && { "set-cookie": cookie }) } });
const withCookie = (data: object, cookie: string) => Response.json(data, { headers: { "set-cookie": cookie, "cache-control": "no-store" } });

const linked = (value: string | undefined): "META" | "GOOGLE" => {
  const found = { meta: "META", google: "GOOGLE" }[value ?? ""] as "META" | "GOOGLE" | undefined;
  if (!found) throw new Problem(404, "This platform cannot be connected. Use its CSV export.");
  if (!available()[found]) throw new Problem(409, "This connection is not set up on this server. You can still use CSV exports.");
  return found;
};

type Open = { who: "anyone"; run: (c: Omit<Context, "user"> & { user: User | null }) => Promise<Result> };
type Personal = { who: "user"; run: (c: Context) => Promise<Result> };
type Inside = { who: Role; run: (c: Context & { access: ws.Access }) => Promise<Result> };
type Route = Open | Personal | Inside;
const open = (run: Open["run"]): Route => ({ who: "anyone", run });
const personal = (run: Personal["run"]): Route => ({ who: "user", run });
const inside = (who: Role, run: Inside["run"]): Route => ({ who, run });

export const routes: Record<string, Route> = {
  "GET /api/health": open(async () => {
    await ping();
    return { ok: true };
  }),

  "GET /api/me": open(async ({ user, url }) => {
    const invite = await findInvite(url.searchParams.get("invite"));
    const db = await database();
    const someone = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
    return {
      user,
      workspaces: user ? await ws.workspacesOf(user) : [],
      invite: invite && { workspace: invite.name, role: invite.role },
      signup: env().ALLOW_SIGNUP || Boolean(invite) || !someone.length,
      hasPassword: user ? await hasPassword(user.id) : false,
      google: Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET),
      ai: aiReady(),
    };
  }),
  "DELETE /api/me": personal(async ({ request, user }) => {
    const { email: typed } = await body(request, z.object({ email }));
    if (typed.toLowerCase() !== user.email) throw new Problem(422, "This is not the email of your account.");
    await ws.removeAccount(user);
    return withCookie({ ok: true }, noCookie());
  }),
  "POST /api/signup": open(async ({ request }) => {
    const input = await body(request, z.object({ email, password, name: text(100), invite: z.string().max(100).nullish() }));
    await limit(`signup:${address(request)}`, 10, 3600);
    const user = await signUp(input);
    if (input.invite) await acceptInvite(user.id, input.invite);
    return withCookie({ user }, await startSession(user.id));
  }),
  "POST /api/login": open(async ({ request }) => {
    const input = await body(request, z.object({ email, password: z.string().max(200) }));
    // For each address, and for each account, so that neither one attacker nor many get far.
    await limit(`login:${address(request)}`, 30, 900);
    await limit(`login:${input.email.toLowerCase()}`, 10, 900);
    const user = await logIn(input.email, input.password);
    return withCookie({ user }, await startSession(user.id));
  }),
  "POST /api/logout": open(async ({ request, url }) => {
    await endSession(request, url.searchParams.get("everywhere") === "1");
    return withCookie({ ok: true }, noCookie());
  }),
  "POST /api/password": personal(async ({ request, user }) => {
    const input = await body(request, z.object({ old: z.string().max(200).default(""), password }));
    await limit(`password:${user.id}`, 10, 900);
    await changePassword(user.id, input.old, input.password);
    return withCookie({ ok: true }, await startSession(user.id));
  }),
  "POST /api/invites/accept": personal(async ({ request, user }) => {
    const { invite } = await body(request, z.object({ invite: z.string().max(100) }));
    return { workspace: await acceptInvite(user.id, invite) };
  }),

  "GET /api/oauth/google/start": open(async ({ url, request }) => {
    if (!env().GOOGLE_CLIENT_ID) throw new Problem(404, "Google login is not set up on this server.");
    await limit(`oauth:${address(request)}`, 30, 900);
    return go(await startOAuth("login", { invite: url.searchParams.get("invite") }));
  }),
  "GET /api/oauth/google/callback": open(async ({ url }) => {
    const state = await finishOAuth("login", url, null);
    const user = await googleUser(state.code, state.verifier, state.invite);
    if (state.invite) await acceptInvite(user.id, state.invite).catch(() => undefined);
    return go("/start", await startSession(user.id));
  }),
  "GET /api/oauth/meta/callback": personal(async ({ url, user }) => {
    const state = await finishOAuth("META", url, user);
    const access = await ws.enter(user, state.workspaceId!, "owner");
    await connect(access.id, "META", state.code, state.verifier);
    return go(`/w/${access.id}?view=data&choose=meta`);
  }),
  "GET /api/oauth/google-ads/callback": personal(async ({ url, user }) => {
    const state = await finishOAuth("GOOGLE", url, user);
    const access = await ws.enter(user, state.workspaceId!, "owner");
    await connect(access.id, "GOOGLE", state.code, state.verifier);
    return go(`/w/${access.id}?view=data&choose=google`);
  }),

  "POST /api/workspaces": personal(async ({ request, user }) => {
    const input = await body(request, z.object({ name: text(80), currency }));
    await limit(`workspaces:${user.id}`, 20, 3600);
    return { workspace: await createWorkspace(user.id, input.name, input.currency) };
  }),
  "GET /api/w/:id": inside("viewer", async ({ access }) => {
    const [view, imports, connections] = await Promise.all([ws.look(access.id, access.settings), ws.listImports(access.id), ws.connectionsOf(access.id)]);
    return { workspace: { id: access.id, name: access.name, role: access.role, settings: access.settings }, ...view, imports, connections, available: available(), ai: aiReady() };
  }),
  "PATCH /api/w/:id": inside("owner", async ({ request, access }) => {
    const input = await body(request, z.object({ name: text(80).optional(), settings: SettingsShape.optional(), slack: z.string().trim().max(300).nullable().optional() }));
    if (input.name) await ws.rename(access, input.name);
    if (input.settings) await ws.saveSettings(access, input.settings);
    if (input.slack !== undefined) await ws.saveSlack(access, input.slack || null);
    await ws.note(access.id, access.user.id, "changed the settings");
    return { ok: true };
  }),
  "DELETE /api/w/:id": inside("owner", async ({ request, access }) => {
    const { name } = await body(request, z.object({ name: z.string() }));
    if (name.trim() !== access.name) throw new Problem(422, "This is not the name of the workspace.");
    await ws.removeWorkspace(access);
    return { ok: true };
  }),
  "POST /api/w/:id/slack-test": inside("owner", async ({ access }) => {
    const url = await ws.slackOf(access.id);
    if (!url) throw new Problem(409, "Save a webhook first.");
    await limit(`slack:${access.id}`, 5, 600);
    const { analysis } = await ws.look(access.id, access.settings);
    if (!analysis) throw new Problem(409, "There is no data yet, so there is nothing to say.");
    await toSlack(url, access.name, makeBrief(analysis), `${env().APP_URL}/w/${access.id}`);
    return { ok: true };
  }),

  "POST /api/w/:id/import": inside("editor", async ({ request, access }) => {
    await limit(`import:${access.id}`, 60, 3600);
    const input = await body(request, z.object({ name: text(200), text: z.string().min(1), platform: platform.optional(), from: day.optional(), to: day.optional() }), MAX_BODY);
    return ws.importFile(access, input);
  }),
  "DELETE /api/w/:id/imports/:item": inside("editor", async ({ access, params }) => {
    await ws.removeImport(access, params.item!);
    return { ok: true };
  }),
  "GET /api/w/:id/export": inside("viewer", async ({ access }) => {
    const csv = await ws.exportCsv(access.id);
    return new Response(`\ufeff${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="adintel.csv"', "cache-control": "no-store" } });
  }),

  "POST /api/w/:id/decisions": inside("editor", async ({ request, access }) => {
    await ws.decideOn(access, await body(request, z.object({ platform, campaign: text(400), answer: z.enum(["done", "no"]) })));
    return { ok: true };
  }),
  "DELETE /api/w/:id/decisions": inside("editor", async ({ request, access }) => {
    await ws.undoDecision(access, await body(request, z.object({ platform, campaign: text(400), day })));
    return { ok: true };
  }),
  "POST /api/w/:id/ask": inside("viewer", async ({ request, access }) => {
    const { question } = await body(request, z.object({ question: text(500) }));
    await limit(`ask:${access.id}`, 60, 3600);
    const { analysis } = await ws.look(access.id, access.settings);
    if (!analysis) throw new Problem(409, "There is no data yet. Load an export first.");
    return answer(analysis, question);
  }),
  "POST /api/w/:id/copy": inside("editor", async ({ request, access }) => {
    const input = await body(request, z.object({ platform, headline: z.string().trim().max(300), text: text(2000) }));
    await limit(`copy:${access.id}`, 30, 3600);
    return { variants: await writeVariants(input) };
  }),
  "GET /api/w/:id/briefs": inside("viewer", async ({ access }) => ({ briefs: await ws.listBriefs(access.id) })),

  "GET /api/w/:id/people": inside("viewer", async ({ access }) => ({ people: await ws.people(access.id), history: await ws.history(access.id) })),
  "POST /api/w/:id/invites": inside("owner", async ({ request, access }) => {
    const input = await body(request, z.object({ role }));
    await limit(`invites:${access.id}`, 50, 3600);
    return { link: await ws.inviteLink(access, input.role) };
  }),
  "PATCH /api/w/:id/people/:item": inside("owner", async ({ request, access, params }) => {
    await ws.setRole(access, params.item!, (await body(request, z.object({ role }))).role);
    return { ok: true };
  }),
  "DELETE /api/w/:id/people/:item": inside("viewer", async ({ access, params }) => {
    // Everybody may leave. Only an owner may send somebody else away.
    if (params.item !== access.user.id && access.role !== "owner") throw new Problem(403, "Only an owner can do this.");
    await ws.setRole(access, params.item!, null);
    return { ok: true };
  }),

  "GET /api/w/:id/connect/:platform/start": inside("owner", async ({ access, params }) =>
    go(await startOAuth(linked(params.platform), { userId: access.user.id, workspaceId: access.id })),
  ),
  "GET /api/w/:id/connect/:platform": inside("owner", async ({ access, params }) => ({ accounts: await accounts(access.id, linked(params.platform)) })),
  "PUT /api/w/:id/connect/:platform": inside("owner", async ({ request, access, params }) => {
    await chooseAccount(access, linked(params.platform), (await body(request, z.object({ account: z.string().regex(/^\d{1,30}$/) }))).account);
    return { ok: true };
  }),
  "POST /api/w/:id/connect/:platform/sync": inside("editor", async ({ access, params }) => {
    await limit(`sync:${access.id}`, 12, 3600);
    return { rows: await sync(access.id, linked(params.platform), access.user.id) };
  }),
  "DELETE /api/w/:id/connect/:platform": inside("owner", async ({ access, params }) => {
    await disconnect(access, params.platform === "meta" ? "META" : "GOOGLE");
    return { ok: true };
  }),

  "GET /api/cron": open(async ({ request }) => {
    const { CRON_SECRET } = env();
    if (CRON_SECRET.length < 16) throw new Problem(404, "The daily run is not set up. Set CRON_SECRET.");
    if (!same(request.headers.get("authorization") ?? "", `Bearer ${CRON_SECRET}`)) throw new Problem(401, "The secret is wrong.");
    return dailyRun();
  }),
};

const table = Object.entries(routes).map(([name, route]) => {
  const [method, path] = name.split(" ") as [string, string];
  const names: string[] = [];
  const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, key: string) => (names.push(key), "([^/]+)"))}/?$`);
  return { method, pattern, names, route };
});
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** A page of somebody else may send a form to us, with the cookie of our user. It cannot hide where it comes from. */
function fromOutside(request: Request, url: URL): boolean {
  if (request.method === "GET") return false;
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin";
  const origin = request.headers.get("origin");
  return origin !== null && ![url.origin, new URL(env().APP_URL).origin].includes(origin);
}

export async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  try {
    const hits = table.flatMap((t) => {
      const match = t.pattern.exec(url.pathname);
      return match ? [{ ...t, values: match.slice(1).map(decodeURIComponent) }] : [];
    });
    const hit = hits.find((h) => h.method === request.method);
    if (!hit) throw new Problem(hits.length ? 405 : 404, hits.length ? "This is not possible here." : "There is nothing at this address.");
    if (fromOutside(request, url)) throw new Problem(403, "This request came from another website.");
    const params = Object.fromEntries(hit.names.map((name, i) => [name, hit.values[i]!]));
    for (const key of ["id", "item"]) if (params[key] !== undefined && !UUID.test(params[key])) throw new Problem(404, "There is nothing at this address.");

    const { route } = hit;
    let result: Result;
    if (route.who === "anyone") {
      const looksAtUser = url.pathname === "/api/me";
      result = await route.run({ request, url, params, user: looksAtUser ? await whoIs(request) : null });
    } else {
      const user = await whoIs(request);
      if (!user) {
        if (url.pathname.startsWith("/api/oauth/")) return go("/login");
        throw new Problem(401, "Log in first.");
      }
      if (route.who === "user") result = await route.run({ request, url, params, user });
      else result = await route.run({ request, url, params, user, access: await ws.enter(user, params.id!, route.who) });
    }
    return result instanceof Response ? result : Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof Problem) {
      // After a login elsewhere, people see a page and not JSON.
      if (url.pathname.startsWith("/api/oauth/")) return go(`/problem?why=${encodeURIComponent(error.message)}`);
      return Response.json({ error: error.message }, { status: error.status, headers: { "cache-control": "no-store" } });
    }
    if (error instanceof NotConfigured) {
      console.error(error.message);
      return Response.json({ error: "This server is not set up completely. Its log says what is missing." }, { status: 503 });
    }
    // The details go to the log. They may contain parts of a query, which are nobody's business.
    const id = crypto.randomUUID().slice(0, 8);
    console.error(`[${id}]`, error);
    return Response.json({ error: `Something went wrong on our side. (${id})` }, { status: 500 });
  }
}
