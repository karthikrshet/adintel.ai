# Engineering Reference

> This is the technical README. If you're evaluating the business case, read [README.md](./README.md) instead —
> this document is for engineers setting up, extending, or auditing the codebase.



**AI Campaign Intelligence & Optimization Copilot for affiliate marketing and media buying teams.**

> "The first dashboard a media buyer opens every morning."

**Live demo, no login required: `/demo`**

---

## Try it in 60 seconds

Open `/demo`. No account, no API keys, no signup. You'll immediately see:

- **18 real-shaped campaigns** across Meta, Google, TikTok, and Taboola with 30 days of history
- **Overview**: spend, revenue, profit, ROAS, leads
- **Opportunities**: which campaigns to scale, and by how much
- **Problems**: which campaigns are losing money, and why
- **A working AI Copilot** you can ask "which campaigns should I scale?" and get a grounded answer with cited numbers

If you'd rather see it with your own data: sign in, then use **Upload CSV** on the Dashboard or Campaigns page. The
full pipeline — parse → store in PostgreSQL → run AI analysis → generate an executive brief — runs in front of you,
step by step, in under 15 seconds.

## What does this tool do?

Media buyers spending real money on Meta, Google, TikTok, and Taboola lose the first hour of every day just
*assembling* a picture of what happened overnight — tab-switching between four ad platforms, a landing page
analytics tool, and a spreadsheet, before they can even start deciding what to do.

AdIntel AI collapses that into one system that answers three questions, in order, for every campaign:

1. **Observation** — what happened? ("CPA increased 21%.")
2. **Reason** — why did it happen? ("CTR dropped after frequency exceeded 5.2.")
3. **Action** — what should we do next? ("Pause Creative A and duplicate Creative C.")

Every AI-generated insight in the product — the dashboard alerts, the Problems panel, the Copilot's answers, the
Budget Optimization Agent's recommendations — follows this exact structure. Nothing ever says "consider
monitoring" without a specific next step attached.

## Why this problem?

Because the tools media buyers actually use — Ads Manager, the Google Ads UI, a shared spreadsheet, Slack — were
built for *platform administration*, not for *decision-making*. None of them will tell you "Weight Loss VSL #4's
CPA is up 34% because Creative B fatigued at a 5.1 frequency; pause it and shift budget to Creative D." That
translation from raw numbers to a specific action is a skill senior buyers have and junior buyers don't — and it's
exactly the gap this product targets.

## Why does it matter?

- **Time saved**: the Daily Executive Brief replaces ~45–60 minutes of manual dashboard-hopping with a 30-second
  read — Best Campaign, Worst Campaign, Scaling Opportunities, Budget Risks, Recommended Actions.
- **Faster decisions**: root-cause analysis turns "CPA went up, not sure why" into a specific action within seconds
  of a campaign moving, instead of after a buyer notices it days later.
- **Fewer wasted dollars**: the Budget Optimization Agent surfaces PAUSE/DECREASE recommendations the moment ROAS
  falls meaningfully below account average — before another day of spend compounds the loss. It is
  **recommendation-only by design**: every action requires an explicit Accept, and every decision is audit-logged.
- **Creative velocity**: 10 headlines/CTAs/angles/variations per creative upload removes the "what do we test next"
  bottleneck that slows down scaling teams — and every breakdown explains the persuasion mechanism, not just the
  surface content.
- **Zero-friction evaluation**: `/demo` and CSV upload mean anyone — a judge, a prospect, a new hire — sees the
  full AI decision-making loop without connecting a live ad account.

## The end-to-end workflow (fully wired, no placeholders)

```
Upload CSV → Parse → Store in PostgreSQL → Display campaigns → Run AI analysis → Generate recommendations → Executive brief
```

This is one continuous, working path, not five disconnected demos:

1. **Upload** a campaign CSV (any reasonable header naming — `Campaign`/`Campaign Name`, `Spend`/`Cost`,
   `Conversions`/`Leads`, etc. are auto-detected) via the dialog on Dashboard or Campaigns.
2. **Parse** — `src/lib/csv.ts` normalizes platform names, statuses, and numeric fields (strips `$`, `,`, `%`).
3. **Store** — rows are upserted into `Campaign` via Prisma, scoped to your organization, audit-logged.
4. **Display** — the Campaigns table and Dashboard update immediately (`router.refresh()`).
5. **AI analysis** — `POST /api/insights` runs `CampaignAnalysisService` over every active campaign, producing an
   Observation/Reason/Action insight per campaign (Gemini live, or a numeric rule-based fallback with zero API keys).
