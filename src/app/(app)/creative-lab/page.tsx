import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { CreativeIntelligenceService } from "@/services/creative-intelligence.service";
import { CreativeUploadForm } from "@/features/creative-lab/creative-upload-form";
import { CreativeCard } from "@/features/creative-lab/creative-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CreativeLabPage() {
  const session = await getServerSession(authOptions);
  const creatives = await CreativeIntelligenceService.list(session!.user.organizationId);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Creative Intelligence Lab</h1>
        <p className="text-sm text-muted-foreground">Upload a creative and get a full persuasion breakdown, plus 10 fresh headlines, CTAs, angles and variations.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <CreativeUploadForm />
        </div>
        <div className="space-y-4 lg:col-span-2">
          {creatives.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No creatives analyzed yet"
              description="Paste in ad copy or a creative link to get your first AI breakdown."
            />
          ) : (
            creatives.map((creative) => <CreativeCard key={creative.id} creative={creative} />)
          )}
        </div>
      </div>
    </div>
  );
}
