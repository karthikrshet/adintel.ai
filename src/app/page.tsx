import Link from "next/link";
import {
  TrendingUp,
  Sparkles,
  MessagesSquare,
  FileText,
  Wallet,
  Plug,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { InsightTerminal } from "@/features/landing/insight-terminal";

const FEATURES = [
  {
    icon: TrendingUp,
    title: "Campaign Intelligence Dashboard",
    body: "Spend, ROAS, CPA, and conversions across Meta, Google, TikTok, and Taboola — one screen, refreshed daily.",
  },
  {
    icon: Sparkles,
    title: "Root-Cause Analysis Engine",
    body: "Every anomaly gets a plain-English explanation: what changed, why it changed, and the specific move to make.",
  },
  {
    icon: MessagesSquare,
    title: "AI Copilot",
    body: "Ask \"which campaigns are wasting money\" and get an answer grounded in your actual account data, cited inline.",
  },
  {
    icon: Sparkles,
    title: "Creative Intelligence Lab",
    body: "Upload a creative, get its hook, angle, and emotional trigger decoded — plus 10 new headlines and variations.",
  },
  {
    icon: Wallet,
    title: "Budget Optimization Agent",
    body: "Ranked scale-up, cut, and pause recommendations by confidence. Recommendation-only — you stay in control.",
  },
  {
    icon: FileText,
    title: "Daily Executive Brief",
    body: "A 30-second morning read: best campaign, worst campaign, and the three moves that matter today.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/15">
            <TrendingUp className="h-3.5 w-3.5 text-primary" strokeWidth={2.25} />
          </div>
          <span className="text-sm font-semibold tracking-tight">AdIntel AI</span>
        </div>
        <Link href="/login">
          <Button variant="outline" size="sm">Sign in</Button>
        </Link>
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 py-16 lg:grid-cols-2 lg:py-24">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            AI Campaign Intelligence &amp; Optimization Copilot
          </div>
          <h1 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight text-balance sm:text-5xl">
            The first dashboard a media buyer opens every morning.
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground">
            AdIntel AI consolidates Meta, Google, TikTok, and Taboola into one system that explains what's happening,
            why it's happening, and exactly what to do next — so your team scales winners and cuts losers faster.
          </p>

          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs">
            <div>
              <span className="font-mono font-semibold text-primary font-tabular">~45 min/day</span>
              <span className="ml-1.5 text-muted-foreground">saved per buyer</span>
            </div>
            <div>
              <span className="font-mono font-semibold text-primary font-tabular">Same-day</span>
              <span className="ml-1.5 text-muted-foreground">catch on losing spend</span>
            </div>
            <div>
              <span className="font-mono font-semibold text-primary font-tabular">Pennies</span>
              <span className="ml-1.5 text-muted-foreground">of AI cost per campaign analyzed</span>
            </div>
          </div>

          <div className="mt-8 flex items-center gap-3">
            <Link href="/login">
              <Button size="lg">
                Get started <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/demo">
              <Button size="lg" variant="ghost">See a live demo</Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 lg:items-end">
          <InsightTerminal />
          <p className="max-w-md text-right text-xs text-muted-foreground">
            Generated in ~2 seconds. Finding this manually — checking Ads Manager, comparing creatives, doing the
            math — takes a buyer 15-20 minutes, if they think to look at all.
          </p>
        </div>
      </section>

      {/* Feature grid */}
      <section className="border-t border-border bg-surface/30 py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Everything a media buying team checks before 9am</h2>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Six systems, one login. Built for teams spending real money and needing real answers, not another chart.
          </p>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="rounded-lg border border-border bg-card p-5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10">
                    <Icon className="h-4 w-4 text-primary" strokeWidth={1.9} />
                  </div>
                  <h3 className="mt-4 text-sm font-medium text-foreground">{feature.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-6 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">Stop checking five dashboards before your coffee is done.</h2>
          <Link href="/login">
            <Button size="lg">
              Get started free <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} AdIntel AI</span>
          <div className="flex items-center gap-1.5">
            <Plug className="h-3 w-3" /> Meta · Google · TikTok · Taboola
          </div>
        </div>
      </footer>
    </div>
  );
}
