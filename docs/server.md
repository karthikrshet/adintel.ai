# Running a server

Copy `.env.example` to `.env`. Every setting is explained there. For a real server you need three:

| Setting | Why |
| --- | --- |
| `SECRET_KEY` | Encrypts the access to connected ad accounts. `openssl rand -hex 32` |
| `APP_URL` | The address that people type in. With `https://`, cookies only travel encrypted |
| `DATABASE_URL` | PostgreSQL 15 or newer. Without it, a small PostgreSQL runs inside the program, with its files in `DATA_DIR`. That is fine for one small server |

The tables are made and updated when the server starts. `npm run db:migrate` does the same before.

## The first person

Whoever comes first makes an account. After that, people need an invitation: Settings, "Invite somebody as". The link works once, for seven days. `ALLOW_SIGNUP=1` lets everybody in. Do not leave a new server open to the internet without making the first account.

| Role | May |
| --- | --- |
| Viewer | Look, and ask questions |
| Editor | Also load data, and answer the advice |
| Owner | Also change settings, connect accounts, invite and remove people, delete the workspace |

AdIntel sends no email. If somebody forgot the password, give them a new one:

```bash
npm run new-password -- asha@example.com
docker compose exec app node scripts/new-password.mjs asha@example.com
```

With the built-in database, stop the server first.

## Behind a proxy

Put a proxy with TLS in front, such as Caddy or nginx. It has to **set** the header `X-Forwarded-For` and not only pass it on, because the limits for logins count by address.

## Connect Meta

1. Make an app of the type "Business" on [developers.facebook.com](https://developers.facebook.com/apps/), and add "Facebook Login for Business" and "Marketing API".
2. Allow this address for the login: `APP_URL/api/oauth/meta/callback`
3. Put the ID and the secret into `META_APP_ID` and `META_APP_SECRET`.

AdIntel asks for `ads_read` and nothing else. For your own ad accounts, that is enough. For accounts of other people, Meta wants to review the app first. The access ends after about 60 days. AdIntel then says so, and you connect again.

## Connect Google Ads

1. Make a project on [console.cloud.google.com](https://console.cloud.google.com/), turn on the Google Ads API, and make an OAuth client of the type "Web application".
2. Allow these addresses: `APP_URL/api/oauth/google/callback` for the login, and `APP_URL/api/oauth/google-ads/callback`
3. Get a developer token in the API centre of a Google Ads manager account.
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_ADS_DEVELOPER_TOKEN`.

Google has no right that only reads. AdIntel only sends queries, but the access that Google gives could do more. Keep that in mind when you decide who gets the server.

The first time AdIntel reads 90 days, and after that the last 30 days, because platforms go on counting conversions for weeks.

## Every morning

Set `CRON_SECRET`, and call this once a day or once an hour. What is done for today is not done again.

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron"
```

It reads the connected accounts, writes the brief of the day, and sends it to Slack if a webhook is set in the workspace. `compose.yaml` has a clock for it. On Vercel, `vercel.json` does it.

## On Vercel

It needs `DATABASE_URL`, `SECRET_KEY`, `APP_URL` and `CRON_SECRET`. Vercel takes at most 4.5 MB for one request, so larger exports have to be split. Elsewhere the limit is 20 MB.

## Backups

- PostgreSQL: `pg_dump`.
- Without `DATABASE_URL`: stop the server and copy the folder `DATA_DIR`.
- Keep `SECRET_KEY` somewhere else. Without it, connected accounts have to be connected again. Everything else stays readable.

`/api/health` answers `{"ok":true}` if the database can be reached.
