/**
 * A made-up shop, so that everybody can try AdIntel without an account. We know what we broke in it,
 * so visitors can check whether AdIntel finds it. `tests/sample.test.ts` does the same.
 */
import { simulate, type Trouble, type Truth } from "../lab/simulate";
import { addDays, today } from "./days";
import { random } from "./stats";
import { DEFAULTS, type CampaignInfo, type Day, type Platform, type Row, type Settings } from "./types";

interface Story {
  platform: Platform;
  name: string;
  truth: Partial<Truth>;
  budget?: number;
  days?: number;
  /** Shares of the spend and how good the click rate is, compared with the others. */
  ads?: { name: string; share: number; ctr: number; cvr?: number; trouble?: Trouble }[];
  answer: string;
  /** What AdIntel should say. */
  expect: string;
}

const DAYS = 56;
const BASE: Truth = { cpm: 9, ctr: 0.014, cvr: 0.03, aov: 92, daily: 260, noise: 0.05, trouble: "nothing", left: 1, start: 999, often: 1.25 };

export const STORIES: Story[] = [
  {
    platform: "GOOGLE",
    name: "Linen shirts, search",
    truth: { cpm: 38, ctr: 0.052, cvr: 0.041, aov: 88, daily: 520, trouble: "page", left: 0.42, start: DAYS - 6 },
    budget: 540,
    answer: "Six days ago we broke the size menu on the shirt page. People click, but only 4 in 10 of the usual buyers get through.",
    expect: "page",
  },
  {
    platform: "TIKTOK",
    name: "Creators, spark ads",
    truth: { cpm: 5.5, ctr: 0.011, cvr: 0.026, aov: 79, daily: 380, trouble: "stopped", left: 0, start: DAYS - 3 },
    budget: 400,
    answer: "Three days ago we removed the pixel from the page.",
    expect: "stopped",
  },
  {
    platform: "META",
    name: "Summer dresses, new customers",
    truth: { cpm: 10.5, cvr: 0.031, aov: 98, daily: 450 },
    budget: 480,
    ads: [
      { name: "Beach film, 15 seconds", share: 0.55, ctr: 1.35, trouble: "ad-worn" },
      { name: "Fabric close-up", share: 0.25, ctr: 0.95 },
      { name: "Founder talks", share: 0.2, ctr: 1, cvr: 2.3 },
    ],
    answer: "People have seen the beach film too often. Its click rate has been falling for three weeks. The founder's video sells better, but gets the least money.",
    expect: "ad-worn",
  },
  {
    platform: "TABOOLA",
    name: "Magazine story, native",
    truth: { cpm: 4.6, ctr: 0.0062, cvr: 0.034, aov: 94, daily: 210, trouble: "price", left: 0.62, start: DAYS - 8 },
    budget: 220,
    answer: "Eight days ago another shop began to bid for the same places. Views cost half as much again.",
    expect: "price",
  },
  {
    platform: "META",
    name: "Broad test, home textiles",
    truth: { cpm: 12, ctr: 0.0085, cvr: 0.014, aov: 74, daily: 190 },
    budget: 200,
    answer: "It never worked. It costs more than it brings, week after week.",
    expect: "stop",
  },
  {
    platform: "META",
    name: "Visitors of the last 14 days",
    truth: { cpm: 14, ctr: 0.024, cvr: 0.062, aov: 104, daily: 150 },
    budget: 155,
    answer: "It works very well, and its budget is used up every day.",
    expect: "more",
  },
  {
    platform: "GOOGLE",
    name: "Our own name",
    truth: { cpm: 52, ctr: 0.16, cvr: 0.09, aov: 96, daily: 70 },
    budget: 240,
    answer: "It works very well too, but only so many people search for the name. It cannot spend more.",
    expect: "keep",
  },
  {
    platform: "GOOGLE",
    name: "Whole shop, automatic",
    truth: { cpm: 13, ctr: 0.017, cvr: 0.032, aov: 91, daily: 610, noise: 0.07 },
    budget: 620,
    answer: "Nothing happened. Some days are better and some are worse, as always.",
    expect: "nothing",
  },
  {
    platform: "META",
    name: "New colours, launch",
    truth: { cpm: 11, ctr: 0.013, cvr: 0.028, aov: 90, daily: 55 },
    budget: 60,
    days: 9,
    answer: "It started nine days ago. Nobody can know yet how good it is.",
    expect: "wait",
  },
];

export const SAMPLE_SETTINGS: Settings = { ...DEFAULTS, currency: "USD", margin: 0.55 };

export function sample(last: Day = addDays(today(), -1), seed = 11): { rows: Row[]; campaigns: CampaignInfo[] } {
  const from = addDays(last, 1 - DAYS);
  const rows: Row[] = [];
  STORIES.forEach((story, i) => {
    const ads = story.ads ?? [{ name: "", share: 1, ctr: 1 }];
    ads.forEach((ad, k) => {
      const truth: Truth = { ...BASE, ...story.truth };
      truth.daily *= ad.share;
      truth.ctr *= ad.ctr;
      truth.cvr *= ad.cvr ?? 1;
      if (ad.trouble) Object.assign(truth, { trouble: ad.trouble, left: 0.5, start: DAYS - 22 });
      const days = simulate(random(seed * 1000 + i * 10 + k), truth, from, DAYS);
      for (const { day, reach, ...totals } of days.slice(-(story.days ?? DAYS)))
        rows.push({
          ...{ platform: story.platform, campaign: story.name, adset: ad.name && "Women 25 to 54", ad: ad.name },
          ...{ from: day, to: day, reach: story.platform === "META" ? reach : null },
          ...totals,
        });
    });
  });
  const campaigns = STORIES.map((s) => ({ platform: s.platform, campaign: s.name, status: "ACTIVE" as const, dailyBudget: s.budget ?? null }));
  return { rows, campaigns };
}
