import { GoogleGenerativeAI } from "@google/generative-ai";

// ---------------------------------------------------------------------------
// Thin wrapper around Gemini 2.5 Pro.
//
// Real-key path: calls the live API.
// Demo path (no GEMINI_API_KEY set, or the call throws/quota-fails): falls
// back to the supplied `fallback()` so every AI-powered feature in the app
// still works end-to-end out of the box for local dev / demos, instead of
// throwing a wall of "unset env var" errors. Swap in OPENAI_API_KEY by
// adding a sibling client with the same `generateText`/`generateJSON`
// signature — call sites never need to change.
// ---------------------------------------------------------------------------

const MODEL_NAME = "gemini-2.5-pro";

function getClient(): GoogleGenerativeAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  return new GoogleGenerativeAI(key);
}

export function isLiveAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

interface GenerateOptions {
  system?: string;
  temperature?: number;
}

export async function generateText(
  prompt: string,
  fallback: () => string,
  options: GenerateOptions = {}
): Promise<{ text: string; model: string; live: boolean }> {
  const client = getClient();
  if (!client) {
    return { text: fallback(), model: "rule-based-fallback", live: false };
  }

  try {
    const model = client.getGenerativeModel({
      model: MODEL_NAME,
      systemInstruction: options.system,
      generationConfig: { temperature: options.temperature ?? 0.4 },
    });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return { text, model: MODEL_NAME, live: true };
  } catch (err) {
    console.error("[gemini-client] generateText failed, using fallback:", err);
    return { text: fallback(), model: "rule-based-fallback", live: false };
  }
}

export async function generateJSON<T>(
  prompt: string,
  fallback: () => T,
  options: GenerateOptions = {}
): Promise<{ data: T; model: string; live: boolean }> {
  const client = getClient();
  if (!client) {
    return { data: fallback(), model: "rule-based-fallback", live: false };
  }

  try {
    const model = client.getGenerativeModel({
      model: MODEL_NAME,
      systemInstruction: options.system,
      generationConfig: {
        temperature: options.temperature ?? 0.3,
        responseMimeType: "application/json",
      },
    });
    const result = await model.generateContent(prompt);
    const raw = result.response.text();
    const data = JSON.parse(raw) as T;
    return { data, model: MODEL_NAME, live: true };
  } catch (err) {
    console.error("[gemini-client] generateJSON failed, using fallback:", err);
    return { data: fallback(), model: "rule-based-fallback", live: false };
  }
}
