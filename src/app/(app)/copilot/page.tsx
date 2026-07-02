import { CopilotChat } from "@/features/copilot/copilot-chat";

export default function CopilotPage() {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-6 py-4">
        <h1 className="text-lg font-semibold text-foreground">AI Copilot</h1>
        <p className="text-sm text-muted-foreground">ChatGPT for media buyers — grounded in your live campaign data.</p>
      </div>
      <div className="flex-1 overflow-hidden">
        <CopilotChat />
      </div>
    </div>
  );
}
