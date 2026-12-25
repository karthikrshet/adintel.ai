/** Logging in with Google, and connecting Meta or Google Ads. The state works once, for one browser. */
import { and, eq, gt, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { database, schema } from "./db";
import { hash, token } from "./crypto";
import { env } from "./env";
import { Problem } from "./problem";
import { signUp, type User } from "./auth";

const { oauthStates, users } = schema;
export type Purpose = "login" | "META" | "GOOGLE";

export const callbackUrl = (purpose: Purpose) =>
  `${env().APP_URL}/api/oauth/${{ login: "google", META: "meta", GOOGLE: "google-ads" }[purpose]}/callback`;

export async function startOAuth(purpose: Purpose, about: { userId?: string; workspaceId?: string; invite?: string | null } = {}): Promise<string> {
  const db = await database();
  const [state, verifier] = [token(), token(48)];
  await db.delete(oauthStates).where(sql`${oauthStates.expiresAt} < now()`);
  await db.insert(oauthStates).values({ state: hash(state), purpose, verifier, ...about, expiresAt: new Date(Date.now() + 600_000) });
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const query = { response_type: "code", state, redirect_uri: callbackUrl(purpose) };
  if (purpose === "META")
    // Only reading. AdIntel has no right to change anything, so nobody can misuse it for that.
    return `https://www.facebook.com/${env().META_API_VERSION}/dialog/oauth?${new URLSearchParams({ ...query, client_id: env().META_APP_ID, scope: "ads_read" })}`;
  const google = { ...query, client_id: env().GOOGLE_CLIENT_ID, code_challenge: challenge, code_challenge_method: "S256" };
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams(
    purpose === "login"
      ? { ...google, scope: "openid email profile" }
      : { ...google, scope: "https://www.googleapis.com/auth/adwords", access_type: "offline", prompt: "consent" },
  )}`;
}

export async function finishOAuth(purpose: Purpose, url: URL, user: User | null) {
  const db = await database();
  const [found] = await db
    .delete(oauthStates)
    .where(and(eq(oauthStates.state, hash(url.searchParams.get("state") ?? "")), eq(oauthStates.purpose, purpose), gt(oauthStates.expiresAt, sql`now()`)))
    .returning();
  if (!found) throw new Problem(400, "This link is too old or was used already. Start again, please.");
  // Somebody else's half-finished connection must not end up in my workspace.
  if (found.userId && found.userId !== user?.id) throw new Problem(403, "You started this with another account.");
  const code = url.searchParams.get("code");
  if (!code) throw new Problem(400, "You did not allow it, so nothing was connected.");
  return { ...found, code };
}

export async function googleTokens(params: Record<string, string>): Promise<{ access_token: string; refresh_token?: string; id_token?: string }> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: env().GOOGLE_CLIENT_ID, client_secret: env().GOOGLE_CLIENT_SECRET, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Problem(502, "Google did not accept the login. Connect it again, please.");
  return (await response.json()) as { access_token: string };
}

/** The ID token comes straight from Google over TLS, so its signature needs no second check. */
export async function googleUser(code: string, verifier: string, invite: string | null): Promise<User> {
  const { id_token } = await googleTokens({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: callbackUrl("login") });
  const claims = JSON.parse(Buffer.from((id_token ?? "").split(".")[1] ?? "", "base64url").toString() || "{}") as {
    aud?: string; iss?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean; name?: string;
  };
  const valid =
    claims.aud === env().GOOGLE_CLIENT_ID && /^(https:\/\/)?accounts\.google\.com$/.test(claims.iss ?? "") && (claims.exp ?? 0) * 1000 > Date.now();
  if (!valid || !claims.sub || !claims.email || !claims.email_verified) throw new Problem(401, "Google did not confirm your email.");
  const db = await database();
  const [known] = await db.select().from(users).where(eq(users.googleId, claims.sub));
  if (known) return known;
  const [byEmail] = await db.select().from(users).where(eq(users.email, claims.email.toLowerCase()));
  if (byEmail) {
    // An account with a password may have been made by somebody who does not own the address.
    if (byEmail.password) throw new Problem(409, "There is an account with this email and a password. Log in with the password.");
    await db.update(users).set({ googleId: claims.sub }).where(eq(users.id, byEmail.id));
    return byEmail;
  }
  return signUp({ email: claims.email, name: claims.name ?? claims.email.split("@")[0]!, googleId: claims.sub, invite });
}
