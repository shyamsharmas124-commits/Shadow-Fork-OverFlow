# Free portfolio deployment: Render, Neon, and Vercel

This deployment uses Render's free web-service tier for the API and worker in one
process, Neon's free PostgreSQL plan, and Vercel Hobby for the static UI. No paid
Render Postgres or background-worker service is provisioned.

## Deploy the database first

1. Create a free Neon project for this demo.
2. In Neon, open **Connect** and copy two connection strings for the main Postgres
   branch: the **pooled** string for `DATABASE_URL`, then turn connection pooling off
   and copy the **direct** string for `MIGRATION_DATABASE_URL`. Keep
   `sslmode=require` in both. Treat both strings as passwords; never commit them or
   paste them into chat.

The app uses Neon's pooler for regular API and worker traffic. Database migrations
use a direct connection because they hold a session-level advisory lock.

Neon Free currently includes 100 CU-hours and 1 GB of storage per project, scales
compute to zero after 5 minutes, and has no uptime SLA. This can support a low-traffic
portfolio demo, but it is not a production backup or availability plan. Check the
current [Neon plan limits](https://neon.com/docs/introduction/plans).

## Deploy the API and worker on Render

1. In Render, choose **New → Blueprint**, connect this repository, select branch
   `main`, and use the root `render.yaml`.
2. During setup, provide the pooled Neon string for `DATABASE_URL`, the direct
   Neon string for `MIGRATION_DATABASE_URL`, and a temporary placeholder such as
   `https://placeholder.invalid` for `CORS_ORIGINS`. The Blueprint generates
   `API_TOKEN` automatically. Replace the CORS value after Vercel gives you the
   production URL.
3. Confirm the only Render resource is `durable-api` on the **Free** plan. It runs the
   API and durable worker together and applies database migrations before startup.
   Render does not offer free background-worker instances, so the combined process
   keeps both parts on the free web-service plan.
4. After the service deploys, copy its public `https://…onrender.com` URL.

Render Free web services sleep after 15 minutes without inbound traffic and may take
about a minute to wake. While asleep, the worker stops; queued work remains in
Postgres and can be retried after the service wakes. The dashboard shows a wake-up
message and retries startup requests for up to about 90 seconds, then offers a manual
retry. Keep demo workflows short. Review [Render's free-tier limits](https://render.com/docs/free)
and keep usage within the included allowance.

## Deploy the UI on Vercel

1. Import the same Git repository into your personal Vercel Hobby account. Hobby is
   free for personal, non-commercial projects; don't use this setup for a commercial
   service. See [Vercel Hobby limits](https://vercel.com/docs/plans/hobby).
2. Set **Root Directory** to the repository root and leave access to files outside
   that directory enabled. The checked-in `vercel.json` contains the build settings.
3. In Project Settings → Environment Variables, set `VITE_API_BASE` to the Render API
   URL, with no trailing slash, for Production. Set it for Preview too only if you
   intend to test preview deployments against the demo API.
4. Copy Vercel's stable production origin, such as
   `https://your-project.vercel.app`, into Render's `CORS_ORIGINS` setting. Save and
   redeploy the Render service. The value is supplied through Render rather than
   hardcoded in the Blueprint, so later Blueprint syncs preserve it.
5. Open the Vercel site. For the current private operator workflow, enter the Render
   `API_TOKEN` in the dashboard's token control. The token stays in browser memory for
   that tab. Never put it in Vercel as a `VITE_*` variable; Vite bundles those values
   into client code.

Vercel environment-variable changes apply to new deployments. Redeploy after setting
`VITE_API_BASE`. No custom domain is needed for the first demo.

## Smoke-check the hosted demo

1. Open `https://<render-service>.onrender.com/health`; it should return healthy JSON.
   The first request after idle may need about a minute to wake the service.
2. Open the Vercel URL, enter the API token, and submit a synthetic invoice.
3. Complete its approval, then confirm the run timeline and Invoices page show the
   saved result.

## Important access boundary

This API uses one shared bearer token, not user accounts, roles, or tenant isolation.
Keep it private; visitors cannot read or change runs without it. The public site URL
alone does not make the data public. A public interactive demo needs a restricted demo
gateway with synthetic-only data before exposing writes. Never use real invoices or
production credentials here.

## Free-tier limits

- Free plans can sleep, pause at quotas, restart, or have outages; this is a portfolio
  demo, not a production SLA or a place to store important data.
- Render's free Postgres is intentionally not used because it expires after 30 days.
  Neon Free avoids that Render expiration, but has limited compute and storage and no
  uptime SLA.
- Neon Free has a short restore window, not a tested off-site backup plan.
- Check the current provider limits before deployment because free-tier rules can
  change.

No provider credentials or database connection strings are stored in this repository.
