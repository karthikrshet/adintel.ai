"use client";

import { useRef, useState } from "react";
import { addDays, decode, PLATFORM_NAMES, PLATFORMS, readExport, sayDay, today, type Parsed, type Platform } from "@/engine";
import type { ImportOptions } from "./source";
import { Problem, useWork } from "./parts";

interface Found {
  name: string;
  text: string;
  parsed: Parsed;
}

const FIELD_NAMES: Record<string, string> = { campaign: "Campaign", adset: "Ad set", ad: "Ad", day: "Day", from: "From", to: "To", status: "Status", budget: "Budget", spend: "Cost", impressions: "Views", clicks: "Clicks", conversions: "Conversions", revenue: "Revenue", reach: "Reach", roas: "ROAS", platform: "Platform" };

/** Choose a file, see what was understood, and then load it. Nothing is sent anywhere before that. */
export function Loader({ onLoad, note }: { onLoad: (name: string, text: string, options: ImportOptions) => Promise<void>; note: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [platform, setPlatform] = useState<Platform | "">("");
  const [from, setFrom] = useState(addDays(today(), -30));
  const [to, setTo] = useState(addDays(today(), -1));
  const { busy, problem, run } = useWork();

  const choose = (file: File | undefined) =>
    file &&
    void run(async () => {
      setFound(null);
      if (file.size > 20 * 1024 * 1024) throw new Error("This file is larger than 20 MB. Export fewer days at once.");
      const text = decode(new Uint8Array(await file.arrayBuffer()));
      const parsed = readExport(text, { now: today() });
      setPlatform(parsed.platformKnown ? parsed.platform : "");
      setFound({ name: file.name, text, parsed });
    });

  if (found) {
    const { parsed } = found;
    const spend = parsed.rows.reduce((s, r) => s + r.spend, 0);
    return (
      <form
        className="found"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await onLoad(found.name, found.text, { ...(!parsed.platformKnown && platform && { platform }), ...(!parsed.dated && { from, to }) });
            setFound(null);
          });
        }}
      >
        <h3>{found.name}</h3>
        <p>
          {parsed.rows.length.toLocaleString("en")} lines, {parsed.campaigns.length} campaigns, {Math.round(spend).toLocaleString("en")} {parsed.currency ?? ""} spent
          {parsed.dated && `, ${sayDay(parsed.from!)} to ${sayDay(parsed.to!)}`}
        </p>
        <dl className="columns">
          {Object.entries(parsed.columns).map(([field, column]) => (
            <div key={field}>
              <dt>{FIELD_NAMES[field]}</dt>
              <dd>{column}</dd>
            </div>
          ))}
        </dl>
        {!parsed.platformKnown && (
          <label>
            Where is it from?
            <select required value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
              <option value="" disabled>Choose the platform</option>
              {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_NAMES[p]}</option>)}
            </select>
          </label>
        )}
        {!parsed.dated && (
          <fieldset className="pair">
            <legend>The file has no dates. Which days does it cover?</legend>
            <label>From <input type="date" required value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>To <input type="date" required value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></label>
          </fieldset>
        )}
        {[...parsed.notes].map((n) => <p key={n} className="hint">{n}</p>)}
        {parsed.skipped.length > 0 && (
          <details>
            <summary>{parsed.skipped.length} lines are left out</summary>
            <ul>{parsed.skipped.slice(0, 50).map((s) => <li key={s.line}>Line {s.line}: {s.why}</li>)}</ul>
          </details>
        )}
        <Problem>{problem}</Problem>
        <p className="buttons">
          <button className="main" disabled={busy}>{busy ? "Loading…" : "Load it"}</button>
          <button type="button" onClick={() => setFound(null)}>Another file</button>
        </p>
      </form>
    );
  }

  return (
    <div
      className={over ? "loader over" : "loader"}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        choose(e.dataTransfer.files[0]);
      }}
    >
      <input ref={input} type="file" accept=".csv,.tsv,.txt" aria-label="Choose an export" onChange={(e) => (choose(e.target.files?.[0]), (e.target.value = ""))} />
      <button type="button" className="main" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Reading…" : "Choose an export"}</button>
      <p>{note}</p>
      <Problem>{problem}</Problem>
    </div>
  );
}
