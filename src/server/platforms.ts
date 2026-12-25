/**
 * Reads campaigns from Meta and Google Ads. It only reads. Without the keys of an app, the platforms
 * are not offered at all: there is no demo data that could get into a real account.
 */
import { z } from "zod";
import { addDays } from "../engine/days";
import type { CampaignInfo, Day, Row, Status } from "../engine/types";
import { hmac } from "./crypto";
import { env } from "./env";
import { googleTokens } from "./oauth";
import { Problem } from "./problem";

export interface Account {
  id: string;
  name: string;
  currency: string;
}
export interface Fetched {
  rows: Row[];
  campaigns: CampaignInfo[];
}
export interface Client {
  accounts(token: string): Promise<Account[]>;
  read(token: string, account: string, from: Day, to: Day): Promise<Fetched>;
}

export class ConnectAgain extends Problem {
  constructor() {
    super(409, "The connection has ended. Connect the account again.");
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const waits = { first: 1000 };

/** Tries again only if that can help: when the platform is busy, or the line broke. */
async function call(name: string, make: () => Promise<Response>, read: (body: unknown, status: number) => "again" | "login" | string | null): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    let verdict: string | null = "again";
    let body: unknown = null;
    try {
      const response = await make();
      body = await response.json().catch(() => null);
      verdict = response.ok ? null : response.status === 429 || response.status >= 500 ? "again" : read(body, response.status);
    } catch {
      // No answer at all. That is what "again" is for.
    }
    if (verdict === null) return body;
    if (verdict === "login") throw new ConnectAgain();
    if (verdict !== "again") throw new Problem(502, `${name} says: ${verdict}`);
    if (attempt === 3) throw new Problem(502, `${name} does not answer at the moment. The numbers so far are still there. Try again later.`);
    await sleep(waits.first * 2 ** attempt * (0.75 + Math.random() / 2));
  }
}

const number = (value: unknown): number => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);

// ---- Meta ------------------------------------------------------------------------------------------

const graph = () => `https://graph.facebook.com/${env().META_API_VERSION}`;
const MetaError = z.object({ error: z.object({ message: z.string(), code: z.number().optional(), is_transient: z.boolean().optional() }) });
/** Codes for "too many calls", from Meta's documentation. */
const BUSY = new Set([1, 2, 4, 17, 32, 341, 613, 80000, 80003, 80004, 80014]);

