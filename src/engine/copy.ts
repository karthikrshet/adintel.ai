/**
 * Reads ad copy before a platform does. These are the wordings that most often get an ad rejected,
 * and the lengths after which text is cut off. It knows words, not pictures and not the landing
 * page, and it does not decide for Meta or Google.
 */
import type { Platform } from "./types";

export interface Copy {
  platform: Platform;
  headline: string;
  text: string;
}

export interface CopyFinding {
  kind: "rule" | "length" | "advice";
  title: string;
  why: string;
  /** The words that it is about. */
  found: string;
  source: string | null;
}

const META = "https://transparency.meta.com/policies/ad-standards";
const GOOGLE = "https://support.google.com/adspolicy/answer";

/** Korean, Chinese and Japanese characters count twice at Google. */
export const width = (text: string): number =>
  [...text].reduce((n, c) => n + (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60]/.test(c) ? 2 : 1), 0);

const PERSONAL =
  "overweight|obese|fat|depressed|anxious|diabetic|disabled|broke|bankrupt|in debt|single|divorced|bald|lonely|an? addict|infertile|gay|lesbian|trans|muslim|hindu|christian|jewish|sikh|unemployed|elderly";
const CONDITION =
  "diabetes|depression|anxiety|debts?|acne|obesity|weight problem|hair loss|disability|cancer|divorce|religion|criminal record|credit score|illness|infertility";

interface Rule {
  on: Platform[];
  where: "headline" | "text" | "both";
  find: RegExp;
  title: string;
  why: string;
  source: string;
}

const RULES: Rule[] = [
  {
    on: ["META"],
    where: "both",
    find: new RegExp(`\\b(are|aren't|if|because|since) you(['’]re| are)?\\s(still |always |too |so |feeling )?(${PERSONAL})\\b|\\byou(['’]re| are) (too )?(${PERSONAL})\\b|\\byour (own )?(${CONDITION})\\b|\\b(do|if) you (have|suffer from|struggle with) (an? )?(${CONDITION})\\b`, "gi"),
    title: "Talks about something personal of the reader",
    why: "Meta does not allow ads that say or imply something about a person's body, health, money, faith or orientation. Write about the product, not about the reader.",
    source: `${META}/objectionable-content/privacy-violations-personal-attributes/`,
  },
  {
    on: ["META"],
    where: "both",
    find: /\b(lose|drop|shed|burn|gain)\s+(up to\s+)?\d+\s?(kg|kilos?|lbs?|pounds?|inches|cm)\b[^.!?]{0,40}\b(in|within)\b[^.!?]{0,15}\b(days?|weeks?|months?)\b|\b(get|become) rich\b|\bquick money\b|\bmake money fast\b|\b(earn|make)\s+[₹$€£]\s?[\d,.]+k?\s+(a|per|every)\s+(day|week|hour)\b|\bguaranteed (income|results?|returns?|profits?)\b|\bmiracle\b|\bcures?\b/gi,
    title: "Promises a result that nobody can promise",
    why: "Results within a fixed time, easy money and cures are not allowed. Say what the product does, and for whom it did it.",
    source: `${META}/deceptive-content/unrealistic-outcomes`,
  },
  {
    on: ["META"],
    where: "both",
    find: /\bbefore\s?(and|&|\/|-)\s?after\b/gi,
    title: "Before and after",
    why: "Comparisons of bodies before and after are often rejected in health and beauty ads.",
    source: `${META}/objectionable-content/personal-health-and-appearance`,
  },
  {
    on: ["GOOGLE"],
    where: "headline",
    find: /!/g,
    title: "Exclamation mark in the headline",
    why: "Google rejects it in headlines. In the description, one is fine.",
    source: `${GOOGLE}/6021546`,
  },
  {
    on: ["GOOGLE"],
    where: "both",
    find: /([!?.,*])\1+|[★►✔✅🔥👉]|\p{Extended_Pictographic}/gu,
    title: "Repeated signs or symbols",
    why: "Signs that are only there to get attention, and emoji, are not allowed.",
    source: `${GOOGLE}/14847994`,
  },
  {
    on: ["GOOGLE"],
    where: "both",
    find: /\bclick here\b/gi,
    title: "“Click here”",
    why: "A call that could stand under any ad is not allowed. Say what happens after the click.",
    source: `${GOOGLE}/14848297`,
  },
  {
    on: ["GOOGLE"],
    where: "both",
    find: /(?:\+|\b)\d[\d ()-]{8,}\d\b/g,
    title: "Phone number in the text",
    why: "Google has a call asset for that. In the text it is not allowed.",
    source: `${GOOGLE}/6021546`,
  },
  {
    on: ["GOOGLE"],
    where: "both",
    find: /\b(?!ASAP|FAQ|USA|GST|EMI|COD|DIY|USB|LED|SUV|GMT|IST|HD|TV|AI|PC|UK|EU|US|UV|SPF|XXL|XL)\p{Lu}{4,}\b/gu,
    title: "Words in capital letters",
    why: "Only abbreviations and names may be written like that.",
    source: `${GOOGLE}/14848295`,
  },
];

const ACTION = /\b(shop|buy|get|order|book|try|see|start|join|find|discover|download|learn|compare|check|claim|visit|call|save|choose|explore|sign up|apply|read|watch)\b/i;

export function readCopy({ platform, headline, text }: Copy): CopyFinding[] {
  const found: CopyFinding[] = [];
  for (const rule of RULES) {
    if (!rule.on.includes(platform)) continue;
    const parts = rule.where === "headline" ? [headline] : rule.where === "text" ? [text] : [headline, text];
    const hits = [...new Set(parts.flatMap((part) => [...part.matchAll(rule.find)].map((m) => m[0].trim())))];
    if (hits.length)
      found.push({ kind: "rule", title: rule.title, why: rule.why, found: hits.slice(0, 4).join(", "), source: rule.source });
  }

  const long = (title: string, why: string, value: string, source: string | null) =>
    found.push({ kind: "length", title, why, found: `${width(value)} characters`, source });
  if (platform === "GOOGLE") {
    const source = "https://support.google.com/google-ads/answer/1704389";
    if (width(headline) > 30) long("Headline too long", "Google takes 30 characters.", headline, source);
    if (width(text) > 90) long("Description too long", "Google takes 90 characters.", text, source);
  } else if (platform === "META") {
    const source = "https://www.facebook.com/business/ads-guide/update/image/facebook-feed";
    if (headline.length > 27) long("Headline gets cut off", "Meta recommends 27 characters in the feed.", headline, source);
    if (text.length > 150) long("The end is hidden", "Meta recommends 50 to 150 characters. Put the most important thing first.", text, source);
  } else if (platform === "TIKTOK" && text.length > 100)
    long("Text too long", "TikTok takes 100 characters.", text, null);

  const advice = (title: string, why: string, words = "") => found.push({ kind: "advice", title, why, found: words, source: null });
  if (text && !ACTION.test(`${headline} ${text}`)) advice("No next step", "Nothing says what the reader should do now.");
  const longest = text.split(/[.!?\n]+/).sort((a, b) => b.length - a.length)[0]?.trim() ?? "";
  if (longest.split(/\s+/).length > 22) advice("A very long sentence", "People scroll. Make two of it.", `${longest.slice(0, 60)}…`);
  if (text && !/\d/.test(`${headline} ${text}`) && text.split(/\s+/).length > 6)
    advice("Nothing to hold on to", "A price, a number or a date makes a claim believable.");
  return found;
}
