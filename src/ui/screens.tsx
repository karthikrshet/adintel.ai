"use client";

import { useMemo, useState } from "react";
import {
  answerOf, change, count, EXAMPLES, idOf, money, openUntil, percent, planBudget, PLATFORM_NAMES, plural, rates, readCopy, sayDay, sayImpact, sayLink, sayResult, STORIES, sure, times, toMarkdown,
  type AccountPart, type Analysis, type Campaign, type CopyFinding, type Platform, type Totals,
} from "@/engine";
import { CampaignChain, ChainWithNumbers, LINK_NAMES } from "./chain";
import { Trend } from "./charts";
import { CopyButton, Go, KindTag, Problem, useWork } from "./parts";
import { api, type Reply, type Source, type Variant } from "./source";

const cash = (a: Analysis) => (v: number | null) => money(v === null ? null : Math.round(v), a.settings.currency);
const result = (a: Analysis) => (v: number | null) => sayResult(v, a.goal, a.settings.currency);
const resultName = (a: Analysis) => (a.goal === "roas" ? "ROAS" : "Cost per conversion");
const resultOf = (a: Analysis) => (t: Totals) => rates(t)[a.goal];

// ---- Today -------------------------------------------------------------------------------------------

export function Today({ s }: { s: Source }) {
  const a = s.analysis!;
  const b = s.brief!;
  const todo = a.campaigns.filter((c) => c.decision && ["fix", "stop", "more", "less"].includes(c.decision.kind) && !answerOf(c, s.answers, a.to));
  return (
    <>
      <header className="page">
        <p className="period">{b.period}, compared with the {a.daily ? `${a.settings.window} days` : "time"} before</p>
        <h1>{b.headline}</h1>
        <p className="lead">{b.why}</p>
      </header>

      {a.account && <ChainWithNumbers diagnosis={a.account} currency={a.settings.currency} />}
      {a.parts.length > 0 && <Split a={a} />}

      <dl className="numbers">
        {b.numbers.map((n) => (
          <div key={n.name}>
            <dt>{n.name}</dt>
            <dd>{n.now}</dd>
            <dd className={n.good === null ? "" : n.good ? "good" : "bad"}>{n.change}</dd>
          </div>
        ))}
      </dl>
      {b.notes.map((n) => <p key={n} className="hint">{n}</p>)}

      <section>
        <div className="titled">
          <h2>{todo.length ? `${plural(todo.length, "thing")} to do` : "Nothing to do today"}</h2>
          <CopyButton text={toMarkdown(b, s.name)}>Copy as text</CopyButton>
        </div>
        <ol className="todo">
          {todo.map((c) => <Todo key={c.id} c={c} s={s} />)}
        </ol>
        {b.rest && <p className="quiet">{b.rest}</p>}
      </section>

      <Ask s={s} />

      {a.days.length > 7 && (
        <section>
          <Trend days={a.days} value={resultOf(a)} say={result(a)} label={`${resultName(a)}, average of 7 days`} since={a.account?.since ?? null} />
        </section>
      )}
      {s.madeUp && <Answers s={s} />}
    </>
  );
}

const PART_NAMES = { ...Object.fromEntries(Object.entries(LINK_NAMES).map(([k, v]) => [k, v.long])), mix: "Money that moved" } as Record<AccountPart["link"], string>;

/** From before to after, step by step. The parts add up exactly. */
function Split({ a }: { a: Analysis }) {
  const say = result(a);
  const biggest = Math.max(...a.parts.map((p) => Math.abs(p.effect)), 1e-9);
  const good = (effect: number) => (a.goal === "roas" ? effect > 0 : effect < 0);
  return (
    <section>
      <h2>What the change is made of</h2>
      <table className="split">
        <caption className="sr">The change of {resultName(a)}, split into its causes</caption>
        <tbody>
          <tr className="end"><th scope="row">Before</th><td /><td className="num">{say(a.rates.before[a.goal])}</td><td /></tr>
          {a.parts.map((p) => (
            <tr key={p.link}>
              <th scope="row">{PART_NAMES[p.link]}</th>
              <td className="bar">
                <span className={good(p.effect) ? "good" : "bad"} style={{ width: `${(Math.abs(p.effect) / biggest) * 50}%`, [p.effect < 0 ? "right" : "left"]: "50%" }} />
              </td>
              <td className="num">{p.effect >= 0 ? "+" : "−"}{say(Math.abs(p.effect))}</td>
              <td className="quiet">{p.moved && p.mainly ? `mainly ${p.mainly}` : ""}</td>
            </tr>
          ))}
          <tr className="end"><th scope="row">Now</th><td /><td className="num">{say(a.rates.now[a.goal])}</td><td /></tr>
        </tbody>
      </table>
    </section>
  );
}

