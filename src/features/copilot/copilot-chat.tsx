"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Sparkles, Bot, User as UserIcon } from "lucide-react";
import { Button, Textarea } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ChatCitation } from "@/types";

interface Message {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations?: ChatCitation[];
}

const SUGGESTED_PROMPTS = [
  "Which campaigns should I scale?",
  "Which campaigns are wasting money?",
  "What changed yesterday?",
  "Which creatives are fatiguing?",
  "What is my best performing campaign?",
];

export function CopilotChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [followUps, setFollowUps] = useState<string[]>(SUGGESTED_PROMPTS);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Load the last conversation from the DB on mount so history persists
    // across page navigations — "a persistent analyst" not "a chat window that resets."
    const savedSessionId = localStorage.getItem("copilot_session_id");
    if (!savedSessionId) return;
    setSessionId(savedSessionId);
    fetch(`/api/copilot/chat/history?sessionId=${savedSessionId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.messages) {
          setMessages(
            data.messages.map((m: { id: string; role: "USER" | "ASSISTANT"; content: string; citations?: import("@/types").ChatCitation[] }) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              citations: m.citations,
            }))
          );
        }
      })
      .catch(() => {
        // Non-fatal: just start with empty history
      });
  }, []);

  useEffect(() => {
    if (sessionId) localStorage.setItem("copilot_session_id", sessionId);
  }, [sessionId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMessage: Message = { id: crypto.randomUUID(), role: "USER", content: trimmed };
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);
    setFollowUps([]);

    try {
      const res = await fetch("/api/copilot/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, sessionId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "The copilot couldn't respond right now.");
      }
      const data = await res.json();
      setSessionId(data.sessionId);
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "ASSISTANT", content: data.answer, citations: data.citations },
      ]);
      setFollowUps(data.suggestedFollowUps ?? []);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "ASSISTANT",
          content: err instanceof Error ? err.message : "Something went wrong. Try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
        {messages.length === 0 && (
          <div className="mx-auto max-w-lg pt-10 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/15">
              <Sparkles className="h-5 w-5 text-primary" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-foreground">Ask about your campaigns</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              AdIntel AI reads directly from your live campaign data — every answer is grounded in real numbers, cited inline.
            </p>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((message) => (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn("flex gap-3", message.role === "USER" && "flex-row-reverse")}
            >
              <div
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                  message.role === "USER" ? "bg-secondary" : "bg-primary/15"
                )}
              >
                {message.role === "USER" ? (
                  <UserIcon className="h-3.5 w-3.5 text-secondary-foreground" />
                ) : (
                  <Bot className="h-3.5 w-3.5 text-primary" />
                )}
              </div>
              <div className={cn("max-w-[75%] space-y-2", message.role === "USER" && "flex flex-col items-end")}>
                <div
                  className={cn(
                    "whitespace-pre-wrap rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
                    message.role === "USER" ? "bg-primary text-primary-foreground" : "bg-surface-raised text-foreground"
                  )}
                >
                  {message.content}
                </div>
                {message.citations && message.citations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {message.citations.map((c) => (
                      <Badge key={c.campaignId} variant="outline" className="font-mono text-[10px] font-tabular">
                        {c.campaignName} · {c.value}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {loading && (
          <div className="flex gap-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15">
              <Bot className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-surface-raised px-3.5 py-3">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted-foreground"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-border p-4">
        {followUps.length > 0 && !loading && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {followUps.map((prompt) => (
              <button
                key={prompt}
                onClick={() => sendMessage(prompt)}
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-end gap-2"
        >
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Ask which campaigns to scale, cut, or investigate…"
            className="min-h-[44px] flex-1 resize-none"
            rows={1}
          />
          <Button type="submit" size="icon" disabled={loading || !input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
