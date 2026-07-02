"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Loader2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Textarea } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TYPE_LABELS = { COPY: "Ad Copy", IMAGE: "Image", VIDEO: "Video" } as const;

export function CreativeUploadForm() {
  const router = useRouter();
  const [type, setType] = useState<keyof typeof TYPE_LABELS>("COPY");
  const [name, setName] = useState("");
  const [rawCopy, setRawCopy] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/creative/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          name: name || "Untitled creative",
          rawCopy: rawCopy || undefined,
          assetUrl: assetUrl || undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Analysis failed");
      }
      setName("");
      setRawCopy("");
      setAssetUrl("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-primary" /> Analyze a Creative
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <form onSubmit={handleSubmit} className="space-y-3">
          <Tabs value={type} onValueChange={(v) => setType(v as keyof typeof TYPE_LABELS)}>
            <TabsList>
              {Object.entries(TYPE_LABELS).map(([key, label]) => (
                <TabsTrigger key={key} value={key}>{label}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Creative name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. VSL #6 — New Hook" />
          </div>

          {type === "COPY" ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Ad copy</label>
              <Textarea
                value={rawCopy}
                onChange={(e) => setRawCopy(e.target.value)}
                placeholder="Paste the ad copy, script, or transcript…"
                rows={5}
              />
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Asset URL</label>
                <Input value={assetUrl} onChange={(e) => setAssetUrl(e.target.value)} placeholder="https://…" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Transcript / caption (optional, improves analysis)</label>
                <Textarea value={rawCopy} onChange={(e) => setRawCopy(e.target.value)} placeholder="Paste any on-screen text or voiceover…" rows={3} />
              </div>
            </>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {loading ? "Analyzing…" : "Analyze Creative"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