function Todo({ c, s }: { c: Campaign; s: Source }) {
  const { busy, problem, run } = useWork();
  const d = c.decision!;
  const worth = sayImpact(c, s.settings.currency);
  return (
    <li>
      <div className="what">
        <p className="who"><KindTag kind={d.kind} /> <Go to={{ view: "campaigns", campaign: c.id }}>{c.campaign}</Go> <span className="quiet">{PLATFORM_NAMES[c.platform]}</span></p>
        <h3>{d.title}</h3>
        <p>{d.reason}</p>
        {worth && <p className="worth">Worth {worth}</p>}
        <Problem>{problem}</Problem>
      </div>
      <CampaignChain diagnosis={c.diagnosis} size={24} />
      {s.role !== "viewer" && (
        <div className="buttons">
          <button className="main" disabled={busy} onClick={() => void run(() => s.decide(c, "done"))}>I did it</button>
          <button disabled={busy} onClick={() => void run(() => s.decide(c, "no"))}>Not now</button>
        </div>
      )}
    </li>
  );
}

function Answers({ s }: { s: Source }) {
  return (
    <details className="answers">
      <summary>This shop is made up. Show what was really broken in it</summary>
      <ul>
        {STORIES.map((story) => <li key={story.name}><Go to={{ view: "campaigns", campaign: idOf(story.platform, story.name) }}>{story.name}</Go>: {story.answer}</li>)}
      </ul>
      <p className="quiet">AdIntel does not get these answers. It only sees the numbers. {s.brief ? "Compare them with the list above." : ""}</p>
    </details>
  );
}

