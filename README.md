# AdIntel

[![CI](https://github.com/karthikrshet/adintel.ai/actions/workflows/ci.yml/badge.svg)](https://github.com/karthikrshet/adintel.ai/actions/workflows/ci.yml)

**Your ads got worse. AdIntel says which link broke, on which day, and what to do about it.**

[Open the demo](https://karthikrshet.github.io/adintel.ai/). It runs in your browser, also with your own export from Meta, Google, TikTok or Taboola. Nothing is uploaded, and you need no account.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/today-dark.png">
  <img alt="ROAS went from 4.69x to 4.08x. Of four links, the third one is broken: the page. Since 22 December, 2.6% of the clicks become a conversion, before it was 3.7%." src="docs/assets/today.png">
</picture>

Ad platforms show that ROAS fell. They do not say why. But ROAS is made of exactly four things, and each of them has another cure:

| Link | Question | If it breaks |
| --- | --- | --- |
| Price | What do 1,000 views cost? | Leave the ad alone, look for a wider audience |
| Ad | How many viewers click? | Bring a new ad, or undo what somebody changed |
| Page | How many clicks buy? | Look at the page. A new ad will not help |
| Basket | How much is one order? | Look at discounts and stock |

AdIntel splits every change into these four, without a rest. It tests each one against chance, finds the day on which it broke, and tells a sudden break from slow wear.

## What you get

- **A list for today.** What to repair, stop, or give more budget. Each with how sure it is and what it is worth in a week. If the data is too thin, it says how long to wait.
- **An alarm when conversions stop** while people go on clicking. That is nearly always a broken page or pixel.
- **The ad that wins**, the one that only had luck, and the one that people have seen too often.
- **A budget plan** with a slider. It knows that the next bit of budget brings less than the average.
- **A check of ad texts** against the rules of Meta, Google and TikTok, each with a link to the rule.
- **Answers** to questions such as "Where do I lose money?". They are calculated, no language model is involved.
- **Did it work?** Press "I did it", and see the week before and the week after.

With the server, there are also accounts and roles, a workspace for each client, daily numbers from Meta and Google Ads, and a brief in Slack.

## Is it right?

In a simulation the truth is known. We broke one thing in 2,000 campaigns each, or nothing, and asked what it was. The right column is what the first version of AdIntel answered.

<!-- lab: causes -->
| What was broken | AdIntel names it | It names something else | The rules of version 0.1 |
| --- | ---: | ---: | ---: |
| Nothing, only chance | 97.1% | 2.9% | 40.9% |
| The ad wears out | 96.4% | 3.6% | 74% |
| Somebody changed the ad or the audience | 95.3% | 4.5% | 0% |
| The page sells less | 61.7% | 1.5% | 0% |
| Conversions stop | 100% | 0% | 0% |
| Views get more expensive | 99.3% | 0.7% | 0% |
| Baskets get smaller | 98.4% | 0.9% | 0% |
<!-- /lab -->

It misses four in ten pages that sell less, because a few sales a day prove little. It rarely names a wrong cause then. It stays silent.

Then we followed the advice in simulated accounts for eight weeks:

<!-- lab: money -->
| 300 accounts, 8 weeks | Profit | Good campaigns switched off | Money in losing campaigns |
| --- | ---: | ---: | ---: |
| Change nothing | 2,236k | 0% | 35% |
| The rules of 0.1 | 3,109k | 2.7% | 14.8% |
| AdIntel | 3,338k | 0.9% | 7.9% |
<!-- /lab -->

And if it says that it is sure, it is a bit too modest:

<!-- lab: sureness -->
| AdIntel says | It was right |
| ---: | ---: |
| 66% sure | 69.8% |
| 85% sure | 90.6% |
| 93% sure | 96.5% |
| 97% sure | 99% |
| over 99% sure | over 99% |
<!-- /lab -->

These are simulations. Real accounts are messier. `npm run lab` measures all of it again, and CI fails if this page says something else. [How it works](docs/how-it-works.md).

## Run it

You need Node 22 or newer.

```bash
git clone https://github.com/karthikrshet/adintel.ai && cd adintel.ai
npm ci
echo "SECRET_KEY=$(openssl rand -hex 32)" > .env
npm run build && npm start
```

Open http://localhost:3000. There is no database to set up: without `DATABASE_URL`, a small PostgreSQL runs inside the program. The first person makes an account, everybody else needs an invitation.

In the terminal, without a server:

```bash
npm run analyze                                     # a made-up shop
npm run analyze -- meta.csv google.csv --margin 45  # your files
```

With Docker and PostgreSQL:

```bash
echo "SECRET_KEY=$(openssl rand -hex 32)" > .env
docker compose up --build
```

[Running a server](docs/server.md) explains the settings, how to connect Meta and Google Ads, the daily brief, and backups.

## What it does not do

- **It changes nothing in your ad accounts.** From Meta it only asks for the right to read. Google has no such right, so there the promise is in the code: AdIntel only sends queries.
- **It does not see outside of your data.** A sale, a competitor or the weather can be the reason why a page sells less. It says where to look, not who did it.
- **It believes the platform.** If Meta counts a sale that Google also counts, both show it.
- **TikTok and Taboola** only work as CSV exports.
- **Meta and Google Ads connections** are tested against copies of their answers, not yet against a live account.

## The code

```text
src/engine   the thinking, without any dependency. Browser, server and terminal use the same code
src/lab      simulated campaigns with a known truth, and the rules of version 0.1 to compare with
src/server   accounts, workspaces, connections to Meta and Google Ads
src/ui       the screens
cli          the terminal
```

```bash
npm test             # every test needs only Node
npm run typecheck && npm run lint
```

## License

AdIntel is not open source. The code is public so that you can read and judge it. For everything else, [ask](https://github.com/karthikrshet). The exact words are in [LICENSE](LICENSE).

AdIntel has no connection to Meta, Google, TikTok or Taboola.
