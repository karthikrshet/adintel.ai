"use client";

/** Where the screens get their data: from memory in the demo, or from the server. */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ask, readExport, sample, SAMPLE_SETTINGS, today, view, withoutAnswered, DEFAULTS,
  type Answer, type Answered, type Campaign, type CampaignInfo, type CopyFinding, type Platform, type Row, type Settings, type View,
} from "@/engine";

export interface ImportOptions {
  platform?: Platform;
  from?: string;
  to?: string;
}
export type Reply = Answer & { by?: "ai" | "engine"; note?: string };
export interface Variant {
  idea: string;
  headline: string;
  text: string;
  findings: CopyFinding[];
}
export interface ImportLine {
  id: string;
  source: string;
  name: string;
  rows: number;
  from: string;
  to: string;
  skipped: number;
  createdAt: string;
  by: string | null;
}
export interface Connection {
  platform: "META" | "GOOGLE";
  accountId: string | null;
  accountName: string | null;
  syncedAt: string | null;
  error: string | null;
}

export interface Source extends View {
  kind: "demo" | "server";
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
  settings: Settings;
  ai: boolean;
  imports: ImportLine[];
  connections: Connection[];
  available: { META: boolean; GOOGLE: boolean };
  /** True while the demo still shows the made-up shop. */
  madeUp: boolean;
  decide(c: Campaign, answer: "done" | "no"): Promise<void>;
  undo(x: Answered): Promise<void>;
  ask(question: string): Promise<Reply>;
  load(name: string, text: string, options: ImportOptions): Promise<void>;
  save(settings: Settings): Promise<void>;
  reload(): Promise<void>;
  reset(): void;
}

// ---- The demo: everything stays in this tab -----------------------------------------------------------

interface Local {
  rows: Row[];
  campaigns: CampaignInfo[];
  settings: Settings;
  answers: Answered[];
  imports: ImportLine[];
  madeUp: boolean;
  name: string;
}

const fresh = (): Local => ({ ...sample(), settings: SAMPLE_SETTINGS, answers: [], imports: [], madeUp: true, name: "Linen shop (made up)" });

/** A file that somebody drops on the first page is opened on the next one. */
let handed: Local | null = null;

export function readInto(state: Local, name: string, text: string, options: ImportOptions): Local {
  const parsed = readExport(text, { now: today(), ...(options.platform && { platform: options.platform }) });
  if (!parsed.dated) for (const row of parsed.rows) Object.assign(row, { from: options.from, to: options.to });
  const base = state.madeUp ? { ...state, rows: [], campaigns: [], answers: [], imports: [], settings: { ...DEFAULTS, currency: parsed.currency ?? "USD" } } : state;
  if (parsed.currency && base.imports.length && parsed.currency !== base.settings.currency)
    throw new Error(`This file is in ${parsed.currency}, the other data is in ${base.settings.currency}. They cannot be added up.`);
  const key = (r: Row) => JSON.stringify([r.platform, r.campaign, r.adset, r.ad, r.from, r.to]);
  const rows = new Map([...base.rows, ...parsed.rows].map((r) => [key(r), r]));
  const infos = new Map([...base.campaigns, ...parsed.campaigns].map((c) => [`${c.platform}:${c.campaign}`, c]));
  const days = parsed.rows.flatMap((r) => [r.from, r.to]).sort();
  return {
    ...base,
    rows: [...rows.values()],
    campaigns: [...infos.values()],
    madeUp: false,
    name: "Your data",
    imports: [{ id: crypto.randomUUID(), source: "file", name, rows: parsed.rows.length, from: days[0]!, to: days.at(-1)!, skipped: parsed.skipped.length, createdAt: new Date().toISOString(), by: null }, ...base.imports],
  };
}

export const handOver = (name: string, text: string, options: ImportOptions) => void (handed = readInto(fresh(), name, text, options));

export function useDemo(): Source | null {
  const [state, setState] = useState<Local | null>(null);
  // The sample ends yesterday, so it can only be made in the browser of the visitor.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setState(handed ?? fresh()), []);
  const seen = useMemo(() => state && view(state.rows, state.campaigns, state.answers, state.settings), [state]);
  if (!state || !seen) return null;
  const change = (next: Partial<Local>) => setState({ ...state, ...next });
  return {
    ...seen,
    kind: "demo", id: "demo", role: "owner", ai: false, connections: [], available: { META: false, GOOGLE: false },
    name: state.name, settings: state.settings, imports: state.imports, madeUp: state.madeUp,
    async decide(c, answer) {
      const { kind, title, step } = c.decision!;
      change({ answers: [{ platform: c.platform, campaign: c.campaign, kind, title, step, answer, day: seen.analysis!.to, by: null }, ...state.answers] });
    },
    async undo(x) {
      change({ answers: state.answers.filter((y) => y !== x) });
    },
    ask: async (question) => ask(withoutAnswered(seen.analysis!, state.answers), question),
    async load(name, text, options) {
      setState(readInto(state, name, text, options));
    },
    async save(settings) {
      change({ settings });
    },
    async reload() {},
    reset: () => setState((handed = fresh())),
  };
}

// ---- The server -----------------------------------------------------------------------------------------

export class Failed extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method, ...(body !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
  } catch {
    throw new Failed("The server does not answer. Check your connection.", 0);
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Failed(data.error ?? `The server answered with status ${response.status}.`, response.status);
  return data as T;
}

type Loaded = View & { workspace: { id: string; name: string; role: Source["role"]; settings: Settings }; imports: ImportLine[]; connections: Connection[]; available: Source["available"]; ai: boolean };

export function useServer(id: string): { source: Source | null; problem: Failed | null } {
  const [data, setData] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<Failed | null>(null);
  const path = `/api/w/${id}`;
  const reload = useCallback(async () => {
    try {
      setData(await api<Loaded>("GET", path));
      setProblem(null);
    } catch (error) {
      setProblem(error as Failed);
    }
  }, [path]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => void reload(), [reload]);
  if (!data) return { source: null, problem };
  const { workspace, ...rest } = data;
  const then = async (work: Promise<unknown>) => {
    await work;
    await reload();
  };
  return {
    problem,
    source: {
      ...rest, ...workspace,
      kind: "server", madeUp: false, reload,
      decide: (c, answer) => then(api("POST", `${path}/decisions`, { platform: c.platform, campaign: c.campaign, answer })),
      undo: (x) => then(api("DELETE", `${path}/decisions`, { platform: x.platform, campaign: x.campaign, day: x.day })),
      ask: (question) => api<Reply>("POST", `${path}/ask`, { question }),
      load: (name, text, options) => then(api("POST", `${path}/import`, { name, text, ...options })),
      save: (settings) => then(api("PATCH", path, { settings })),
      reset: () => undefined,
    },
  };
}
