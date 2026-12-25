import { mkdirSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { env, NotConfigured } from "./env";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

const FOLDER = path.join(process.cwd(), "drizzle");
const store = globalThis as unknown as { adintel?: Promise<Database> };

/**
 * PostgreSQL if DATABASE_URL is set. Without it, a real PostgreSQL inside this process (PGlite) that
 * keeps its files in DATA_DIR. That is enough to try AdIntel, or for one small server.
 */
async function open(): Promise<Database> {
  const { DATABASE_URL, DATA_DIR } = env();
  if (DATABASE_URL) {
    const [{ drizzle }, { Pool }, { migrate }] = await Promise.all([
      import("drizzle-orm/node-postgres"),
      import("pg"),
      import("drizzle-orm/node-postgres/migrator"),
    ]);
    const pool = new Pool({ connectionString: DATABASE_URL, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
    pool.on("error", (error) => console.error("A database connection broke:", error.message));
    const db = drizzle(pool, { schema });
    // Two servers that start at the same moment must not both create the tables.
    const client = await pool.connect();
    try {
      await client.query("select pg_advisory_lock(20261225)");
      await migrate(drizzle(client, { schema }), { migrationsFolder: FOLDER });
    } finally {
      await client.query("select pg_advisory_unlock(20261225)").catch(() => undefined);
      client.release();
    }
    return db as unknown as Database;
  }
  if (process.env.VERCEL) throw new NotConfigured("DATABASE_URL is not set. On Vercel, files do not stay, so a real PostgreSQL is needed.");
  const [{ drizzle }, { PGlite }, { migrate }] = await Promise.all([
    import("drizzle-orm/pglite"),
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  if (DATA_DIR !== "memory://") mkdirSync(DATA_DIR, { recursive: true });
  const db = drizzle(new PGlite(DATA_DIR), { schema });
  await migrate(db, { migrationsFolder: FOLDER });
  return db as unknown as Database;
}

export function database(): Promise<Database> {
  store.adintel ??= open().catch((error: unknown) => {
    store.adintel = undefined; // The next request may try again.
    throw error;
  });
  return store.adintel;
}

export const ping = async () => (await database()).execute(sql`select 1`);
/** For tests. */
export const useDatabase = (db: Database | undefined) => void (store.adintel = db && Promise.resolve(db));
export { schema };
