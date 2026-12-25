"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { analyse, sample, SAMPLE_SETTINGS, type Analysis } from "@/engine";
import results from "@/lab/results.json";
import { ChainWithNumbers } from "./chain";
import { Loader } from "./loader";
import { Logo } from "./parts";
import { handOver } from "./source";

const SHOWN = ["Linen shirts, search", "Summer dresses, new customers", "Magazine story, native", "Whole shop, automatic"];

/** The chain of a real analysis. It runs in the browser of the visitor, like everything else in the demo. */
function Hero({ a }: { a: Analysis | null }) {
  const [name, setName] = useState(SHOWN[0]!);
  const c = a?.campaigns.find((x) => x.campaign === name);
  return (
    <div className="stage">
      <p className="tabs" role="group" aria-label="Campaigns of the made-up shop">
        {SHOWN.map((x) => <button key={x} type="button" aria-pressed={x === name} onClick={() => setName(x)}>{x}</button>)}
      </p>
      {c?.diagnosis ? (
        <div aria-live="polite">
          <ChainWithNumbers diagnosis={c.diagnosis} currency="USD" />
          <p className="says"><strong>{c.diagnosis.what}.</strong> {c.diagnosis.why}</p>
          <p className="says"><strong>{c.decision?.title}.</strong> {c.diagnosis.cause ? c.diagnosis.action : c.decision?.reason}</p>
        </div>
      ) : (
        <div className="wait" />
      )}
    </div>
  );
}

const TROUBLES: Record<string, string> = {
  stopped: "Conversions stop", price: "Views get more expensive", basket: "Baskets get smaller", "ad-worn": "The ad wears out", "ad-changed": "Somebody changed the ad", page: "The page sells less",
};
const pc = (x: number) => `${Math.round(100 * x)}%`;

export function Landing({ server }: { server: boolean }) {
  const router = useRouter();
  const [a, setA] = useState<Analysis | null>(null);
  useEffect(() => {
    const { rows, campaigns } = sample();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setA(analyse(rows, campaigns, SAMPLE_SETTINGS));
  }, []);
  const nothing = results.causes.find((c) => c.trouble === "nothing")!;
  const [, , now] = results.money.scores;
  return (
    <div className="landing">
      <header className="bar">
        <span className="home"><Logo /></span>
        <nav>
          <Link href="/demo">Demo</Link>
          <a href="https://github.com/karthikrshet/adintel.ai">GitHub</a>
          {server && <Link href="/login">Log in</Link>}
        </nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>Your ads got worse. Which link broke?</h1>
            <p className="lead">The price of the ad, the ad itself, your page, or the basket: a sale hangs on these four. AdIntel finds the one that gave way, the day on which it happened, and what to do about it. If it was only chance, it says that too.</p>
            <p className="buttons"><Link className="button main" href="/demo">Look at a made-up shop</Link></p>
          </div>
          <Hero a={a} />
        </section>

        <section className="own">
          <div>
            <h2>Try it with your own ads</h2>
            <p>Take a CSV export from Meta, Google, TikTok or Taboola, with one line per day. It is read in this tab. Nothing is uploaded, and you need no account.</p>
          </div>
          <Loader
            note="or drop the file here"
            onLoad={async (name, text, options) => {
              handOver(name, text, options);
              router.push("/demo");
            }}
          />
        </section>

        <section className="proof">
          <h2>Tested where the true answer is known</h2>
          <p className="lead">In {(2000 * results.causes.length).toLocaleString("en")} simulated campaigns we broke one thing, or nothing. This is how often AdIntel named the right one.</p>
          <ul className="bars">
            {Object.entries(TROUBLES).map(([key, name]) => {
              const c = results.causes.find((x) => x.trouble === key)!;
              return (
                <li key={key}>
                  <span>{name}</span>
                  <span className="track"><span style={{ width: pc(c.right) }} /></span>
                  <strong>{pc(c.right)}</strong>
                </li>
              );
            })}
          </ul>
          <p>A page that sells a bit less is the hardest case, because a few sales a day prove little. AdIntel stays silent then, and does not guess. In healthy campaigns it gave a false alarm in {pc(nothing.wrong)}.</p>
          <p>When its advice was followed in {results.money.accounts} simulated accounts for eight weeks, {pc(now!.wasted)} of the money went into campaigns that lost money. Without any change it was {pc(results.money.scores[0]!.wasted)}. That is a simulation. Your account will be different.</p>
        </section>

        <section className="more">
          <h2>What you can do with it</h2>
          <dl>
            <div><dt>See what to do today</dt><dd>What to repair, stop, or give more budget, with how sure it is and what it is worth. If the data is too thin, it says how long to wait.</dd></div>
            <div><dt>Check if it worked</dt><dd>Press “I did it”. A week later you see the week before and the week after.</dd></div>
            <div><dt>Find the ad that wins</dt><dd>Which ad is really better, which one only had luck, and which one people have seen too often.</dd></div>
            <div><dt>Read an ad before Meta does</dt><dd>Words that often get an ad rejected, with a link to the rule.</dd></div>
            <div><dt>Share out a budget</dt><dd>Move the slider, and see where the next bit of money brings the most.</dd></div>
            <div><dt>Work as a team</dt><dd>With the server: one workspace for each client, roles, daily numbers from Meta and Google Ads, and a brief in Slack every morning.</dd></div>
          </dl>
        </section>
      </main>
      <footer>
        <p>AdIntel only reads. It never changes a campaign or a budget.</p>
        <p>© 2026 <a href="https://github.com/karthikrshet">Karthik Rajesh Shet</a>. AdIntel has no connection to Meta, Google, TikTok or Taboola.</p>
      </footer>
    </div>
  );
}
