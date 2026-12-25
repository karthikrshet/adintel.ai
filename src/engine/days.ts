import type { Day } from "./types";

const DAY = 86_400_000;

export const toNumber = (day: Day): number => Date.parse(`${day}T00:00:00Z`) / DAY;
export const fromNumber = (n: number): Day => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (day: Day, n: number): Day => fromNumber(toNumber(day) + n);
/** Both ends count: from Monday to Sunday are 7 days. */
export const length = (from: Day, to: Day): number => toNumber(to) - toNumber(from) + 1;
export const today = (now = new Date()): Day => now.toISOString().slice(0, 10);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function make(year: number, month: number, day: number): Day | null {
  if (year < 2000 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
}

/** 03/04/2026 is two different days. Whoever reads a file has to say which one is meant. */
export function readDay(text: string, monthFirst: boolean): Day | null {
  const t = text.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(t);
  if (m) return make(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(t);
  if (m) return make(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(t);
  if (m) {
    const year = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    return monthFirst ? make(year, +m[1]!, +m[2]!) : make(year, +m[2]!, +m[1]!);
  }
  const words = t.toLowerCase().replace(/[,.]/g, " ").split(/\s+/).filter(Boolean);
  const at = words.findIndex((w) => MONTHS.includes(w.slice(0, 3)) && /^[a-z]+$/.test(w));
  if (at < 0) return null;
  const numbers = words.filter((w) => /^\d+$/.test(w)).map(Number);
  const year = numbers.find((n) => n > 31);
  const day = numbers.find((n) => n >= 1 && n <= 31);
  return year && day ? make(year, MONTHS.indexOf(words[at]!.slice(0, 3)) + 1, day) : null;
}

export function sayDay(day: Day): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
