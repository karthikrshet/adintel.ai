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

        const today = new Date();
        today.setHours(0, 0, 0, 0);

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

        // Record daily metric snapshot to power dashboard trends and KPIs
        await tx.campaignMetric.upsert({
          where: {
            campaignId_date: {
              campaignId: campaign.id,
              date: today,
            },
          },
          update: {
            spend: row.spend,
            revenue: row.revenue,
            impressions: row.impressions,
            clicks: row.clicks,
            conversions: row.conversions,
          },
          create: {
            campaignId: campaign.id,
            date: today,
            spend: row.spend,
            revenue: row.revenue,
            impressions: row.impressions,
            clicks: row.clicks,
            conversions: row.conversions,
          },
        });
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
