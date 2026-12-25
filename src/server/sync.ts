import { and, eq, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { addDays, today } from "../engine/days";
import type { Brief } from "../engine/brief";
import { database, schema } from "./db";
import { open, seal } from "./crypto";
import { env, googleAdsReady, metaReady } from "./env";
import { callbackUrl, googleTokens } from "./oauth";
import { clients, metaToken, type Account } from "./platforms";
import { Problem } from "./problem";
import { look, note, saveBrief, saveSettings, slackOf, store, type Access } from "./workspace";

const { connections, metrics, imports, workspaces } = schema;
type Linked = "META" | "GOOGLE";
const owner = (workspaceId: string, platform: Linked) => `${workspaceId}:${platform}`;

export const available = () => ({ META: metaReady(), GOOGLE: googleAdsReady() });

export async function connect(workspaceId: string, platform: Linked, code: string, verifier: string): Promise<void> {
  let [token, expiresAt]: [string, Date | null] = ["", null];
  if (platform === "META") ({ token, expiresAt } = await metaToken(code, callbackUrl("META")));
  else {
    const got = await googleTokens({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: callbackUrl("GOOGLE") });
    if (!got.refresh_token) throw new Problem(502, "Google gave no lasting access. Remove AdIntel in your Google account, and connect it again.");
    token = got.refresh_token;
  }
  const db = await database();
  const values = { token: seal(token, owner(workspaceId, platform)), tokenExpiresAt: expiresAt, error: null };
  await db
    .insert(connections)
    .values({ workspaceId, platform, ...values })
    .onConflictDoUpdate({ target: [connections.workspaceId, connections.platform], set: values });
}

async function connection(workspaceId: string, platform: Linked) {
  const db = await database();
  const [found] = await db.select().from(connections).where(and(eq(connections.workspaceId, workspaceId), eq(connections.platform, platform)));
  if (!found) throw new Problem(404, "This account is not connected.");
  return { ...found, token: open(found.token, owner(workspaceId, platform)) };
}

export async function accounts(workspaceId: string, platform: Linked): Promise<Account[]> {
  const { token } = await connection(workspaceId, platform);
  return clients[platform].accounts(token);
}

export async function chooseAccount(access: Access, platform: Linked, accountId: string): Promise<void> {
  const account = (await accounts(access.id, platform)).find((a) => a.id === accountId);
  if (!account) throw new Problem(404, "This account is not one of yours.");
  if (account.currency !== access.settings.currency) {
    const db = await database();
    const [any] = await db.select({ id: imports.id }).from(imports).where(eq(imports.workspaceId, access.id)).limit(1);
    if (any) throw new Problem(409, `The account is in ${account.currency}, and this workspace is in ${access.settings.currency}. Make another workspace for it.`);
    await saveSettings(access, { ...access.settings, currency: account.currency });
  }
  const db = await database();
  await db.update(connections).set({ accountId, accountName: account.name, syncedAt: null }).where(and(eq(connections.workspaceId, access.id), eq(connections.platform, platform)));
  await note(access.id, access.user.id, `connected ${account.name}`);
}

export async function disconnect(access: Access, platform: Linked): Promise<void> {
  const db = await database();
  await db.delete(connections).where(and(eq(connections.workspaceId, access.id), eq(connections.platform, platform)));
  await note(access.id, access.user.id, `disconnected ${platform === "META" ? "Meta" : "Google Ads"}`);
}

/**
 * Fetches 90 days the first time, and 30 days after that: platforms go on counting conversions for
 * weeks. The old numbers are replaced only when all new ones have arrived.
 */
export async function sync(workspaceId: string, platform: Linked, userId: string | null = null): Promise<number> {
  const db = await database();
  const mine = and(eq(connections.workspaceId, workspaceId), eq(connections.platform, platform));
  const [lease] = await db
    .update(connections)
    .set({ busyUntil: sql`now() + interval '10 minutes'` })
    .where(and(mine, or(isNull(connections.busyUntil), lt(connections.busyUntil, sql`now()`))))
    .returning({ syncedAt: connections.syncedAt, accountId: connections.accountId, accountName: connections.accountName });
  if (!lease) throw new Problem(409, "It is running already, or the account is not connected.");
  let error: string | null = null;
  try {
    if (!lease.accountId) throw new Problem(409, "Choose an account first.");
    const { token } = await connection(workspaceId, platform);
    const to = addDays(today(), -1);
    const from = addDays(to, lease.syncedAt ? -29 : -89);
    const { rows, campaigns } = await clients[platform].read(token, lease.accountId, from, to);
    if (rows.length) {
      // Campaigns that were renamed or deleted must not stay next to their new names.
      const old = await db
        .selectDistinct({ id: imports.id })
        .from(imports)
        .innerJoin(metrics, eq(metrics.importId, imports.id))
        .where(and(eq(imports.workspaceId, workspaceId), eq(imports.source, platform), gte(metrics.from, from), lte(metrics.to, to)));
      const made = await store(workspaceId, { source: platform, name: lease.accountName ?? platform, rows, campaigns, skipped: 0, userId });
      for (const { id } of old)
        if (id !== made) await db.delete(metrics).where(and(eq(metrics.importId, id), gte(metrics.from, from), lte(metrics.to, to)));
      await db.delete(imports).where(and(eq(imports.workspaceId, workspaceId), eq(imports.source, platform), sql`not exists (select 1 from ${metrics} where ${metrics.importId} = ${imports.id})`));
    }
    return rows.length;
  } catch (problem) {
    error = problem instanceof Problem ? problem.message : "Something went wrong on our side.";
    throw problem;
  } finally {
    await db.update(connections).set({ busyUntil: null, error, ...(error === null && { syncedAt: sql`now()` }) }).where(mine);
  }
}

export async function toSlack(url: string, name: string, b: Brief, link: string): Promise<void> {
  // Names of campaigns come from outside. In Slack, <!channel> would call everybody.
  const plain = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const lines = [
    `*${plain(name)}: ${b.title}* (${b.period})`,
    `${plain(b.headline)}. ${plain(b.why)}`,
    ...b.todo.slice(0, 8).map((t) => `• *${plain(t.campaign)}:* ${plain(t.title)}${t.money ? `, worth ${t.money}` : ""}`),
    `<${link}|Open AdIntel>`,
  ];
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: lines.join("\n") }), signal: AbortSignal.timeout(10_000), redirect: "error" });
  if (!response.ok) throw new Problem(502, "Slack did not take the message. Check the webhook.");
}