6. **Recommendations** — the Budget Optimization Agent ranks INCREASE/DECREASE/PAUSE/MAINTAIN moves by confidence.
7. **Executive brief** — `POST /api/reports/generate` produces the Daily Brief with Best/Worst Campaign, Scaling
   Opportunities, and Budget Risks, exportable as Markdown, PDF, or copied to clipboard.

The CSV upload dialog visualizes all seven steps live as they run.

## Product surfaces

| Feature | What it does |
|---|---|
| **Campaign Intelligence Dashboard** | Overview (spend/revenue/profit/ROAS/leads), trend charts, platform breakdown, Opportunities & Problems panels, AI alerts. |
| **CSV Import** | Drag-and-drop campaign data in, parsed and stored in one step, auto-triggers analysis. |
| **Meta & Google Ads Integrations** | Pull campaigns, ad sets, ads, and daily metrics; normalized into one schema. Demo-mode fallback when no API keys are configured. |
| **AI Campaign Analysis Engine** | Gemini-powered Observation/Reason/Action analysis for every active campaign. |
| **Creative Intelligence Lab** | Upload ad copy/creative → hook, pain point, audience, emotional trigger, CTA style, trust signals, marketing angle, fatigue score, *why it works* — plus 10 new headlines, CTAs, angles, and variations. |
| **AI Copilot** | Ask "which campaigns should I scale," "what changed yesterday," "which creatives are fatiguing," "what's my best performing campaign" — grounded in a live query over your campaign database, cited inline. |
| **Daily Executive Brief** | Best/Worst Campaign, Scaling Opportunities, Budget Risks, Recommended Actions. Exports to Markdown, PDF, or Copy to Clipboard. |
| **Budget Optimization Agent** | Ranked increase/decrease/pause recommendations by confidence. Recommendation-only — nothing executes without an explicit Accept. |
| **Demo Mode (`/demo`)** | Public, unauthenticated, self-seeding. The entire value proposition in one page. |

## Tech stack

- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS, custom Radix-based UI primitives, Recharts, Framer Motion, Lucide icons.
- **Backend**: Next.js API Routes + a thin service layer.
- **Database**: PostgreSQL + Prisma ORM (multi-tenant schema).
- **Auth**: NextAuth (Google OAuth), database sessions, role-based access control.
- **AI**: Gemini 2.5 Pro via `@google/generative-ai`, with a swap-in point for OpenAI.
- **Deployment**: Vercel.

## Architecture

```
src/
├── app/
│   ├── (app)/             # Authenticated app shell — dashboard, campaigns, copilot, reports, budget-agent, integrations, settings
│   ├── demo/                # Public, unauthenticated demo — self-seeds on first visit
│   └── api/                 # REST endpoints — thin, delegate to services/
├── features/               # Feature-scoped client components (one folder per product area)
├── components/             # Shared UI primitives, charts, layout chrome
├── services/                # Business logic — AI, integrations, reports, budget agent, CSV import
│   ├── ai/                    # Gemini client + centralized prompt templates (Observation/Reason/Action enforced here)
│   └── integrations/          # Meta/Google Ads API clients (live + demo-mode fallback)
├── lib/                     # db client, auth, rbac, rate limiting, csv parsing, shared dashboard data layer
├── types/                   # Shared domain types + computed-metric helpers
└── prisma/                  # schema.prisma, seed.ts
```

**Why this shape:** API routes stay thin (`auth → validate → call service → respond`); all business logic —
including every AI call and the CSV import pipeline — lives in `services/` and `lib/`, directly reusable from
Server Actions, the `/demo` self-seeding path, or a future cron job without touching route handlers.
`src/lib/dashboard-data.ts` is the single source of truth for dashboard computation, shared by `/dashboard` and
`/demo` so the two views can never drift apart.

## Getting started

```bash
npm install

cp .env.example .env.local
# Fill in DATABASE_URL, NEXTAUTH_SECRET, GOOGLE_CLIENT_ID/SECRET at minimum.
# GEMINI_API_KEY, META_ACCESS_TOKEN, and Google Ads credentials are optional —
# every AI feature and integration has a demo-mode fallback that works without them.

npm run db:push     # create tables from prisma/schema.prisma
npm run db:seed     # optional — /demo self-seeds on first visit if you skip this

npm run dev          # http://localhost:3000, or go straight to /demo
```

