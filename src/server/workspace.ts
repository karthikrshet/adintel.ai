/** Everything about one workspace: who may do what, its data, its decisions, and its analysis. */
import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import {
  addDays, answerOf, idOf, readExport, UnreadableFile, view,
  type Answered, type CampaignInfo, type Platform, type Row, type Settings, type View,
} from "../engine";
import { today } from "../engine/days";
import { database, schema, type Database } from "./db";
import { hash, open, seal, token } from "./crypto";
import { env } from "./env";
import { Problem } from "./problem";
import type { User } from "./auth";
import type { Role } from "./schema";

const { workspaces, members, invites, imports, metrics, campaigns, decisions, briefs, connections, events, users } = schema;
const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };
const KEEP_DAYS = 120;

export interface Access {
  id: string;
  name: string;
  role: Role;
  settings: Settings;
  user: User;
}

/** The only door to a workspace. For somebody else's one the answer is "not found", not "forbidden". */
export async function enter(user: User, id: string, needed: Role): Promise<Access> {
  const db = await database();
  const [found] = await db
    .select({ id: workspaces.id, name: workspaces.name, settings: workspaces.settings, role: members.role })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(and(eq(members.workspaceId, id), eq(members.userId, user.id)));
  if (!found) throw new Problem(404, "There is no such workspace, or you are not in it.");
  if (RANK[found.role] < RANK[needed]) throw new Problem(403, needed === "owner" ? "Only an owner can do this." : "You can look at everything here, but not change it.");
  return { ...found, user };
}

export async function workspacesOf(user: User) {
  const db = await database();
  return db
    .select({ id: workspaces.id, name: workspaces.name, role: members.role })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(eq(members.userId, user.id))
    .orderBy(asc(workspaces.name));
}

export async function note(workspaceId: string, userId: string | null, what: string, db?: Database): Promise<void> {
  await (db ?? (await database())).insert(events).values({ workspaceId, userId, what });
}

// ---- Data ------------------------------------------------------------------------------------------

export interface NewData {
  source: string;
  name: string;
  rows: Row[];
  campaigns: CampaignInfo[];
  skipped: number;
  userId: string | null;
}

const MAX_ROWS = 100_000;
const whole = (n: number) => Math.min(Number.MAX_SAFE_INTEGER, Math.round(n));

/** New numbers for the same campaign and day replace the old ones. So a file can be loaded twice. */
export async function store(workspaceId: string, data: NewData): Promise<string> {
  if (!data.rows.length) throw new Problem(422, "There is nothing in it.");
  if (data.rows.length > MAX_ROWS) throw new Problem(413, `That are ${data.rows.length} lines. Up to ${MAX_ROWS} fit into one import. Split the file by month.`);
  const db = await database();
  const days = data.rows.flatMap((r) => [r.from, r.to]).sort();
  return db.transaction(async (tx) => {
    const [made] = await tx
      .insert(imports)
      .values({ workspaceId, source: data.source, name: data.name.slice(0, 200), rows: data.rows.length, from: days[0]!, to: days.at(-1)!, skipped: data.skipped, userId: data.userId })
      .returning({ id: imports.id });
    const importId = made!.id;
    for (let i = 0; i < data.rows.length; i += 1000)
      await tx
        .insert(metrics)
        .values(
          data.rows.slice(i, i + 1000).map((r) => ({
            ...r, workspaceId, importId,
            campaign: r.campaign.slice(0, 400), adset: r.adset.slice(0, 400), ad: r.ad.slice(0, 400),
            impressions: whole(r.impressions), clicks: whole(r.clicks), reach: r.reach === null ? null : whole(r.reach),
          })),
        )
        .onConflictDoUpdate({
          target: [metrics.workspaceId, metrics.platform, metrics.campaign, metrics.adset, metrics.ad, metrics.from, metrics.to],
          set: Object.fromEntries(
            (["importId", "spend", "impressions", "clicks", "conversions", "revenue", "reach"] as const).map((k) => [k, sql.raw(`excluded."${metrics[k].name}"`)]),
          ),
        });
    if (data.campaigns.length)
      await tx
        .insert(campaigns)
        .values(data.campaigns.map((c) => ({ ...c, workspaceId, campaign: c.campaign.slice(0, 400) })))
        .onConflictDoUpdate({
          target: [campaigns.workspaceId, campaigns.platform, campaigns.campaign],
          // A file that says nothing about the budget does not delete the budget that is known.
          set: {
            status: sql`coalesce(excluded.status, ${campaigns.status})`,
            dailyBudget: sql`coalesce(excluded.daily_budget, ${campaigns.dailyBudget})`,
          },
        });
    // An import of which every number was replaced by a newer one is only noise in the list.
    await tx.delete(imports).where(
      and(eq(imports.workspaceId, workspaceId), ne(imports.id, importId), sql`not exists (select 1 from ${metrics} where ${metrics.importId} = ${imports.id})`),
    );
    return importId;
  });
}

