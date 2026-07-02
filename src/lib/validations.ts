import { z } from "zod";

export const copilotChatSchema = z.object({
  sessionId: z.string().cuid().optional(),
  message: z.string().min(1, "Message cannot be empty").max(4000),
});

export const creativeAnalyzeSchema = z.object({
  type: z.enum(["IMAGE", "VIDEO", "COPY"]),
  name: z.string().min(1).max(200),
  rawCopy: z.string().max(20000).optional(),
  assetUrl: z.string().url().optional(),
}).refine((data) => data.rawCopy || data.assetUrl, {
  message: "Provide either rawCopy or assetUrl",
});

export const reportGenerateSchema = z.object({
  type: z.enum(["DAILY_BRIEF", "WEEKLY_SUMMARY", "CUSTOM"]).default("DAILY_BRIEF"),
  periodStart: z.coerce.date().optional(),
  periodEnd: z.coerce.date().optional(),
});

export const campaignQuerySchema = z.object({
  platform: z.enum(["META", "GOOGLE", "TIKTOK", "TABOOLA"]).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "ENDED", "DRAFT"]).optional(),
  sort: z.enum(["spend", "roas", "cpa", "ctr", "conversions"]).default("spend"),
  order: z.enum(["asc", "desc"]).default("desc"),
  search: z.string().max(120).optional(),
});

export const budgetRecommendationActionSchema = z.object({
  campaignId: z.string().cuid(),
  campaignName: z.string(),
  action: z.enum(["accept", "dismiss"]),
});

export const integrationSyncSchema = z.object({
  platform: z.enum(["META", "GOOGLE", "TIKTOK", "TABOOLA"]),
});

export type CopilotChatInput = z.infer<typeof copilotChatSchema>;
export type CreativeAnalyzeInput = z.infer<typeof creativeAnalyzeSchema>;
export type ReportGenerateInput = z.infer<typeof reportGenerateSchema>;
export type CampaignQueryInput = z.infer<typeof campaignQuerySchema>;
