"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Go, Logo, Problem, useQuery } from "./parts";
import { Ads, Budget, CampaignPage, Campaigns, Results, Today } from "./screens";
import { Data, SettingsScreen } from "./setup";
import { useDemo, useServer, type Source } from "./source";

const TABS = [["today", "Today"], ["campaigns", "Campaigns"], ["ads", "Ads"], ["budget", "Budget"], ["results", "Results"], ["data", "Data"], ["settings", "Settings"]] as const;

export function Workspace({ s }: { s: Source }) {
  const query = useQuery();
  const empty = !s.analysis;
  const wanted = TABS.find(([key]) => key === query.get("view"))?.[0] ?? "today";
  const view = empty && !["data", "settings"].includes(wanted) ? "data" : wanted;
  // On a phone, the row of screens is longer than the phone.
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    const tab = menu.current?.querySelector<HTMLElement>("[aria-current]");
    if (tab) menu.current!.scrollLeft = tab.offsetLeft - menu.current!.offsetLeft - 60;
  }, [view]);
  const campaign = s.analysis?.campaigns.find((c) => c.id === query.get("campaign"));
  return (
    <div className="app">
      <header className="bar">
        <Link href="/" className="home" aria-label="AdIntel, start page"><Logo /></Link>
        <p className="shop">{s.name}{s.kind === "server" && <> <Link href="/start">switch</Link></>}</p>
        <nav aria-label="Screens" ref={menu}>
          {TABS.map(([key, name]) => <Go key={key} to={key === "today" ? {} : { view: key }} current={view === key}>{name}</Go>)}
        </nav>
      </header>
      <main>
        {empty && <p className="hint">There is no data yet. Load an export, and AdIntel begins.</p>}
        {!empty && view === "today" && <Today s={s} />}
        {!empty && view === "campaigns" && (campaign ? <CampaignPage key={campaign.id} s={s} c={campaign} /> : <Campaigns s={s} />)}
        {!empty && view === "ads" && <Ads s={s} />}
        {!empty && view === "budget" && <Budget s={s} />}
        {!empty && view === "results" && <Results s={s} />}
        {view === "data" && <Data s={s} />}
        {view === "settings" && <SettingsScreen s={s} />}
      </main>
    </div>
  );
}

export function Demo() {
  const s = useDemo();
  return s ? <Workspace s={s} /> : <p className="loading">Reading the numbers…</p>;
}

export function Server({ id }: { id: string }) {
  const { source, problem } = useServer(id);
  if (problem?.status === 401) {
    window.location.replace("/login");
    return null;
  }
  if (!source) return problem ? <main className="narrow"><Problem>{problem.message}</Problem><p><Link href="/start">Your workspaces</Link></p></main> : <p className="loading">Reading the numbers…</p>;
  return <Workspace s={source} />;
}