export interface FileImport {
  name: string;
  text: string;
  platform?: Platform;
  from?: string;
  to?: string;
}

/** The browser shows a preview of the file. The server reads it again and believes only what it reads. */
export async function importFile(access: Access, file: FileImport) {
  let parsed;
  try {
    parsed = readExport(file.text, { now: today(), ...(file.platform && { platform: file.platform }) });
  } catch (error) {
    if (error instanceof UnreadableFile) throw new Problem(422, error.message);
    throw error;
  }
  if (!parsed.dated) {
    if (!file.from || !file.to || file.from > file.to) throw new Problem(422, "The file has no dates. Say which days it covers.");
    for (const row of parsed.rows) Object.assign(row, { from: file.from, to: file.to });
  }
  const { currency } = access.settings;
  if (parsed.currency && parsed.currency !== currency) {
    const db = await database();
    const [any] = await db.select({ id: imports.id }).from(imports).where(eq(imports.workspaceId, access.id)).limit(1);
    if (any) throw new Problem(422, `The file is in ${parsed.currency}, and this workspace is in ${currency}. Make another workspace for it, so that nothing gets mixed up.`);
    await saveSettings(access, { ...access.settings, currency: parsed.currency });
  }
  await store(access.id, { source: "file", name: file.name, rows: parsed.rows, campaigns: parsed.campaigns, skipped: parsed.skipped.length, userId: access.user.id });
  await note(access.id, access.user.id, `loaded ${file.name} with ${parsed.rows.length} lines`);
  return { rows: parsed.rows.length, skipped: parsed.skipped, notes: parsed.notes };
}

export async function listImports(workspaceId: string) {
  const db = await database();
  return db
    .select({ id: imports.id, source: imports.source, name: imports.name, rows: imports.rows, from: imports.from, to: imports.to, skipped: imports.skipped, createdAt: imports.createdAt, by: users.name })
    .from(imports)
    .leftJoin(users, eq(users.id, imports.userId))
    .where(eq(imports.workspaceId, workspaceId))
    .orderBy(desc(imports.createdAt))
    .limit(50);
}

export async function removeImport(access: Access, id: string): Promise<void> {
  const db = await database();
  const [gone] = await db.delete(imports).where(and(eq(imports.id, id), eq(imports.workspaceId, access.id))).returning({ name: imports.name });
  if (!gone) throw new Problem(404, "This import is not there any more.");
  await db.delete(campaigns).where(
    and(
      eq(campaigns.workspaceId, access.id),
      sql`not exists (select 1 from ${metrics} where ${metrics.workspaceId} = ${campaigns.workspaceId} and ${metrics.platform} = ${campaigns.platform} and ${metrics.campaign} = ${campaigns.campaign})`,
    ),
  );
  await note(access.id, access.user.id, `removed the import ${gone.name}`);
}

async function load(workspaceId: string): Promise<{ rows: Row[]; campaigns: CampaignInfo[] }> {
  const db = await database();
  const [last] = await db.select({ to: sql<string | null>`max(${metrics.to})::text` }).from(metrics).where(eq(metrics.workspaceId, workspaceId));
  if (!last?.to) return { rows: [], campaigns: [] };
  const [rows, infos] = await Promise.all([
    db
      .select({
        platform: metrics.platform, campaign: metrics.campaign, adset: metrics.adset, ad: metrics.ad, from: metrics.from, to: metrics.to, spend: metrics.spend,
        impressions: metrics.impressions, clicks: metrics.clicks, conversions: metrics.conversions, revenue: metrics.revenue, reach: metrics.reach,
      })
      .from(metrics)
      .where(and(eq(metrics.workspaceId, workspaceId), gte(metrics.to, addDays(last.to, -KEEP_DAYS)))),
    db.select({ platform: campaigns.platform, campaign: campaigns.campaign, status: campaigns.status, dailyBudget: campaigns.dailyBudget }).from(campaigns).where(eq(campaigns.workspaceId, workspaceId)),
  ]);
  return { rows, campaigns: infos };
}

