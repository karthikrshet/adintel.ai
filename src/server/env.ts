import { z } from "zod";

const flag = z.enum(["0", "1", ""]).default("0").transform((v) => v === "1");
const text = z.string().trim().default("");

const schema = z.object({
  DATABASE_URL: text,
  DATA_DIR: z.string().default(".data"),
  APP_URL: z.string().default("http://localhost:3000").transform((v) => v.replace(/\/+$/, "")),
  SECRET_KEY: text,
  ALLOW_SIGNUP: flag,
  CRON_SECRET: text,
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  META_APP_ID: text,
  META_APP_SECRET: text,
  META_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v26.0"),
  GOOGLE_ADS_DEVELOPER_TOKEN: text,
  GOOGLE_ADS_API_VERSION: z.string().regex(/^v\d+$/).default("v26"),
  AI_PROVIDER: z.enum(["", "openai", "anthropic", "google"]).default(""),
  AI_MODEL: text,
  AI_API_KEY: text,
  AI_BASE_URL: text,
});
export type Env = z.infer<typeof schema>;

export class NotConfigured extends Error {}

let cached: Env | null = null;

/** Read when it is needed, so that `next build` and the demo work without any setting. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success)
    throw new NotConfigured(`A setting is wrong: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return (cached = parsed.data);
}

export const forgetEnv = () => void (cached = null);

const production = () => process.env.NODE_ENV === "production";

/** There is no built-in key. A key that stands in a public repository protects nothing. */
export function secret(): string {
  const key = env().SECRET_KEY;
  if (key.length >= 32) return key;
  if (!key && !production()) return "only-for-development-only-for-development";
  throw new NotConfigured("SECRET_KEY has to have at least 32 characters. Make one with: openssl rand -hex 32");
}

export const isSecure = () => env().APP_URL.startsWith("https://");
export const metaReady = () => Boolean(env().META_APP_ID && env().META_APP_SECRET);
export const googleAdsReady = () => Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET && env().GOOGLE_ADS_DEVELOPER_TOKEN);
export const aiReady = () => Boolean(env().AI_PROVIDER && env().AI_MODEL && (env().AI_API_KEY || env().AI_BASE_URL));
