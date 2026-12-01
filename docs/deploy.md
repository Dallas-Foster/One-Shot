# Deploying ONE JOB

How the game runs online, and the steps only the owner can do (accounts, keys, DNS). The code side
is done: the site deploys from GitHub to Cloudflare, the API from GitHub to Railway.

| Part | Where | Address | Config in the repo |
| --- | --- | --- | --- |
| Website (the game) | Cloudflare Workers (static assets) | `one-job.dev`, `www.one-job.dev` | `wrangler.jsonc`, `apps/client/.env.production` |
| API + database | Railway (Docker + Postgres) | `api.one-job.dev` | `railway.json`, `apps/server/Dockerfile`, `apps/server/release.sh` |
| Sign-in email | Resend | sends from `login@one-job.dev` | server variables |
| Support email | Cloudflare Email Routing | `support@one-job.dev` → your inbox | none |
| Payments | Stripe | webhook `api.one-job.dev/webhooks/stripe` | server variables |
| Errors / stats | Sentry / PostHog | — | build + server variables |

Every push to `main` redeploys both the site and the API. An API deploy runs migrations, stores any
new buildings and keeps four weeks scheduled, then starts; if anything fails, Railway keeps the
previous version running.

## 1. API on Railway (about 20 minutes, ~$5–20/month)

1. Sign up at **railway.com** with your GitHub account and pick a plan (Hobby is enough to start;
   check which plans include database backups, see step 8).
2. **New Project → Deploy from GitHub repo →** `Dallas-Foster/One-Shot`. Railway finds
   `railway.json` and builds `apps/server/Dockerfile`. The first deploy fails until step 4; that's
   expected.
3. In the project, **+ Create → Database → PostgreSQL**.
4. Open the **One-Shot** service → **Variables** and add:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (type it exactly; Railway fills it in) |
   | `NODE_ENV` | `production` |
   | `JWT_SECRET` | a long random string: run `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` and paste the output |
   | `APP_URL` | `https://one-job.dev` |
   | `CLIENT_ORIGINS` | `https://one-job.dev,https://www.one-job.dev` |
   | `TRUST_PROXY` | `true` |
   | `RESEND_API_KEY` | from step 3 below (the server won't start without it) |
   | `MAIL_FROM` | `ONE JOB <login@one-job.dev>` |
   | `ALERT_EMAIL` | your own email (warnings such as "no new buildings scheduled") |

   Leave `PORT` unset (Railway sets it). Stripe, Sentry and PostHog variables come in later steps.

   **Week 1.** With nothing else set, week 1 is the current week. For a closed beta that is what
   you want. Before the public launch, see step 9 to restart the count at your launch week.
5. **Settings → Networking → Custom Domain →** `api.one-job.dev`. Railway shows a **CNAME** target
   (something like `abc123.up.railway.app`).
6. In **Cloudflare → one-job.dev → DNS → Add record**: Type `CNAME`, Name `api`, Target = the
   value from step 5, **Proxy status: DNS only** (grey cloud). Save. Railway shows the domain as
   verified within a few minutes and issues its certificate.
7. Redeploy (**Deployments → ⋯ → Redeploy**) if the first one failed. When it is green, open
   <https://api.one-job.dev/health>: it should say `{"ok":true}`. The deploy log shows
   `week 1: building-001 …`, `week 2: building-002 …`, `week 3: building-003 …`.
8. Reload <https://one-job.dev>. The title screen now shows "No take yet this week · 0 crews have
   gone in" instead of "Offline: practice only". (The site already points at `api.one-job.dev`;
   nothing to change in Cloudflare.)

## 2. Support email (5 minutes, free)

1. **Cloudflare → one-job.dev → Email → Email Routing → Get started.** Let it add its DNS records.
2. **Routing rules → Custom address:** `support` → **Send to an email:** your personal inbox.
   Confirm the verification email Cloudflare sends there.
3. Send a test to `support@one-job.dev`. The game's "Report a bug" link and the legal pages use
   this address.

## 3. Sign-in email with Resend (10 minutes, free tier)

