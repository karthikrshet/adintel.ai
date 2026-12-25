"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PLATFORM_NAMES, sayDay, times, type Settings } from "@/engine";
import { Loader } from "./loader";
import { CopyButton, go, Problem, useQuery, useWork } from "./parts";
import { api, type Source } from "./source";

const HOW = {
  META: "Ads Manager → Reports → Breakdown: Day → Export as CSV. With the columns Reach, Link clicks, Purchases and Purchases conversion value. Best is the level “Ads”.",
  GOOGLE: "Campaigns → Segment: Time, Day → Download as CSV. With the columns Conversions and Conv. value.",
  TIKTOK: "Campaign → Custom report → Dimensions: Campaign, Ad and By Day → Export as CSV.",
  TABOOLA: "Reports → By Day and Campaign → Export as CSV.",
};

export function Data({ s }: { s: Source }) {
  const { problem, busy, run } = useWork();
  return (
    <>
      <header className="page"><h1>Data</h1></header>
      <Problem>{problem}</Problem>
      {s.role !== "viewer" && (
        <section>
          <h2>Load an export</h2>
          <Loader onLoad={(...file) => s.load(...file).then(() => go({}))} note={s.kind === "demo" ? "CSV from Meta, Google, TikTok, Taboola or your own sheet. It is read in this tab and not uploaded." : "CSV from Meta, Google, TikTok, Taboola or your own sheet. Loading a day again replaces its numbers."} />
          <details>
            <summary>Where do I find the export?</summary>
            <dl className="how">{Object.entries(HOW).map(([p, text]) => <div key={p}><dt>{PLATFORM_NAMES[p as keyof typeof HOW]}</dt><dd>{text}</dd></div>)}</dl>
          </details>
        </section>
      )}
      {s.kind === "server" && <Connections s={s} />}
      {s.imports.length > 0 && (
        <section>
          <div className="titled"><h2>What is in here</h2>{s.kind === "server" && <a href={`/api/w/${s.id}/export`} download>Download everything as CSV</a>}</div>
          <div className="wide">
            <table>
              <thead><tr><th scope="col">Name</th><th scope="col">Days</th><th scope="col" className="num">Lines</th><th scope="col">Loaded</th><th scope="col"><span className="sr">Remove</span></th></tr></thead>
              <tbody>
                {s.imports.map((i) => (
                  <tr key={i.id}>
                    <th scope="row">{i.name}{i.skipped > 0 && <span className="quiet">{i.skipped} lines left out</span>}</th>
                    <td>{sayDay(i.from)} to {sayDay(i.to)}</td>
                    <td className="num">{i.rows.toLocaleString("en")}</td>
                    <td>{sayDay(i.createdAt.slice(0, 10))}{i.by && <span className="quiet">{i.by}</span>}</td>
                    <td>{s.kind === "server" && s.role !== "viewer" && <button disabled={busy} onClick={() => confirm(`Remove ${i.name} and its numbers?`) && void run(async () => { await api("DELETE", `/api/w/${s.id}/imports/${i.id}`); await s.reload(); })}>Remove</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {s.kind === "demo" && !s.madeUp && <p><button onClick={s.reset}>Back to the made-up shop</button></p>}
    </>
  );
}

function Connections({ s }: { s: Source }) {
  const query = useQuery();
  const { problem, busy, run } = useWork();
  const [choices, setChoices] = useState<{ platform: string; accounts: { id: string; name: string; currency: string }[] } | null>(null);
  const wanted = query.get("choose");
  const choose = useCallback((platform: string) => api<{ accounts: { id: string; name: string; currency: string }[] }>("GET", `/api/w/${s.id}/connect/${platform}`).then(({ accounts }) => setChoices({ platform, accounts })), [s.id]);
  const { run: runChoice } = useWork();
  useEffect(() => {
    if (wanted) void runChoice(() => choose(wanted));
    // Only when somebody comes back from the platform.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  const owner = s.role === "owner";
  return (
    <section>
      <h2>Connected accounts</h2>
      <Problem>{problem}</Problem>
      <ul className="connections">
        {(["META", "GOOGLE"] as const).map((p) => {
          const c = s.connections.find((x) => x.platform === p);
          const path = p.toLowerCase();
          const name = p === "META" ? "Meta" : "Google Ads";
          return (
            <li key={p}>
              <h3>{name}</h3>
              {!s.available[p] && !c && <p className="quiet">Not set up on this server. CSV exports of {name} work anyway.</p>}
              {s.available[p] && !c && (owner ? <p><a className="button main" href={`/api/w/${s.id}/connect/${path}/start`}>Connect {name}</a> <span className="quiet">AdIntel only asks for the right to read.</span></p> : <p className="quiet">An owner can connect it.</p>)}
              {c && (
                <>
                  <p>{c.accountName ?? "No account chosen yet"}{c.syncedAt && <span className="quiet"> Last read {sayDay(c.syncedAt.slice(0, 10))}</span>}</p>
                  <Problem>{c.error}</Problem>
                  {choices?.platform === path && (
                    <ul className="choices">
                      {choices.accounts.map((x) => <li key={x.id}><button disabled={busy} onClick={() => void run(async () => { await api("PUT", `/api/w/${s.id}/connect/${path}`, { account: x.id }); go({ view: "data" }, true); setChoices(null); await api("POST", `/api/w/${s.id}/connect/${path}/sync`); await s.reload(); })}>{x.name} <span className="quiet">{x.currency}</span></button></li>)}
                      {!choices.accounts.length && <li className="quiet">There is no active ad account behind this login.</li>}
                    </ul>
                  )}
                  <p className="buttons">
                    {c.accountId && s.role !== "viewer" && <button className="main" disabled={busy} onClick={() => void run(async () => { await api("POST", `/api/w/${s.id}/connect/${path}/sync`).finally(s.reload); })}>{busy ? "Reading…" : "Read the newest numbers"}</button>}
                    {owner && <button disabled={busy} onClick={() => void run(() => choose(path))}>Choose the account</button>}
                    {owner && <button disabled={busy} onClick={() => confirm(`Disconnect ${name}? The numbers stay.`) && void run(async () => { await api("DELETE", `/api/w/${s.id}/connect/${path}`); await s.reload(); })}>Disconnect</button>}
                  </p>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function SettingsScreen({ s }: { s: Source }) {
  const [form, setForm] = useState<Settings>(s.settings);
  const [saved, setSaved] = useState(false);
  const { problem, busy, run } = useWork();
  const set = (next: Partial<Settings>) => (setForm({ ...form, ...next }), setSaved(false));
  const locked = s.role !== "owner";
  const even = 1 / form.margin;
  return (
    <>
      <header className="page"><h1>Settings</h1></header>
      <form className="settings" onSubmit={(e) => (e.preventDefault(), void run(() => s.save(form)).then((ok) => setSaved(ok)))}>
        <fieldset disabled={locked}>
          <legend>What counts</legend>
          <label>The account is run for
            <select value={form.goal} onChange={(e) => set({ goal: e.target.value as Settings["goal"], target: null })}>
              <option value="roas">Sales, judged by ROAS</option>
              <option value="cpa">Leads or sign-ups, judged by their cost</option>
            </select>
          </label>
          {form.goal === "roas" && (
            <label>What is left of 100 in sales, before the ads?
              <input type="number" min={1} max={100} step={1} value={Math.round(form.margin * 100)} onChange={(e) => set({ margin: Math.min(1, Math.max(0.01, Number(e.target.value) / 100)) })} />
              <span className="quiet">After goods, shipping and fees. For commissions, 100. You break even at {times(even)} ROAS.</span>
            </label>
          )}
          <label>{form.goal === "roas" ? "ROAS to reach" : `Highest cost per conversion, in ${form.currency}`}
            <input type="number" min={0} step="any" value={form.target ?? ""} placeholder={form.goal === "roas" ? (even / form.nextRupee).toFixed(2) : "average of the account"} onChange={(e) => set({ target: Number(e.target.value) > 0 ? Number(e.target.value) : null })} />
            <span className="quiet">{form.goal === "roas" ? "Empty: the point at which more budget still pays off." : "Empty: campaigns are compared with each other."}</span>
          </label>
          <label>Currency
            <input value={form.currency} maxLength={3} pattern="[A-Z]{3}" required onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
          </label>
        </fieldset>
        <fieldset disabled={locked}>
          <legend>How it compares</legend>
          <label>Compare
            <select value={form.window} onChange={(e) => set({ window: Number(e.target.value) as Settings["window"] })}>
              <option value={7}>7 days with the 7 before</option>
              <option value={14}>14 days with the 14 before</option>
              <option value={28}>28 days with the 28 before</option>
            </select>
          </label>
          <label>Leave out the last days
            <input type="number" min={0} max={7} value={form.skipDays} onChange={(e) => set({ skipDays: Number(e.target.value) })} />
            <span className="quiet">If people often buy some days after the click.</span>
          </label>
          <label>Change a budget by at most, in percent
            <input type="number" min={5} max={50} value={Math.round(form.maxStep * 100)} onChange={(e) => set({ maxStep: Number(e.target.value) / 100 })} />
          </label>
          <label>More budget brings, in percent of the usual return
            <input type="number" min={30} max={100} value={Math.round(form.nextRupee * 100)} onChange={(e) => set({ nextRupee: Number(e.target.value) / 100 })} />
            <span className="quiet">70 is a careful guess. Use a higher number if you have scaled before without getting worse.</span>
          </label>
        </fieldset>
        <Problem>{problem}</Problem>
        {!locked && <p className="buttons"><button className="main" disabled={busy}>{busy ? "Saving…" : "Save"}</button>{saved && <span role="status">Saved</span>}</p>}
      </form>
      {s.kind === "server" && <People s={s} />}
    </>
  );
}

interface Person {
  id: string;
  name: string;
  email: string;
  role: Source["role"];
}

function People({ s }: { s: Source }) {
  const [data, setData] = useState<{ people: Person[]; history: { what: string; by: string | null; at: string }[] } | null>(null);
  const [link, setLink] = useState("");
  const [role, setRole] = useState<Person["role"]>("editor");
  const [slack, setSlack] = useState("");
  const [name, setName] = useState("");
  const [said, setSaid] = useState("");
  const { problem, busy, run } = useWork();
  const path = `/api/w/${s.id}`;
  const load = useCallback(() => api<NonNullable<typeof data>>("GET", `${path}/people`).then(setData), [path]);
  useEffect(() => void load().catch(() => undefined), [load]);
  const owner = s.role === "owner";
  const roles = <><option value="owner">Owner: everything</option><option value="editor">Editor: data and decisions</option><option value="viewer">Viewer: only looking</option></>;
  return (
    <>
      <section>
        <h2>People</h2>
        <Problem>{problem}</Problem>
        <ul className="people">
          {data?.people.map((p) => (
            <li key={p.id}>
              <span><strong>{p.name}</strong> <span className="quiet">{p.email}</span></span>
              {owner ? <select aria-label={`Role of ${p.name}`} value={p.role} disabled={busy} onChange={(e) => void run(async () => { await api("PATCH", `${path}/people/${p.id}`, { role: e.target.value }); await load(); })}>{roles}</select> : <span>{p.role}</span>}
              {owner && <button disabled={busy} onClick={() => confirm(`Remove ${p.name}?`) && void run(async () => { await api("DELETE", `${path}/people/${p.id}`); await load(); })}>Remove</button>}
            </li>
          ))}
        </ul>
        {owner && (
          <form className="line" onSubmit={(e) => (e.preventDefault(), void run(async () => setLink((await api<{ link: string }>("POST", `${path}/invites`, { role })).link)))}>
            <label>Invite somebody as <select value={role} onChange={(e) => setRole(e.target.value as Person["role"])}>{roles}</select></label>
            <button disabled={busy}>Make a link</button>
          </form>
        )}
        {link && <p className="hint"><code>{link}</code> <CopyButton text={link}>Copy</CopyButton> It works once, for seven days.</p>}
      </section>
      {owner && (
        <section>
          <h2>Slack</h2>
          <p>The daily brief can go to a channel. Make an <a href="https://api.slack.com/messaging/webhooks">incoming webhook</a>, and put its address here.</p>
          <form className="line" onSubmit={(e) => (e.preventDefault(), void run(async () => { await api("PATCH", path, { slack: slack || null }); setSaid(slack ? "Saved" : "Removed"); }))}>
            <label>Address <input type="url" value={slack} placeholder="https://hooks.slack.com/services/…" onChange={(e) => setSlack(e.target.value)} /></label>
            <button disabled={busy}>{slack ? "Save" : "Remove"}</button>
            <button type="button" disabled={busy} onClick={() => void run(async () => { await api("POST", `${path}/slack-test`); setSaid("Sent"); })}>Send today&apos;s brief</button>
            {said && <span role="status">{said}</span>}
          </form>
        </section>
      )}
      {data && data.history.length > 0 && (
        <section>
          <h2>What happened here</h2>
          <ul className="history">{data.history.slice(0, 30).map((h, i) => <li key={i}><span className="quiet">{sayDay(h.at.slice(0, 10))}</span> {h.by ?? "The daily run"} {h.what}</li>)}</ul>
        </section>
      )}
      {owner && (
        <section>
          <h2>Delete this workspace</h2>
          <p>All its data goes with it, and nobody can bring it back.</p>
          <form className="line" onSubmit={(e) => (e.preventDefault(), void run(async () => { await api("DELETE", path, { name }); window.location.assign("/start"); }))}>
            <label>Write “{s.name}” <input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="danger" disabled={busy || name !== s.name}>Delete it</button>
          </form>
          <p className="quiet">You can delete your account on the page with <Link href="/start">your workspaces</Link>.</p>
        </section>
      )}
    </>
  );
}