async function meta(path: string, params: Record<string, string>, token: string): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ ...params, appsecret_proof: hmac(env().META_APP_SECRET, token) });
  const body = await call(
    "Meta",
    () => fetch(`${graph()}/${path}?${query}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(60_000) }),
    (error) => {
      const parsed = MetaError.safeParse(error);
      if (!parsed.success) return "Something is wrong, without saying what.";
      const { code, message, is_transient } = parsed.data.error;
      return code === 190 || code === 102 ? "login" : is_transient || BUSY.has(code ?? -1) ? "again" : message;
    },
  );
  return body as Record<string, unknown>;
}

async function metaAll<T>(path: string, params: Record<string, string>, token: string): Promise<T[]> {
  const all: T[] = [];
  let after = "";
  for (let page = 0; page < 500; page++) {
    const body = (await meta(path, { ...params, ...(after && { after }) }, token)) as { data?: T[]; paging?: { next?: string; cursors?: { after?: string } } };
    all.push(...(body.data ?? []));
    after = body.paging?.next ? (body.paging.cursors?.after ?? "") : "";
    if (!after) break;
  }
  return all;
}

type Action = { action_type: string; value: string };
interface Insight {
  campaign_name: string; adset_name: string; ad_name: string; date_start: string;
  spend?: string; impressions?: string; reach?: string; inline_link_clicks?: string;
  actions?: Action[]; action_values?: Action[];
}

/** The first kind that the account has at all is used for everything, so that no purchase counts twice. */
const RESULTS = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase", "lead", "onsite_conversion.lead_grouped", "complete_registration", "omni_app_install"];

const metaStatus = (status: string): Status => (status === "ACTIVE" ? "ACTIVE" : ["ARCHIVED", "DELETED"].includes(status) ? "ENDED" : "PAUSED");
/** Budgets come in the smallest unit of the currency. Some currencies have none. */
const NO_CENTS = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);

export const metaClient: Client = {
  async accounts(token) {
    const found = await metaAll<{ account_id: string; name?: string; currency: string; account_status: number }>("me/adaccounts", { fields: "account_id,name,currency,account_status", limit: "100" }, token);
    return found.filter((a) => a.account_status === 1).map((a) => ({ id: a.account_id, name: a.name || a.account_id, currency: a.currency }));
  },
  async read(token, account, from, to) {
    const insights: Insight[] = [];
    // One week at a time. Big accounts run into a time limit otherwise.
    for (let start = from; start <= to; start = addDays(start, 7)) {
      const until = addDays(start, 6) < to ? addDays(start, 6) : to;
      insights.push(
        ...(await metaAll<Insight>(
          `act_${account}/insights`,
          {
            level: "ad", time_increment: "1", limit: "500", time_range: JSON.stringify({ since: start, until }),
            fields: "campaign_name,adset_name,ad_name,spend,impressions,reach,inline_link_clicks,actions,action_values",
          },
          token,
        )),
      );
    }
    const kinds = new Set(insights.flatMap((i) => (i.actions ?? []).map((a) => a.action_type)));
    const kind = RESULTS.find((k) => kinds.has(k));
    const of = (actions: Action[] | undefined) => number(actions?.find((a) => a.action_type === kind)?.value);
    const rows = new Map<string, Row>();
    for (const i of insights) {
      const row: Row = {
        platform: "META", campaign: i.campaign_name, adset: i.adset_name, ad: i.ad_name, from: i.date_start, to: i.date_start,
        spend: number(i.spend), impressions: number(i.impressions), clicks: number(i.inline_link_clicks), conversions: of(i.actions), revenue: of(i.action_values), reach: number(i.reach),
      };
      merge(rows, row);
    }
    const [list, sets, about] = [
      await metaAll<{ id: string; name: string; effective_status: string; daily_budget?: string }>(`act_${account}/campaigns`, { fields: "id,name,effective_status,daily_budget", limit: "200" }, token),
      await metaAll<{ campaign_id: string; effective_status: string; daily_budget?: string }>(`act_${account}/adsets`, { fields: "campaign_id,effective_status,daily_budget", limit: "200" }, token),
      await meta(`act_${account}`, { fields: "currency" }, token),
    ];
    const unit = NO_CENTS.has(String(about.currency)) ? 1 : 100;
    const campaigns = list.map((c): CampaignInfo => {
      const budget = number(c.daily_budget) || sets.filter((s) => s.campaign_id === c.id && s.effective_status === "ACTIVE").reduce((sum, s) => sum + number(s.daily_budget), 0);
      return { platform: "META", campaign: c.name, status: metaStatus(c.effective_status), dailyBudget: budget ? budget / unit : null };
    });
    return { rows: [...rows.values()], campaigns };
  },
};

/** Two ads may have the same name. Their numbers belong together then. */
function merge(rows: Map<string, Row>, row: Row): void {
  const key = JSON.stringify([row.campaign, row.adset, row.ad, row.from]);
  const same = rows.get(key);
  if (!same) return void rows.set(key, row);
  for (const k of ["spend", "impressions", "clicks", "conversions", "revenue"] as const) same[k] += row[k];
  same.reach = same.reach === null || row.reach === null ? null : same.reach + row.reach;
}

export async function metaToken(code: string, redirect: string): Promise<{ token: string; expiresAt: Date | null }> {
  const ask = async (params: Record<string, string>) =>
    (await call(
      "Meta",
      () => fetch(`${graph()}/oauth/access_token?${new URLSearchParams({ client_id: env().META_APP_ID, client_secret: env().META_APP_SECRET, ...params })}`, { signal: AbortSignal.timeout(20_000) }),
      () => "The login did not work. Start again, please.",
    )) as { access_token: string; expires_in?: number };
  const short = await ask({ code, redirect_uri: redirect });
  // The first token lives for an hour, this one for about 60 days.
  const long = await ask({ grant_type: "fb_exchange_token", fb_exchange_token: short.access_token });
  return { token: long.access_token, expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null };
}

// ---- Google Ads ------------------------------------------------------------------------------------

async function google(path: string, token: string, query?: string): Promise<unknown> {
  return call(
    "Google Ads",
    () =>
      fetch(`https://googleads.googleapis.com/${env().GOOGLE_ADS_API_VERSION}/${path}`, {
        method: query ? "POST" : "GET",
        headers: { authorization: `Bearer ${token}`, "developer-token": env().GOOGLE_ADS_DEVELOPER_TOKEN, "content-type": "application/json" },
        ...(query && { body: JSON.stringify({ query }) }),
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      }),
    (error, status) => {
      if (status === 401) return "login";
      const first = Array.isArray(error) ? (error[0] as unknown) : error;
      return z.object({ error: z.object({ message: z.string() }) }).safeParse(first).data?.error.message ?? "Something is wrong, without saying what.";
    },
  );
}