/** Runs every day, or every hour: what is done for today is not done again. */
export async function dailyRun(budgetMs = 45_000) {
  const db = await database();
  const start = Date.now();
  const done = { synced: 0, briefs: 0, failed: 0, left: 0 };
  const due = await db
    .select({ workspaceId: connections.workspaceId, platform: connections.platform })
    .from(connections)
    .where(and(isNotNull(connections.accountId), or(isNull(connections.syncedAt), lt(connections.syncedAt, sql`date_trunc('day', now())`))))
    .orderBy(sql`${connections.syncedAt} nulls first`);
  const touched = new Set<string>();
  for (const [i, { workspaceId, platform }] of due.entries()) {
    if (Date.now() - start > budgetMs) {
      done.left = due.length - i;
      break;
    }
    try {
      await sync(workspaceId, platform);
      done.synced++;
      touched.add(workspaceId);
    } catch (error) {
      done.failed++;
      if (!(error instanceof Problem)) console.error("A sync failed:", error);
    }
  }
  for (const id of touched) {
    try {
      const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, id));
      const view = await look(id, workspace!.settings);
      await saveBrief(id, view);
      done.briefs++;
      const url = await slackOf(id);
      if (url && view.brief) await toSlack(url, workspace!.name, view.brief, `${env().APP_URL}/w/${id}`);
    } catch (error) {
      done.failed++;
      if (!(error instanceof Problem)) console.error("A brief failed:", error);
    }
  }
  return done;
}