function Ask({ s }: { s: Source }) {
  const [question, setQuestion] = useState("");
  const [talk, setTalk] = useState<{ q: string; r: Reply }[]>([]);
  const { busy, problem, run } = useWork();
  const names = new Map(s.analysis!.campaigns.map((c) => [c.id, c.campaign]));
  const send = (q: string) =>
    void run(async () => {
      const r = await s.ask(q);
      setTalk((t) => [{ q, r }, ...t].slice(0, 8));
      setQuestion("");
    });
  return (
    <section className="ask">
      <h2>Ask about this account</h2>
      <form onSubmit={(e) => (e.preventDefault(), question.trim() && send(question.trim()))}>
        <label className="sr" htmlFor="question">Your question</label>
        <input id="question" value={question} maxLength={500} placeholder="Why did the result change?" onChange={(e) => setQuestion(e.target.value)} />
        <button className="main" disabled={busy || !question.trim()}>{busy ? "Thinking…" : "Ask"}</button>
      </form>
      <p className="examples">{EXAMPLES.map((q) => <button key={q} type="button" disabled={busy} onClick={() => send(q)}>{q}</button>)}</p>
      <Problem>{problem}</Problem>
      <div aria-live="polite">
        {talk.map(({ q, r }, i) => (
          <article key={talk.length - i}>
            <h3>{q}</h3>
            {r.text.split("\n").map((line, k) => <p key={k}>{line}</p>)}
            {r.note && <p className="hint">{r.note}</p>}
            {r.campaigns.length > 0 && <p className="quiet">Look at {r.campaigns.slice(0, 4).map((id, k) => <span key={id}>{k > 0 && ", "}<Go to={{ view: "campaigns", campaign: id }}>{names.get(id)}</Go></span>)}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

// ---- Campaigns ---------------------------------------------------------------------------------------

type SortKey = "spend" | "result" | "profit" | "advice";

export function Campaigns({ s }: { s: Source }) {
  const a = s.analysis!;
  const [sort, setSort] = useState<SortKey>("advice");
  const [platform, setPlatform] = useState<Platform | "">("");
  const [search, setSearch] = useState("");
  const say = cash(a);
  const list = a.campaigns
    .filter((c) => (!platform || c.platform === platform) && c.campaign.toLowerCase().includes(search.toLowerCase()))
    .toSorted((x, y) => {
      if (sort === "spend") return y.now.spend - x.now.spend;
      if (sort === "profit") return (y.profit ?? -Infinity) - (x.profit ?? -Infinity);
      if (sort === "result") return a.goal === "roas" ? (y.rates.roas ?? -1) - (x.rates.roas ?? -1) : (x.rates.cpa ?? Infinity) - (y.rates.cpa ?? Infinity);
      return 0;
    });
  const head = (key: SortKey, name: string, className = "") => (
    <th scope="col" className={className} aria-sort={sort === key ? "descending" : undefined}><button type="button" onClick={() => setSort(key)}>{name}</button></th>
  );
  return (
    <>
      <header className="page"><h1>Campaigns</h1></header>
      <div className="filters">
        <label>Search <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <label>Platform
          <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "")}>
            <option value="">All</option>
            {a.platforms.map((p) => <option key={p.platform} value={p.platform}>{PLATFORM_NAMES[p.platform]}</option>)}
          </select>
        </label>
      </div>
      <div className="wide">
        <table className="campaigns">
          <thead>
            <tr>{head("advice", "Campaign")}<th scope="col">Chain</th>{head("spend", "Spend", "num")}{head("result", resultName(a), "num")}{a.goal === "roas" && head("profit", "Profit", "num")}<th scope="col">Advice</th></tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <th scope="row"><Go to={{ view: "campaigns", campaign: c.id }}>{c.campaign}</Go><span className="quiet">{PLATFORM_NAMES[c.platform]}</span></th>
                <td><CampaignChain diagnosis={c.diagnosis} size={18} /></td>
                <td className="num">{say(c.now.spend)}</td>
                <td className="num">{sayResult(c.rates[a.goal], a.goal, a.settings.currency)}</td>
                {a.goal === "roas" && <td className={`num ${(c.profit ?? 0) < 0 ? "bad" : ""}`}>{say(c.profit)}</td>}
                <td>{c.decision ? <><KindTag kind={c.decision.kind} /> {c.decision.title}</> : <span className="quiet">not running</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="quiet">No campaign fits.</p>}
    </>
  );
}

export function CampaignPage({ s, c }: { s: Source; c: Campaign }) {
  const a = s.analysis!;
  const { currency } = a.settings;
  const answered = answerOf(c, s.answers, a.to);
  const { busy, problem, run } = useWork();
  const ads = a.ads.filter((x) => x.platform === c.platform && x.campaign === c.campaign);
  const story = s.madeUp && STORIES.find((x) => x.name === c.campaign);
  const worth = sayImpact(c, currency);
  return (
    <>
      <p className="back"><Go to={{ view: "campaigns" }}>All campaigns</Go></p>
      <header className="page">
        <p className="period">{PLATFORM_NAMES[c.platform]}{c.dailyBudget ? `, ${money(c.dailyBudget, currency)} a day` : ""}</p>
        <h1>{c.campaign}</h1>
        {c.diagnosis && <p className="lead"><strong>{c.diagnosis.what}.</strong> {c.diagnosis.why}</p>}
      </header>
      {c.diagnosis && c.diagnosis.parts.length > 0 && <ChainWithNumbers diagnosis={c.diagnosis} currency={currency} />}

      {c.decision && (
        <section className={`verdict ${c.decision.kind}`}>
          <p><KindTag kind={c.decision.kind} />{c.decision.sure !== null && <span className="quiet"> {sure(c.decision.sure)} sure</span>}</p>
          <h2>{c.decision.title}</h2>
          {/* Above it already says what changed and why. */}
          {!(c.diagnosis && c.decision.reason.startsWith(c.diagnosis.what)) && <p>{c.decision.reason}</p>}
          {c.diagnosis?.cause && <p>{c.diagnosis.action}</p>}
          {worth && <p className="worth">Worth {worth}, compared with changing nothing. It is wrong in one of five cases.</p>}
          <Problem>{problem}</Problem>
          {answered ? (
            <p className="buttons"><span>{answered.answer === "done" ? "Done" : "Decided against it"}. AdIntel looks at it again on {sayDay(openUntil(answered))}.</span><button disabled={busy} onClick={() => void run(() => s.undo(answered))}>Take it back</button></p>
          ) : (
            s.role !== "viewer" && ["fix", "stop", "more", "less"].includes(c.decision.kind) && (
              <p className="buttons"><button className="main" disabled={busy} onClick={() => void run(() => s.decide(c, "done"))}>I did it</button><button disabled={busy} onClick={() => void run(() => s.decide(c, "no"))}>Not now</button></p>
            )
          )}
        </section>
      )}

      <dl className="numbers">
        <div><dt>Spend</dt><dd>{cash(a)(c.now.spend)}</dd><dd>{a.daily ? change(c.before.spend ? c.now.spend / c.before.spend - 1 : null) : ""}</dd></div>
        <div><dt>Conversions</dt><dd>{count(c.now.conversions, currency)}</dd><dd>{a.daily ? change(c.before.conversions ? c.now.conversions / c.before.conversions - 1 : null) : ""}</dd></div>
        {a.goal === "roas" && <div><dt>ROAS</dt><dd>{times(c.rates.roas)}</dd><dd /></div>}
        <div><dt>Cost per conversion</dt><dd>{money(c.rates.cpa, currency)}</dd><dd>{c.limits?.target ? `target ${money(c.limits.target, currency)}` : ""}</dd></div>
        {a.goal === "roas" && <div><dt>Profit after ads</dt><dd>{cash(a)(c.profit)}</dd><dd /></div>}
      </dl>
      {c.days.length > 7 && (
        <section>
          <Trend days={c.days} value={resultOf(a)} say={result(a)} label={`${resultName(a)}, average of 7 days`} since={c.diagnosis?.since ?? null} />
          {c.diagnosis?.cause === "ad-worn" || c.diagnosis?.cause === "ad-changed" ? <Trend days={c.days} value={(t) => rates(t).ctr} say={(v) => percent(v, 2)} label="Share of viewers who click" since={c.diagnosis.since} /> : null}
        </section>
      )}
      {ads.length > 0 && <section><h2>Its ads</h2><AdTable a={a} ads={ads} /></section>}
      {story && <details className="answers"><summary>Show what was really broken here</summary><p>{story.answer}</p></details>}
    </>
  );
}

// ---- Ads ---------------------------------------------------------------------------------------------

function AdTable({ a, ads }: { a: Analysis; ads: Analysis["ads"] }) {
  const verdicts = { winner: "Wins", loser: "Loses", open: "Not decided yet", alone: "No other ad to compare with" };
  return (
    <div className="wide">
      <table className="ads">
        <thead><tr><th scope="col">Ad</th><th scope="col" className="num">Spend, 14 days</th><th scope="col" className="num">Cost per conversion</th><th scope="col">Is it the best one?</th><th scope="col">Worn out?</th></tr></thead>
        <tbody>
          {ads.map((x) => (
            <tr key={`${x.campaign}${x.adset}${x.ad}`}>
              <th scope="row">{x.ad}<span className="quiet">{x.adset}</span></th>
              <td className="num">{cash(a)(x.now.spend)}</td>
              <td className="num">{money(rates(x.now).cpa, a.settings.currency)}</td>
              <td className={x.verdict === "winner" ? "good" : x.verdict === "loser" ? "bad" : ""}>{verdicts[x.verdict]}{x.verdict !== "alone" && <span className="quiet">{sure(x.best)} probable</span>}</td>
              <td className={x.worn ? "bad" : ""}>{x.worn ? `Yes: ${sayLink(x.worn.from, "ad", "")} clicked at first, now ${sayLink(x.worn.to, "ad", "")}` : "No sign of it"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Ads({ s }: { s: Source }) {
  const a = s.analysis!;
  const groups = Object.entries(Object.groupBy(a.ads, (x) => x.campaign));
  return (
    <>
      <header className="page"><h1>Ads</h1></header>
      <CopyCheck s={s} />
      <section>
        <h2>Which ad wins</h2>
        {groups.length ? groups.map(([campaign, ads]) => <div key={campaign}><h3>{campaign}</h3><AdTable a={a} ads={ads!} /></div>) : <p>The data has no single ads in it. Export a report by ad and by day, and AdIntel compares them.</p>}
      </section>
    </>
  );
}

function Findings({ findings }: { findings: CopyFinding[] }) {
  if (!findings.length) return <p className="good">Nothing to complain about.</p>;
  return (
    <ul className="findings">
      {findings.map((f) => (
        <li key={f.title} className={f.kind}>
          <strong>{f.title}</strong>{f.found && <q>{f.found}</q>}
          <p>{f.why}{f.source && <> <a href={f.source} target="_blank" rel="noreferrer">Read the rule</a></>}</p>
        </li>
      ))}
    </ul>
  );
}

function CopyCheck({ s }: { s: Source }) {
  const [platform, setPlatform] = useState<Platform>("META");
  const [headline, setHeadline] = useState("Linen for hot days");
  const [text, setText] = useState("Are you overweight and always hot? Lose 10 kg in 3 weeks! Our linen shirts fit everybody.");
  const [variants, setVariants] = useState<Variant[]>([]);
  const { busy, problem, run } = useWork();
  const findings = useMemo(() => readCopy({ platform, headline, text }), [platform, headline, text]);
  return (
    <section className="copycheck">
      <h2>Read your ad before the platform does</h2>
      <div className="two">
        <form onSubmit={(e) => (e.preventDefault(), void run(async () => setVariants((await api<{ variants: Variant[] }>("POST", `/api/w/${s.id}/copy`, { platform, headline, text })).variants)))}>
          <label>Platform
            <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
              {(["META", "GOOGLE", "TIKTOK"] as const).map((p) => <option key={p} value={p}>{PLATFORM_NAMES[p]}</option>)}
            </select>
          </label>
          <label>Headline <input value={headline} maxLength={300} onChange={(e) => setHeadline(e.target.value)} /></label>
          <label>Text <textarea rows={4} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /></label>
          {s.ai && <button disabled={busy || !text.trim()}>{busy ? "Writing…" : "Write five other versions"}</button>}
          <Problem>{problem}</Problem>
        </form>
        <div aria-live="polite"><Findings findings={findings} /></div>
      </div>
      {variants.map((v) => (
        <article key={v.headline + v.text}><p className="quiet">{v.idea}</p><h3>{v.headline}</h3><p>{v.text}</p><Findings findings={v.findings} /></article>
      ))}
      <p className="quiet">This finds words that often get an ad rejected. It does not see the picture or your page, and it does not decide for the platform.</p>
    </section>
  );
}

// ---- Budget ------------------------------------------------------------------------------------------

const WHY = { repair: "stays, repair it first", new: "stays, too new", stop: "stop it, it loses money", full: "no more, it does not spend its budget" } as const;

export function Budget({ s }: { s: Source }) {
  const a = s.analysis!;
  const [share, setShare] = useState(100);
  const p = planBudget(a, share / 100);
  const names = new Map(a.campaigns.map((c) => [c.id, c]));
  const say = cash(a);
  const step = percent(a.settings.maxStep, 0);
  return (
    <>
      <header className="page">
        <h1>Budget</h1>
        <p className="lead">The same money, shared out so that the last bit of it brings the same everywhere. What loses money gets nothing, what is broken or new stays as it is, and nothing else changes by more than {step} at once.</p>
      </header>
      <div className="slider">
        <label htmlFor="total">Money a day: <strong>{say(p.wanted)}</strong> <span className="quiet">now {say(p.today)}</span></label>
        <input id="total" type="range" min={70} max={130} value={share} onChange={(e) => setShare(Number(e.target.value))} />
        {Math.abs(p.total - p.wanted) > 0.01 * p.today && <p className="hint">{p.total < p.wanted ? "There is no good place for more than" : "It cannot get lower in one step than"} {say(p.total)} a day at the moment.</p>}
      </div>
      {p.perWeek !== null && <p className="outcome">Expected: <strong className={p.perWeek < 0 ? "bad" : "good"}>{p.perWeek >= 0 ? "+" : "−"}{say(Math.abs(p.perWeek))}</strong> profit a week, compared with today</p>}
      <div className="wide">
        <table className="budget">
          <thead><tr><th scope="col">Campaign</th><th scope="col" className="num">A day, now</th><th scope="col" className="num">A day, new</th><th scope="col">Change</th></tr></thead>
          <tbody>
            {p.lines.toSorted((x, y) => y.next - y.now - (x.next - x.now)).map((l) => {
              const ratio = l.next / l.now - 1;
              const c = names.get(l.id)!;
              const still = Math.abs(ratio) < 0.005;
              const says = <>{!still && <span className={ratio > 0 ? "good" : "bad"}>{change(ratio)}</span>}{(l.why || still) && <span className="quiet">{l.why ? WHY[l.why] : "stays"}</span>}</>;
              return (
                <tr key={l.id}>
                  <th scope="row"><Go to={{ view: "campaigns", campaign: l.id }}>{c.campaign}</Go><span className="quiet">{PLATFORM_NAMES[c.platform]}</span><span className="small-screen">{says}</span></th>
                  <td className="num">{say(l.now)}</td>
                  <td className="num"><strong>{say(l.next)}</strong></td>
                  <td>{says}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="quiet">This is a calculation, not a promise. It assumes that more budget brings {percent(a.settings.nextRupee, 0)} of the usual return. You can change that in the settings. AdIntel never changes a budget itself.</p>
    </>
  );
}

// ---- Results -----------------------------------------------------------------------------------------

export function Results({ s }: { s: Source }) {
  const a = s.analysis!;
  const { problem, busy, run } = useWork();
  const measured = s.outcomes.filter((o) => o.profit !== null && o.verdict !== "waiting");
  const sum = measured.reduce((t, o) => t + o.profit!, 0);
  return (
    <>
      <header className="page">
        <h1>Did it work?</h1>
        <p className="lead">Seven days after you did something, AdIntel compares the week before with the week after.</p>
      </header>
      <Problem>{problem}</Problem>
      {!s.outcomes.length && <p>You have not answered any advice yet. Press “I did it” on the page <Go to={{ view: "today" }}>Today</Go>, and the result shows up here a week later.</p>}
      {measured.length > 0 && <p className="outcome">{plural(measured.length, "change")}, together <strong className={sum < 0 ? "bad" : "good"}>{sum >= 0 ? "+" : "−"}{cash(a)(Math.abs(sum))}</strong> profit in the week after</p>}
      <ul className="results">
        {s.outcomes.map((o) => (
          <li key={`${o.answered.platform}${o.answered.campaign}${o.answered.day}`} className={o.verdict}>
            <p className="who"><KindTag kind={o.answered.kind} /> {o.answered.campaign} <span className="quiet">{sayDay(o.answered.day)}{o.answered.by && `, ${o.answered.by}`}</span></p>
            <h3>{o.answered.title}</h3>
            <p>{o.text}{o.profit !== null && ` ${o.profit >= 0 ? "+" : "−"}${cash(a)(Math.abs(o.profit))} profit, compared with the week before.`}</p>
            {s.role !== "viewer" && <button disabled={busy} onClick={() => void run(() => s.undo(o.answered))}>Take it back</button>}
          </li>
        ))}
      </ul>
      <p className="quiet">This is no experiment. The season, the weather and other changes are in it too.</p>
    </>
  );
}
