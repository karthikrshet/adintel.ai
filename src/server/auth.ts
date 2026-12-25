import { and, eq, gt, sql } from "drizzle-orm";
import { database, schema } from "./db";
import { checkPassword, hash, hashPassword, token } from "./crypto";
import { env, isSecure } from "./env";
import { Problem } from "./problem";
import { DEFAULTS } from "../engine/types";

const { users, sessions, workspaces, members, invites } = schema;
const DAYS = 30;

export interface User {
  id: string;
  email: string;
  name: string;
}

const cookieName = () => (isSecure() ? "__Host-adintel" : "adintel");
const cookie = (value: string, seconds: number) =>
  `${cookieName()}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${isSecure() ? "; Secure" : ""}`;
export const noCookie = () => cookie("", 0);

export async function startSession(userId: string): Promise<string> {
  const db = await database();
  const value = token();
  await db.delete(sessions).where(and(eq(sessions.userId, userId), sql`${sessions.expiresAt} < now()`));
  await db.insert(sessions).values({ token: hash(value), userId, expiresAt: new Date(Date.now() + DAYS * 86_400_000) });
  return cookie(value, DAYS * 86_400);
}

const readCookie = (request: Request): string | undefined =>
  (request.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((part) => part.startsWith(`${cookieName()}=`))
    ?.slice(cookieName().length + 1);

export async function whoIs(request: Request): Promise<User | null> {
  const value = readCookie(request);
  if (!value) return null;
  const db = await database();
  const [found] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, hash(value)), gt(sessions.expiresAt, sql`now()`)));
  return found ?? null;
}

export async function endSession(request: Request, everywhere: boolean): Promise<void> {
  const db = await database();
  const value = readCookie(request);
  const user = await whoIs(request);
  if (user && everywhere) await db.delete(sessions).where(eq(sessions.userId, user.id));
  else if (value) await db.delete(sessions).where(eq(sessions.token, hash(value)));
}

export async function findInvite(value: string | null | undefined) {
  if (!value) return null;
  const db = await database();
  const [found] = await db
    .select({ token: invites.token, workspaceId: invites.workspaceId, role: invites.role, name: workspaces.name })
    .from(invites)
    .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
    .where(and(eq(invites.token, hash(value)), gt(invites.expiresAt, sql`now()`)));
  return found ?? null;
}

export async function acceptInvite(userId: string, value: string): Promise<string> {
  const invite = await findInvite(value);
  if (!invite) throw new Problem(404, "This invitation is used up or too old. Ask for a new one.");
  const db = await database();
  await db.transaction(async (tx) => {
    // Whoever is faster gets it. An invitation works once.
    const used = await tx.delete(invites).where(eq(invites.token, invite.token)).returning();
    if (!used.length) throw new Problem(404, "This invitation is used up. Ask for a new one.");
    await tx.insert(members).values({ workspaceId: invite.workspaceId, userId, role: invite.role }).onConflictDoNothing();
  });
  return invite.workspaceId;
}

/** The first person may always sign up. After that it needs an invitation, or ALLOW_SIGNUP. */
async function maySignUp(invite: string | null | undefined): Promise<void> {
  if (env().ALLOW_SIGNUP || (await findInvite(invite))) return;
  const db = await database();
  const [someone] = await db.select({ id: users.id }).from(users).limit(1);
  if (someone) throw new Problem(403, "New accounts need an invitation here. Ask the owner for a link.");
}

export async function createWorkspace(userId: string, name: string, currency: string): Promise<string> {
  const db = await database();
  return db.transaction(async (tx) => {
    const [made] = await tx.insert(workspaces).values({ name, settings: { ...DEFAULTS, currency } }).returning({ id: workspaces.id });
    await tx.insert(members).values({ workspaceId: made!.id, userId, role: "owner" });
    return made!.id;
  });
}

export interface NewUser {
  email: string;
  name: string;
  password?: string;
  googleId?: string;
  invite?: string | null;
}

export async function signUp({ email, name, password, googleId, invite }: NewUser): Promise<User> {
  await maySignUp(invite);
  const db = await database();
  const [made] = await db
    .insert(users)
    .values({ email: email.toLowerCase(), name, password: password ? await hashPassword(password) : null, googleId: googleId ?? null })
    .onConflictDoNothing()
    .returning({ id: users.id, email: users.email, name: users.name });
  if (!made) throw new Problem(409, "There is an account with this email already. Log in instead.");
  return made;
}

export async function logIn(email: string, password: string): Promise<User> {
  const db = await database();
  const [found] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  if (!(await checkPassword(password, found?.password))) throw new Problem(401, "Email or password is wrong.");
  return { id: found!.id, email: found!.email, name: found!.name };
}

export async function hasPassword(userId: string): Promise<boolean> {
  const db = await database();
  const [found] = await db.select({ password: users.password }).from(users).where(eq(users.id, userId));
  return Boolean(found?.password);
}

/** Every device has to log in again, also the one of somebody who knew the old password. */
export async function changePassword(userId: string, old: string, next: string): Promise<void> {
  const db = await database();
  const [found] = await db.select({ password: users.password }).from(users).where(eq(users.id, userId));
  if (found?.password && !(await checkPassword(old, found.password))) throw new Problem(422, "The old password is wrong.");
  await db.update(users).set({ password: await hashPassword(next) }).where(eq(users.id, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