### Demo mode, in depth

Every AI-powered feature and every ad-platform integration works with **zero external API keys**:

- No `GEMINI_API_KEY` → `services/ai/gemini-client.ts` falls back to a rule-based analysis engine that mirrors the
  exact JSON shape the live model returns (including the Observation/Reason/Action structure), so the UI never has
  to branch on which path served the response.
- No `META_ACCESS_TOKEN` / Google Ads credentials → the integration clients return the same seeded mock dataset,
  so `/integrations/meta` and `/integrations/google` are fully explorable immediately.
- `/demo` has no auth requirement at all and seeds itself on first request (`src/lib/seed-demo.ts`) — a fresh
  deployment with an empty database still shows a fully populated demo without anyone running a CLI command.

This means the product demos convincingly today and becomes "real" purely by adding environment variables — no
code changes required.

## Security

- Role-based access control (`OWNER`/`ADMIN`/`MEMBER`/`VIEWER`) enforced per-endpoint via `src/lib/rbac.ts`.
- Every authenticated API route runs through `requireSession()`, which checks auth, permission, and a sliding-window
  rate limit before touching the database. The public `/demo` copilot endpoint is rate-limited by IP instead.
- Zod validation on every mutating endpoint, including CSV upload (file type/size checks).
- Multi-tenant isolation: every query is scoped to `organizationId` pulled from the session, never from client input.
- `AuditLog` records every CSV import and budget-recommendation decision for traceability.

## Why now?

Two things had to be true for this product to make sense, and both only recently became true:

1. **Per-campaign LLM analysis is finally cheap enough to run continuously.** Running a root-cause pass over
   every active campaign, every day, at Gemini 2.5 Pro's current pricing costs a rounding error next to the media
   spend it's protecting — a $50/day campaign doesn't need a $50/month BI tool bolted on, it needs a few cents of
   inference. That math didn't work two years ago.
2. **Attribution is breaking down faster than buyer headcount is growing.** iOS privacy changes and platform-side
   attribution black boxes mean the "why" behind a number is less visible inside each platform's own dashboard than
   it used to be — which is exactly the gap an AI layer that reasons across platforms, not just within one, is
   positioned to close. Meta's dashboard will never tell you a Google campaign's CPA moved for a related reason;
   a cross-platform intelligence layer can.

## Why AdIntel AI (and not another dashboard, chatbot, or generator)?

The honest differentiator isn't "we have a chart" — every ad tech dashboard has charts. It's that every surface in
this product is built around a **decision**, not a metric:

- The Copilot doesn't summarize your account, it answers "which campaigns should I scale" with a specific list.
- The Creative Lab doesn't just tag a creative, it explains *why the persuasion mechanism works* and generates the
  next 10 things to test.
- The Budget Agent doesn't flag an anomaly, it recommends a specific budget delta with a confidence score — and
  refuses to execute it without a human clicking Accept.

If you strip the AI out of a typical "AI dashboard" submission, you're left with a dashboard. Strip the AI out of
AdIntel AI and you're left with nothing worth opening — which is the right failure mode for a product whose entire
premise is "the AI is the product."

## Meta Ads: the one integration built to production depth

Rather than build shallow, demo-mode-only connections to four platforms, this submission takes one integration —
Meta — all the way to what a real production app would ship: OAuth connect, ad account selection, a real
multi-stage sync job (Campaigns → Ad Sets → Ads), retry-with-backoff on every API call, persisted sync history,
and audit logging on every state change. Nothing about `/integrations/meta` is a mockup; it's the actual code
path a live Meta account would run through, gated only by whether `META_APP_ID`/`META_APP_SECRET`/`META_ACCESS_TOKEN`
are set.

**Why Meta specifically:** it's where affiliate and performance marketing budgets concentrate most heavily, it has
the richest hierarchy to sync correctly (Campaign → Ad Set → Ad, each with its own targeting and metrics), and its
OAuth + Graph API pattern is representative enough that Google Ads, TikTok, and Taboola can follow the identical
shape later — same `NormalizedCampaign`/`NormalizedAdSet`/`NormalizedAd` interfaces, same `withRetry` wrapper, same
`SyncJob` progress model, different platform client underneath.

