import { BudgetRecommendations } from "@/features/budget-agent/budget-recommendations";

export default function BudgetAgentPage() {
  return (
    <div className="mx-auto max-w-[900px] space-y-6 p-6">
      <div>
        <h1 className="text-lg font-semibold text-foreground">Budget Optimization Agent</h1>
        <p className="text-sm text-muted-foreground">AI-ranked budget moves across every active campaign, based on ROAS, CPA, CTR, and conversion rate.</p>
      </div>
      <BudgetRecommendations />
    </div>
  );
}
