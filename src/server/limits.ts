import { lt, sql } from "drizzle-orm";
import { database, schema } from "./db";
import { Problem } from "./problem";

/** Counts in one statement, so that two requests at the same moment cannot both be the last one. */
export async function limit(key: string, max: number, seconds: number): Promise<void> {
  const db = await database();
  const { limits } = schema;
  const fresh = sql`now() + make_interval(secs => ${seconds})`;
  const [row] = await db
    .insert(limits)
    .values({ key, count: 1, resetAt: fresh as unknown as Date })
    .onConflictDoUpdate({
      target: limits.key,
      set: {
        count: sql`case when ${limits.resetAt} < now() then 1 else ${limits.count} + 1 end`,
        resetAt: sql`case when ${limits.resetAt} < now() then ${fresh} else ${limits.resetAt} end`,
      },
    })
    .returning({ count: limits.count });
  if (Math.random() < 0.01) await db.delete(limits).where(lt(limits.resetAt, sql`now()`));
  if (row!.count > max) throw new Problem(429, "Too many requests. Wait a moment, please.");
}
