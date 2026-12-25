import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { secret } from "./env";

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number, options: object) => Promise<Buffer>;
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const token = (bytes = 32): string => randomBytes(bytes).toString("base64url");
export const hash = (value: string): string => createHash("sha256").update(value).digest("hex");
export const hmac = (key: string, value: string): string => createHmac("sha256", key).update(value).digest("hex");

export function same(a: string, b: string): boolean {
  const [x, y] = [createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest()];
  return timingSafeEqual(x, y);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await derive(password, salt, 32, COST)).toString("base64")}`;
}

const NOBODY = `${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(32).toString("base64")}`;

/** Takes as long for an unknown account as for a wrong password, so that nobody can find out which. */
export async function checkPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [salt, expected] = (stored ?? NOBODY).split(".") as [string, string];
  const actual = await derive(password, Buffer.from(salt, "base64"), 32, COST);
  return timingSafeEqual(actual, Buffer.from(expected, "base64")) && Boolean(stored);
}

const key = () => Buffer.from(hkdfSync("sha256", secret(), "adintel", "stored secrets", 32));

/** `owner` is part of the seal: a secret that is copied to another workspace cannot be opened there. */
export function seal(value: string, owner: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(owner));
  return Buffer.concat([iv, cipher.update(value, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64");
}

export function open(sealed: string, owner: string): string {
  const bytes = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12)).setAAD(Buffer.from(owner));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString("utf8");
}
