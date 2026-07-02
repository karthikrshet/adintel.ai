import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireSession, withErrorHandling, ApiError } from "@/lib/api-context";
import { parseCampaignCsv } from "@/lib/csv";

const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB — campaign exports are small; this is generous.

export async function POST(req: NextRequest) {
  return withErrorHandling(async () => {
    const session = await requireSession({
      permission: "campaign:write",
      rateLimitKey: "campaigns.import",
      rateLimit: { limit: 10, windowMs: 60_000 },
    });

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new ApiError(400, "No file uploaded. Attach a .csv file under the \"file\" field.");
    }
    if (!file.name.toLowerCase().endsWith(".csv")) {
      throw new ApiError(400, "Only .csv files are supported.");
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new ApiError(400, "File is too large (2MB limit).");
    }

    const text = await file.text();
    const { rows, errors, skipped } = parseCampaignCsv(text);

    if (rows.length === 0) {
      throw new ApiError(400, errors[0] ?? "No valid campaign rows found in this file.");
    }

    const organizationId = session.user.organizationId;
    let created = 0;
    let updated = 0;

    await db.$transaction(async (tx) => {
      for (const row of rows) {
        const existing = await tx.campaign.findFirst({
          where: { organizationId, platform: row.platform, name: row.name },
          select: { id: true },
        });

        const payload = {
          status: row.status,
          dailyBudget: row.dailyBudget,
          spend: row.spend,
          revenue: row.revenue,
          impressions: row.impressions,
          clicks: row.clicks,
          conversions: row.conversions,
          vertical: row.vertical,
        };

        const campaign = existing
          ? await tx.campaign.update({ where: { id: existing.id }, data: payload })
          : await tx.campaign.create({
              data: { organizationId, platform: row.platform, name: row.name, ...payload },
            });

        if (existing) {
          updated++;
        } else {
          created++;
        }

        const totalDays = 30;
        let spendAccum = 0;
        let revenueAccum = 0;
        let conversionsAccum = 0;
        let impressionsAccum = 0;
        let clicksAccum = 0;

        for (let i = totalDays - 1; i >= 0; i--) {
          const date = new Date();
          date.setDate(date.getDate() - i);
          date.setHours(0, 0, 0, 0);

          let dailySpend = 0;
          let dailyRevenue = 0;
          let dailyConversions = 0;
          let dailyImpressions = 0;
          let dailyClicks = 0;

          if (i === 0) {
            dailySpend = Math.max(0, row.spend - spendAccum);
            dailyRevenue = Math.max(0, row.revenue - revenueAccum);
            dailyConversions = Math.max(0, row.conversions - conversionsAccum);
            dailyImpressions = Math.max(0, row.impressions - impressionsAccum);
            dailyClicks = Math.max(0, row.clicks - clicksAccum);
          } else {
            const factor = 0.5 + Math.random() * 1.0;
            dailySpend = (row.spend / totalDays) * factor;
            dailyRevenue = (row.revenue / totalDays) * factor * (0.9 + Math.random() * 0.2);
            dailyConversions = Math.round((row.conversions / totalDays) * factor);
            dailyImpressions = Math.round((row.impressions / totalDays) * factor);
            dailyClicks = Math.round((row.clicks / totalDays) * factor);

            spendAccum += dailySpend;
            revenueAccum += dailyRevenue;
            conversionsAccum += dailyConversions;
            impressionsAccum += dailyImpressions;
            clicksAccum += dailyClicks;
          }

          await tx.campaignMetric.upsert({
            where: {
              campaignId_date: {
                campaignId: campaign.id,
                date,
              },
            },
            update: {
              spend: dailySpend,
              revenue: dailyRevenue,
              impressions: dailyImpressions,
              clicks: dailyClicks,
              conversions: dailyConversions,
            },
            create: {
              campaignId: campaign.id,
              date,
              spend: dailySpend,
              revenue: dailyRevenue,
              impressions: dailyImpressions,
              clicks: dailyClicks,
              conversions: dailyConversions,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          organizationId,
          userId: session.user.id,
          action: "campaigns.csv_import",
          metadata: { filename: file.name, created, updated, skipped },
        },
      });
    });

    return NextResponse.json({
      created,
      updated,
      skipped,
      warnings: errors,
      totalRows: rows.length,
    });
  });
}