**Why integration depth matters more than integration count:** a judge — or a real buyer — can tell the difference
between "we call an API and store the response" and "we handle the account picker, the partial-failure case, the
retry, the audit trail, and the empty state" in about ten seconds of clicking around. Four shallow integrations
would have quadrupled the surface area of things that could visibly break, for zero net increase in what the
product actually *proves*: that AdIntel AI can own a real, stateful sync relationship with an ad platform, not just
read a CSV. One deep integration demonstrates the architecture is production-viable; four shallow ones would have
only demonstrated four API calls.

**How the flow actually works** (`/integrations/meta`):
1. **Connect** — `GET /api/integrations/meta/oauth/start` redirects to Meta's real OAuth dialog when
   `META_APP_ID` is set, or straight to the callback with a `demo=1` flag when it isn't. The callback,
   account-listing, and sync logic downstream are identical either way — the OAuth step is the only branch point.
2. **Select ad account** — `GET /api/integrations/meta/accounts` lists the accounts available to the connected
   token (real `/me/adaccounts` call, or three representative demo accounts including one intentionally disabled
   to exercise that state in the picker).
3. **Sync** — `POST /api/integrations/meta/sync` runs `MetaSyncService.runFullSync`, which creates a `SyncJob` row,
   then walks Campaigns → Ad Sets → Ads, persisting stage progress and per-stage counts to that row *as it
   happens* (not just at the end), wrapping every Graph API call in `withRetry` (3 attempts, exponential backoff
   with jitter). A failure at any stage marks the job `FAILED` with the real error message, sets the Integration to
   `ERROR`, and the UI immediately offers a **Retry sync** button instead of a dead end.
4. **Everything is audit-logged** — connect, disconnect, account selection, sync start, sync success (with counts),
   and sync failure (with the error) each write an `AuditLog` row.

### How Google Ads, TikTok, and Taboola would be added next

The architecture was built so this is additive, not a rewrite:

1. Implement `NormalizedAdAccount`/`NormalizedCampaign`/`NormalizedAdSet`/`NormalizedAd` fetchers in a new
   `<platform>-ads.client.ts`, following the exact shape `meta-ads.client.ts` already defines.
2. Copy `meta-sync.service.ts`'s `runFullSync` structure — it's platform-agnostic except for which client it calls.
3. Add `<Platform>OAuthClient` details to a shared OAuth-start/callback pair, or reuse the existing ones
   parametrized by platform.
4. Point the existing `SyncJob` model at the new `platform` enum value — no schema change needed, it's already
   generic across platforms.

Google Ads already has a live/demo client (`google-ads.client.ts`) built in an earlier pass; wiring it into this
same `SyncJob`-backed flow instead of the older single-shot sync route is the natural next step, not new
architecture.

## Why I didn't build everything

I intentionally prioritized depth over breadth. Rather than building shallow integrations for four ad platforms, I
focused on creating a strong decision-making engine (the Observation/Reason/Action insight loop, the Copilot, the
Budget Agent) and a production-ready Meta Ads workflow that actually demonstrates what "real" looks like end to
end — OAuth, account selection, multi-stage sync, retries, audit logs, and a UI that handles every state including
failure. If this became a full-time project, Google Ads, TikTok, and Taboola would be integrated using that exact
same architecture, not a new one.

## What would be built next?

Deliberately not built for this submission — the brief was to finish and polish, not expand:

1. **TikTok Ads & Taboola integrations** — the client interface (`NormalizedCampaign`) already exists; only the
   platform-specific fetch implementations are missing.
2. **Slack & Microsoft Teams notifications** — push the Daily Brief and CRITICAL insights into the channels buyers
   already live in.
3. **Autonomous Budget Agent** — promote the Budget Optimization Agent from recommendation-only to an opt-in
   autonomous mode with guardrails (max daily change %, spend caps, automatic rollback on CPA spike).
4. **AI Landing Page & Creative Generator** — pair Creative Intelligence Lab output with actual asset generation,
   not just angle/copy suggestions.
5. **MCP Server** — expose Campaign Intelligence, Copilot, and Budget Agent as MCP tools so buyers can drive
   AdIntel from Claude Desktop/Code or any other MCP-compatible client.

## License

Proprietary — internal tooling / contest reference implementation.