const search = async <T>(token: string, account: string, query: string): Promise<T[]> =>
  ((await google(`customers/${account}/googleAds:searchStream`, token, query)) as { results?: T[] }[]).flatMap((part) => part.results ?? []);

/** What is stored is the refresh token. It is good for a fresh access token of one hour. */
const access = async (refresh: string): Promise<string> => {
  try {
    return (await googleTokens({ grant_type: "refresh_token", refresh_token: refresh })).access_token;
  } catch {
    throw new ConnectAgain();
  }
};

const googleStatus = (s: string): Status => (s === "ENABLED" ? "ACTIVE" : s === "REMOVED" ? "ENDED" : "PAUSED");

export const googleClient: Client = {
  async accounts(refresh) {
    const token = await access(refresh);
    const { resourceNames = [] } = (await google("customers:listAccessibleCustomers", token)) as { resourceNames?: string[] };
    const all: Account[] = [];
    for (const name of resourceNames.slice(0, 50)) {
      const id = name.split("/")[1]!;
      try {
        const [found] = await search<{ customer: { descriptiveName?: string; currencyCode: string; manager?: boolean } }>(token, id, "SELECT customer.descriptive_name, customer.currency_code, customer.manager FROM customer LIMIT 1");
        if (found && !found.customer.manager) all.push({ id, name: found.customer.descriptiveName || id, currency: found.customer.currencyCode });
      } catch (error) {
        // An account that was closed answers with an error. The others are still good.
        if (error instanceof ConnectAgain) throw error;
      }
    }
    return all;
  },
  async read(refresh, account, from, to) {
    const token = await access(refresh);
    interface Result {
      campaign: { name: string; status: string };
      campaignBudget?: { amountMicros?: string };
      segments: { date: string };
      metrics: { costMicros?: string; impressions?: string; clicks?: string; conversions?: number; conversionsValue?: number };
    }
    const found = await search<Result>(
      token,
      account,
      `SELECT campaign.name, campaign.status, campaign_budget.amount_micros, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}'`,
    );
    const rows = new Map<string, Row>();
    const campaigns = new Map<string, CampaignInfo>();
    for (const r of found) {
      merge(rows, {
        platform: "GOOGLE", campaign: r.campaign.name, adset: "", ad: "", from: r.segments.date, to: r.segments.date,
        spend: number(r.metrics.costMicros) / 1e6, impressions: number(r.metrics.impressions), clicks: number(r.metrics.clicks),
        conversions: number(r.metrics.conversions), revenue: number(r.metrics.conversionsValue), reach: null,
      });
      campaigns.set(r.campaign.name, { platform: "GOOGLE", campaign: r.campaign.name, status: googleStatus(r.campaign.status), dailyBudget: number(r.campaignBudget?.amountMicros) / 1e6 || null });
    }
    return { rows: [...rows.values()], campaigns: [...campaigns.values()] };
  },
};

export const clients: Record<"META" | "GOOGLE", Client> = { META: metaClient, GOOGLE: googleClient };
