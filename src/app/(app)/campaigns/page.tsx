import { CampaignsTable } from "@/features/campaigns/campaigns-table";
import { CsvUploadDialog } from "@/features/campaigns/csv-upload-dialog";

export default function CampaignsPage() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Campaigns</h1>
          <p className="text-sm text-muted-foreground">Every campaign across Meta, Google, TikTok, and Taboola in one table.</p>
        </div>
        <CsvUploadDialog />
      </div>
      <CampaignsTable />
    </div>
  );
}
