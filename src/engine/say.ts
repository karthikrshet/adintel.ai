/** Numbers for people. */
const cache = new Map<string, Intl.NumberFormat>();

function formatter(key: string, make: () => Intl.NumberFormat): Intl.NumberFormat {
  let found = cache.get(key);
  if (!found) cache.set(key, (found = make()));
  return found;
}

const locale = (currency: string) => (currency === "INR" ? "en-IN" : "en-US");

export function money(value: number | null, currency: string): string {
  if (value === null || !Number.isFinite(value)) return "–";
  const digits = Math.abs(value) >= 100 || Number.isInteger(value) ? 0 : 2;
  return formatter(
    `${currency}${digits}`,
    () =>
      new Intl.NumberFormat(locale(currency), {
        style: "currency",
        currency,
        currencyDisplay: "narrowSymbol",
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
  )
    .format(Math.abs(value) < 0.005 ? 0 : value)
    .replace("-", "−");
}

export const count = (value: number, currency = "USD"): string =>
  formatter(`n${locale(currency)}`, () => new Intl.NumberFormat(locale(currency), { maximumFractionDigits: 0 })).format(
    value,
  );

export const percent = (value: number | null, digits = 1): string =>
  value === null ? "–" : `${(value * 100).toFixed(digits)}%`;

/** +12% or −12%, with a real minus sign. */
export const change = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return "–";
  const rounded = Math.round(value * 100);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded)}%`;
};

export const times = (value: number | null): string => (value === null ? "–" : `${value.toFixed(2)}x`);

/** Never "100% sure". Data does not allow that. */
export const sure = (p: number): string => (p > 0.99 ? "over 99%" : p < 0.01 ? "under 1%" : `${Math.round(p * 100)}%`);

export function list(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export const PLATFORM_NAMES = {
  META: "Meta",
  GOOGLE: "Google",
  TIKTOK: "TikTok",
  TABOOLA: "Taboola",
  OTHER: "Other",
} as const;
