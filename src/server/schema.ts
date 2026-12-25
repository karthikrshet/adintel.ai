import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Brief } from "../engine/brief";
import type { Decision } from "../engine/decide";
import type { Platform, Settings, Status } from "../engine/types";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  /** Empty for people who only use Google to log in. */
  password: text("password"),
  googleId: text("google_id").unique(),
  createdAt: created(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie. Who reads the database cannot log in with it. */
    token: text("token").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.userId)],
);

export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  settings: jsonb("settings").$type<Settings>().notNull(),
  /** Encrypted. */
  slackUrl: text("slack_url"),
  createdAt: created(),
});

export const ROLES = ["owner", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const members = pgTable(
  "members",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<Role>().notNull(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index().on(t.userId), check("members_role", sql`${t.role} in ('owner', 'editor', 'viewer')`)],
);

export const invites = pgTable(
  "invites",
  {
    token: text("token").primaryKey(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    role: text("role").$type<Role>().notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.workspaceId)],
);

export const imports = pgTable(
  "imports",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    /** "file", or the platform from which it was fetched. */
    source: text("source").notNull(),
    name: text("name").notNull(),
    rows: integer("rows").notNull(),
    from: date("from_day").notNull(),
    to: date("to_day").notNull(),
    skipped: integer("skipped").notNull().default(0),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [index().on(t.workspaceId, t.createdAt)],
);

export const metrics = pgTable(
  "metrics",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    importId: uuid("import_id").notNull().references(() => imports.id, { onDelete: "cascade" }),
    platform: text("platform").$type<Platform>().notNull(),
    campaign: text("campaign").notNull(),
    adset: text("adset").notNull().default(""),
    ad: text("ad").notNull().default(""),
    from: date("from_day").notNull(),
    to: date("to_day").notNull(),
    spend: doublePrecision("spend").notNull(),
    impressions: bigint("impressions", { mode: "number" }).notNull(),
    clicks: bigint("clicks", { mode: "number" }).notNull(),
    conversions: doublePrecision("conversions").notNull(),
    revenue: doublePrecision("revenue").notNull(),
    reach: bigint("reach", { mode: "number" }),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.platform, t.campaign, t.adset, t.ad, t.from, t.to] }),
    index().on(t.workspaceId, t.to),
    index().on(t.importId),
  ],
);

export const campaigns = pgTable(
  "campaigns",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    platform: text("platform").$type<Platform>().notNull(),
    campaign: text("campaign").notNull(),
    status: text("status").$type<Status>(),
    dailyBudget: doublePrecision("daily_budget"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.platform, t.campaign] })],
);

export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    platform: text("platform").$type<Platform>().notNull(),
    campaign: text("campaign").notNull(),
    /** What was advised, word by word. */
    advice: jsonb("advice").$type<Decision>().notNull(),
    answer: text("answer").$type<"done" | "no">().notNull(),
    /** The last day of the data on which it was based. The effect is measured from the day after. */
    day: date("day").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [uniqueIndex().on(t.workspaceId, t.platform, t.campaign, t.day)],
);

export const briefs = pgTable(
  "briefs",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    content: jsonb("content").$type<Brief>().notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex().on(t.workspaceId, t.day)],
);

export const connections = pgTable(
  "connections",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    platform: text("platform").$type<"META" | "GOOGLE">().notNull(),
    /** Encrypted, and bound to this workspace. */
    token: text("token").notNull(),
    tokenExpiresAt: at("token_expires_at"),
    accountId: text("account_id"),
    accountName: text("account_name"),
    /** A sync that is running has a lease, so that two of them do not run at the same time. */
    busyUntil: at("busy_until"),
    syncedAt: at("synced_at"),
    error: text("error"),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.platform] })],
);

export const events = pgTable(
  "events",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    what: text("what").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.workspaceId, t.createdAt)],
);

/** Counts requests in the database, because every serverless instance has a memory of its own. */
export const limits = pgTable("limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: at("reset_at").notNull(),
});

export const oauthStates = pgTable("oauth_states", {
  state: text("state").primaryKey(),
  purpose: text("purpose").notNull(),
  verifier: text("verifier").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
  /** An invitation that should be accepted after the login. */
  invite: text("invite"),
  expiresAt: at("expires_at").notNull(),
  used: boolean("used").notNull().default(false),
});
