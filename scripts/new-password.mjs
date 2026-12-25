// Gives somebody a new password, for the person who runs the server: node scripts/new-password.mjs asha@example.com
// Plain JavaScript, so that it also runs in the container. With the built-in database, stop the server first.
import { randomBytes, scrypt } from "node:crypto";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

/**
 * The same as `hashPassword` in src/server/crypto.ts. A test logs in with the result.
 * @param {(text: string, values: string[]) => Promise<{ rows: { id: string }[] }>} query
 * @param {string} email
 */
export async function newPassword(query, email) {
  const password = randomBytes(12).toString("hex");
  const salt = randomBytes(16);
  const key = await promisify(scrypt)(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const { rows } = await query("update users set password = $1 where email = $2 returning id", [`${salt.toString("base64")}.${key.toString("base64")}`, email.toLowerCase()]);
  if (!rows.length) return null;
  await query("delete from sessions where user_id = $1", [rows[0].id]);
  return password;
}

async function connect() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import("pg");
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    return { query: (text, values) => client.query(text, values), end: () => client.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(process.env.DATA_DIR || ".data");
  return { query: (text, values) => db.query(text, values), end: () => db.close() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const email = process.argv[2];
  if (!email) {
    console.error("Whose password? node scripts/new-password.mjs asha@example.com");
    process.exit(1);
  }
  const db = await connect();
  const password = await newPassword(db.query, email);
  await db.end();
  if (!password) {
    console.error("There is no account with this email.");
    process.exit(1);
  }
  console.log(`The new password is ${password}\nAll devices are logged out. Ask the person to change it after logging in.`);
}