1. Sign up at **resend.com** → **Domains → Add Domain →** `one-job.dev`.
2. Resend lists DNS records (a TXT for SPF, a TXT for DKIM, and an MX on `send.one-job.dev`). Add
   each one in **Cloudflare → DNS** exactly as shown, **DNS only**. They don't clash with Email
   Routing (Resend's MX is on the `send` subdomain).
3. Click **Verify** in Resend (a few minutes).
4. **API Keys → Create API Key** (permission: Sending access). Put it in Railway as
   `RESEND_API_KEY`; Railway redeploys.
5. Test: on <https://one-job.dev>, **Profile → Sign in**, enter your email, and open the link that
   arrives from `login@one-job.dev`.

## 4. Stripe (activation can take a day or two)

1. **Activate payments** in the Stripe Dashboard: business details, bank account, ID. For the
   website field use `https://one-job.dev`; Stripe checks that it shows terms, a refund policy and
   contact details (the game links `/terms`, `/refunds` and `support@one-job.dev`).
2. **Settings → Business → Public details:** support email `support@one-job.dev`, statement
   descriptor `ONE JOB`.
3. **Tax.** New Stripe accounts have **Managed Payments** on by default: Stripe is the merchant
   of record and calculates, collects and files sales tax / VAT worldwide for a higher fee. For a
   solo game that is usually the easiest choice: keep it on and leave `STRIPE_AUTOMATIC_TAX`
   unset. The game sends every item with the product tax code `txcd_10201003` (video games,
   streamed, limited rights), which Managed Payments requires; change it with `STRIPE_TAX_CODE`
   only if Stripe asks for another. Settings → Managed Payments shows the fees.
   - Prefer to be the seller yourself: turn Managed Payments off, then either enable **Stripe
     Tax** (Settings → Tax) and set `STRIPE_AUTOMATIC_TAX=true`, or collect no tax yet and ask an
     accountant when you must register (EU/UK VAT on digital goods applies from the first sale).
4. **Developers → Webhooks → Add endpoint:** URL `https://api.one-job.dev/webhooks/stripe`, events
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Copy the
   **signing secret** (`whsec_…`).
5. In Railway set `STRIPE_SECRET_KEY` (the live secret key `sk_live_…` from Developers → API keys)
   and `STRIPE_WEBHOOK_SECRET` (the `whsec_…`).
   For the closed beta, use **test mode** first: the test secret key (`sk_test_…`) and a webhook
   created while the Dashboard's **Test mode** switch is on (it has its own `whsec_…`). Testers pay
   with Stripe's test card `4242 4242 4242 4242`, any future date, any CVC; no real money moves.
   The publishable key (`pk_…`) isn't needed: the game sends players to Stripe's hosted Checkout.
6. Test: sign in, open the Shop, buy the cheapest mask with a real card, check it appears and the
   webhook shows **200** in Stripe; then refund it from the Stripe payment page.

## 5. Error reports with Sentry (10 minutes, free tier)

1. Sign up at **sentry.io** and create two projects: **Browser JavaScript** (name it
   `one-job-web`) and **Node.js** (`one-job-api`). Skip their SDK install steps; the game sends to
   them directly.
2. Copy each project's **DSN** (Settings → Projects → Client Keys).
3. Website: **Cloudflare → Workers & Pages → one-shot → Settings → Build → Variables and secrets
   → Add:** `VITE_SENTRY_DSN` = the web DSN. (It must be a *build* variable.) Then **Deployments →
   Retry/redeploy** so the next build includes it.
4. API: Railway variable `SENTRY_DSN` = the API DSN.
5. Alerts to your phone: install the Sentry app, or **Alerts → Create Alert → Issues → "A new issue
   is created" → email/notify you**.

## 6. Gameplay stats with PostHog (10 minutes, free tier)

1. Sign up at **posthog.com**, create a project and pick the **EU** or **US** cloud.
2. Copy the **Project API key** (`phc_…`) from Project settings.
3. Website build variables in Cloudflare (as in 5.3): `VITE_POSTHOG_KEY` = the key; for an EU
   project also `VITE_POSTHOG_HOST` = `https://eu.i.posthog.com`. Redeploy.
4. API variables in Railway: `POSTHOG_KEY` = the same key (and `POSTHOG_HOST` for EU).
5. Players see a one-line prompt asking to share anonymous stats; nothing is sent until they say
   yes (they can change it in Profile). Say yes yourself, play a dry run, and check **Activity** in
   PostHog for `app_loaded`, `dry_start`, `dry_end`. The dashboard metrics to build are listed in
   `docs/spec-analytics.md`.

## 7. Legal pages (your decisions)

The drafts are `apps/client/public/privacy.html`, `terms.html` and `refunds.html` (live at
`one-job.dev/privacy`, `/terms`, `/refunds`). Replace every `[BRACKETED]` part:

- `[OPERATOR NAME]` — your name or business name.
- `[COUNTRY / STATE]` — where you or the business are based (also the governing law in Terms).
- `[13]` — the minimum age. 13 is common for games; 16 avoids parental-consent rules for EU
  under-16s. Pick one and use it in both Privacy and Terms.
- `[12]` — how long error reports and stats are kept (PostHog and Sentry retention settings).
- `[SERVER HOST, e.g. Railway]` — the API host.

These are plain-language drafts based on what the game actually stores, not legal advice: have
them reviewed before taking real money. Edit the files and push, or send the answers to Claude.

## 8. Backups and monitoring

- **Database backups:** Railway → Postgres service → **Backups** → enable a daily schedule, if your
  plan offers it. Otherwise take a manual dump now and then:
  `pg_dump "<the Postgres public URL from Railway>" > onejob-YYYY-MM-DD.sql`.
- **Failed deploys:** turn on deploy notifications in Railway's workspace settings; a failed
  deploy leaves the previous version running.
- **Errors:** Sentry alerts (step 5). The API logs in Railway → Deployments → View logs.
- **Rate limits** on sign-in and runs are already in the server.

## 9. Before the public launch

- **Restart week numbers at the launch week (optional).** Beta weeks count up from the beta. To
  make the launch week "Week 1": in Railway delete the Postgres service and create a new one (this
  erases beta accounts, runs and purchases), set `FIRST_WEEK` to the launch Monday (e.g.
  `2026-12-14`, UTC), and redeploy. Until that Monday there is no current week (the site runs
  practice-only), so do this just before launch. Remove `FIRST_WEEK` afterwards (it only matters for an empty database).
- Switch Stripe from test keys to live keys (step 4.5) if the beta used test mode.
- Fill in the legal pages (step 7).
- Play one full ranked shot on the live site and check it validates (Week screen shows your rank).

## Changing a building after it is live

A stored building version never changes: the deploy stops with "already stored with different
content: bump version". Raise `version` in `tools/maps/building-00N.ts`, run
`pnpm build:maps && pnpm build:content`, commit and push. New weeks use the new version; weeks
already scheduled keep the old one.