export async function exportCsv(workspaceId: string): Promise<string> {
  const { rows } = await load(workspaceId);
  const keys = ["platform", "campaign", "adset", "ad", "from", "to", "spend", "impressions", "clicks", "conversions", "revenue", "reach"] as const;
  const head = "Platform,Campaign,Ad set name,Ad name,Reporting starts,Reporting ends,Spend,Impressions,Clicks,Conversions,Revenue,Reach";
  const cell = (value: string | number | null) => {
    const text = String(value ?? "");
    // A name that begins like a formula would be calculated by Excel.
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [head, ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\r\n");
}

// ---- Decisions and analysis ------------------------------------------------------------------------

async function answersOf(workspaceId: string): Promise<Answered[]> {
  const db = await database();
  const found = await db
    .select({ platform: decisions.platform, campaign: decisions.campaign, advice: decisions.advice, answer: decisions.answer, day: decisions.day, by: users.name })
    .from(decisions)
    .leftJoin(users, eq(users.id, decisions.userId))
    .where(eq(decisions.workspaceId, workspaceId))
    .orderBy(desc(decisions.day), desc(decisions.createdAt))
    .limit(200);
  return found.map(({ advice, ...d }) => ({ ...d, kind: advice.kind, title: advice.title, step: advice.step }));
}

export async function look(workspaceId: string, settings: Settings): Promise<View> {
  const [{ rows, campaigns }, answers] = await Promise.all([load(workspaceId), answersOf(workspaceId)]);
  return view(rows, campaigns, answers, settings);
}

export async function decideOn(access: Access, input: { platform: Platform; campaign: string; answer: "done" | "no" }): Promise<void> {
  const { analysis, answers } = await look(access.id, access.settings);
  // The advice is looked up here. What the browser says about it does not count.
  const found = analysis?.campaigns.find((c) => c.id === idOf(input.platform, input.campaign));
  if (!analysis || !found?.decision) throw new Problem(409, "There is no advice for this campaign any more. Load the page again.");
  if (answerOf(found, answers, analysis.to)) throw new Problem(409, "Somebody has already answered this one.");
  const db = await database();
  await db
    .insert(decisions)
    .values({ workspaceId: access.id, platform: input.platform, campaign: input.campaign, advice: found.decision, answer: input.answer, day: analysis.to, userId: access.user.id })
    .onConflictDoUpdate({
      target: [decisions.workspaceId, decisions.platform, decisions.campaign, decisions.day],
      set: { advice: found.decision, answer: input.answer, userId: access.user.id },
    });
  await note(access.id, access.user.id, `${input.answer === "done" ? "did" : "decided against"} “${found.decision.title}” for ${input.campaign}`);
}

export async function undoDecision(access: Access, input: { platform: Platform; campaign: string; day: string }): Promise<void> {
  const db = await database();
  const gone = await db
    .delete(decisions)
    .where(and(eq(decisions.workspaceId, access.id), eq(decisions.platform, input.platform), eq(decisions.campaign, input.campaign), eq(decisions.day, input.day)))
    .returning({ id: decisions.id });
  if (!gone.length) throw new Problem(404, "This decision is not there any more.");
  await note(access.id, access.user.id, `took back a decision for ${input.campaign}`);
}

export async function saveBrief(workspaceId: string, view: View): Promise<void> {
  if (!view.brief || !view.analysis) return;
  const db = await database();
  await db
    .insert(briefs)
    .values({ workspaceId, day: view.analysis.to, content: view.brief })
    .onConflictDoUpdate({ target: [briefs.workspaceId, briefs.day], set: { content: view.brief, createdAt: sql`now()` } });
}

export async function listBriefs(workspaceId: string) {
  const db = await database();
  return db.select({ day: briefs.day, content: briefs.content }).from(briefs).where(eq(briefs.workspaceId, workspaceId)).orderBy(desc(briefs.day)).limit(60);
}

// ---- Settings and people ---------------------------------------------------------------------------

export async function saveSettings(access: Access, settings: Settings): Promise<void> {
  const db = await database();
  if (settings.currency !== access.settings.currency) {
    const [any] = await db.select({ id: imports.id }).from(imports).where(eq(imports.workspaceId, access.id)).limit(1);
    if (any) throw new Problem(409, "The currency can only be changed while there is no data. AdIntel does not convert money.");
  }
  await db.update(workspaces).set({ settings }).where(eq(workspaces.id, access.id));
}

export async function rename(access: Access, name: string): Promise<void> {
  await (await database()).update(workspaces).set({ name }).where(eq(workspaces.id, access.id));
}

/** Only Slack's own addresses. Otherwise the server could be made to call anything in its network. */
export async function saveSlack(access: Access, url: string | null): Promise<void> {
  if (url && !/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+$/.test(url)) throw new Problem(422, "That is not a Slack webhook. It begins with https://hooks.slack.com/services/");
  await (await database()).update(workspaces).set({ slackUrl: url && seal(url, `${access.id}:slack`) }).where(eq(workspaces.id, access.id));
}

export async function slackOf(workspaceId: string): Promise<string | null> {
  const [found] = await (await database()).select({ url: workspaces.slackUrl }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return found?.url ? open(found.url, `${workspaceId}:slack`) : null;
}

export async function removeWorkspace(access: Access): Promise<void> {
  await (await database()).delete(workspaces).where(eq(workspaces.id, access.id));
}

export async function people(workspaceId: string) {
  const db = await database();
  return db.select({ id: users.id, name: users.name, email: users.email, role: members.role }).from(members).innerJoin(users, eq(users.id, members.userId)).where(eq(members.workspaceId, workspaceId)).orderBy(asc(members.createdAt));
}

export async function inviteLink(access: Access, role: Role): Promise<string> {
  const value = token();
  const db = await database();
  await db.insert(invites).values({ token: hash(value), workspaceId: access.id, role, expiresAt: new Date(Date.now() + 7 * 86_400_000) });
  await note(access.id, access.user.id, `made an invitation as ${role}`);
  return `${env().APP_URL}/login?invite=${value}`;
}

/** `null` removes the person. The last owner cannot go, or nobody could manage the workspace. */
export async function setRole(access: Access, userId: string, role: Role | null): Promise<void> {
  const db = await database();
  await db.transaction(async (tx) => {
    const all = await tx.select().from(members).where(eq(members.workspaceId, access.id)).for("update");
    if (!all.some((m) => m.userId === userId)) throw new Problem(404, "This person is not in the workspace.");
    if (!all.some((m) => m.role === "owner" && m.userId !== userId) && role !== "owner") throw new Problem(409, "There has to be one owner. Make somebody else an owner first.");
    const mine = and(eq(members.workspaceId, access.id), eq(members.userId, userId));
    if (role) await tx.update(members).set({ role }).where(mine);
    else await tx.delete(members).where(mine);
  });
  await note(access.id, access.user.id, role ? `changed somebody's role to ${role}` : "removed somebody");
}

/** Workspaces in which nobody else is left go with the account. */
export async function removeAccount(user: User): Promise<void> {
  const db = await database();
  await db.transaction(async (tx) => {
    const mine = await tx.select({ id: members.workspaceId, role: members.role }).from(members).where(eq(members.userId, user.id));
    if (mine.length) {
      const others = await tx.select({ id: members.workspaceId, role: members.role }).from(members).where(and(inArray(members.workspaceId, mine.map((m) => m.id)), ne(members.userId, user.id)));
      for (const { id, role } of mine) {
        const rest = others.filter((o) => o.id === id);
        if (!rest.length) await tx.delete(workspaces).where(eq(workspaces.id, id));
        else if (role === "owner" && !rest.some((o) => o.role === "owner")) throw new Problem(409, "You are the only owner of a workspace with other people in it. Make somebody else an owner first.");
      }
    }
    await tx.delete(users).where(eq(users.id, user.id));
  });
}

export async function history(workspaceId: string) {
  const db = await database();
  return db.select({ what: events.what, by: users.name, at: events.createdAt }).from(events).leftJoin(users, eq(users.id, events.userId)).where(eq(events.workspaceId, workspaceId)).orderBy(desc(events.createdAt)).limit(100);
}

export async function connectionsOf(workspaceId: string) {
  const db = await database();
  return db
    .select({ platform: connections.platform, accountId: connections.accountId, accountName: connections.accountName, syncedAt: connections.syncedAt, error: connections.error })
    .from(connections)
    .where(eq(connections.workspaceId, workspaceId));
}

