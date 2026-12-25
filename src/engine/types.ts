/** A calendar day, "2026-12-24". Days have no time zone: they are what the ad platform calls a day. */
export type Day = string;

export const PLATFORMS = ["META", "GOOGLE", "TIKTOK", "TABOOLA", "OTHER"] as const;
export type Platform = (typeof PLATFORMS)[number];

export type Status = "ACTIVE" | "PAUSED" | "ENDED";

/** What one campaign, ad set or ad did in a period. With a daily export, `from` equals `to`. */
export interface Row {
  platform: Platform;
  campaign: string;
  adset: string;
  ad: string;
  from: Day;
  to: Day;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
  /** People reached. Only some exports have it. */
  reach: number | null;
}

/** What the export says about a campaign itself. `null` means that it does not say. */
export interface CampaignInfo {
  platform: Platform;
  campaign: string;
  status: Status | null;
  dailyBudget: number | null;
}

export interface Settings {
  currency: string;
  /** What the account is run for. Without any revenue in the data, "cpa" is used in any case. */
  goal: "roas" | "cpa";
  /** The ROAS or the cost per conversion to reach. `null`: worked out from the margin. */
  target: number | null;
  /** What is left of ₹1 of revenue before ad cost. 1 for commissions, perhaps 0.4 for a shop. */
  margin: number;
  /** Days to compare with the same number of days before. Whole weeks, because Sundays differ. */
  window: 7 | 14 | 28;
  /** The last days are left out, because conversions still arrive for them. */
  skipDays: number;
  /** How much a budget may change in one step. */
  maxStep: number;
  /** How much of the usual return the next rupee brings. 1 would mean: scaling costs nothing. */
  nextRupee: number;
}

export const DEFAULTS: Settings = {
  currency: "USD",
  goal: "roas",
  target: null,
  margin: 1,
  window: 7,
  skipDays: 0,
  maxStep: 0.2,
  nextRupee: 0.7,
};

export interface Totals {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
}

/** `null` always means "cannot be known", never 0. A CPA of 0 would look like the best one. */
export interface Rates {
  cpm: number | null;
  ctr: number | null;
  cvr: number | null;
  aov: number | null;
  cpa: number | null;
  roas: number | null;
  cpc: number | null;
}

/** The four things that make up the cost of a conversion and the return on it. */
export const LINKS = ["price", "ad", "page", "basket"] as const;
export type Link = (typeof LINKS)[number];
