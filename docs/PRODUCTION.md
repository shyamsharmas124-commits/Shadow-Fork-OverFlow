# Deploying the Inspector UI

## Build

```bash
pnpm install --frozen-lockfile
pnpm --filter @durable/ui build      # runs tsc, then vite build -> packages/ui/dist
```

`VITE_API_BASE` (build-time, optional) changes the API prefix; default `/api` (same origin).

For the hosted Render API + worker + Postgres and Vercel UI setup, follow
[DEPLOY-RENDER-VERCEL.md](./DEPLOY-RENDER-VERCEL.md). The API accepts exact origins from
`CORS_ORIGINS` (comma-separated) and exact hostnames from `API_ALLOWED_HOSTS`; on Render,
`RENDER_EXTERNAL_HOSTNAME` is allowed automatically.

## Topology

Serve `packages/ui/dist` and reverse-proxy `/api/*` to the API on the **same origin**
(see `deploy/nginx.conf`). Same-origin means no CORS configuration is needed.
For local production-like testing: `pnpm --filter @durable/ui preview` (proxies `/api` too;
set `DURABLE_API_URL` if the API is not on 127.0.0.1:3000).

## Security checklist (read before exposing this)

1. **Set `API_TOKEN` and `API_AUTH_READS=true`.** Mutations require the bearer token when configured;
   `API_AUTH_READS=true` protects run inputs, step results, workers, and captured effects too. The
   health endpoint is intentionally public and contains only operational status. Operators enter
   the token in the inspector; it stays in browser memory for that tab.
2. **The token is not SSO or user-level authorization.** It is one shared credential. Put the
   inspector behind SSO or an authenticated reverse proxy for multi-user environments.
3. **Host header allow-list.** The API accepts loopback hosts, its configured `HOST[:PORT]` when
   that is a specific hostname, and exact hostnames supplied through `API_ALLOWED_HOSTS`. Render's
   `RENDER_EXTERNAL_HOSTNAME` is added automatically. `0.0.0.0` is only a bind address and is never
   treated as an allowed request hostname.
4. Keep the API and PostgreSQL bound to a private network. The supplied Compose ports bind to
   loopback; do not publish PostgreSQL on an untrusted interface.
5. Read-time redaction is best-effort. Treat all workflow inputs, step results, and error text as
   sensitive data, and configure database encryption, backups, access controls, and retention for
   your environment.
6. The supplied `workflows/index.mjs` registers a review-only `invoice_review` starter workflow. Its
   default `invoice` mode requests one decision based on the invoice total; optional `per_product`
   mode requests a separate decision for each product line at or above the configured threshold.
   Both modes record decisions idempotently and have no payment or notification integrations. The
   inspector includes a form to submit invoice and product lines in either mode and an Invoices view
   for saved decisions. PostgreSQL prevents duplicate vendor and invoice-number pairs. Adapt the
   parser and policy to your application before processing real data. API and worker must use the
   same workflow module; only the worker executes queued runs.
7. The engine provides at-least-once external delivery. Configure downstream services to honor the
   stable `Idempotency-Key` header; the engine cannot guarantee receiver-side deduplication.
8. Add the CSP in the sample after computing the SHA-256 of the inline theme bootstrap in `index.html`.

Shadow mode intercepts calls made through the engine connectors and patches Node `fetch`/HTTP(S)
egress. It is not an operating-system sandbox: workflow code must use `stepCtx.http` and
`stepCtx.sql` for external effects and database writes. Do not give shadow workers credentials or
network routes that could mutate production services directly.

## Compose startup

Copy `.env.example` to `.env`, set `POSTGRES_PASSWORD` and `API_TOKEN` to different unique secrets,
then run `docker compose up --build -d`. Compose applies migrations before the API and worker start.
The database is stored in the named `pgdata` volume and is not exposed to the host. API and UI ports
are bound to loopback for local use; the inspector uses port `8081` by default (`UI_PORT` in `.env`).
Do not expose this stack publicly as-is: it has no TLS
termination, SSO, or automated backup schedule.

Set `INVOICE_APPROVAL_THRESHOLD` in `.env` to the amount at which a person must review an invoice
(default `1000`). To start the included sample, run
`.\scripts\start-invoice-review.ps1 -InvoicePath .\examples\invoice-review.txt` from the project
folder. The helper reads the API token from `.env` without printing it. Use only synthetic invoices
until your data retention and privacy controls are ready; the engine stores workflow inputs in the
run history.

For a manual PostgreSQL backup, run `.\scripts\backup-postgres.ps1 -BackupDirectory <secure-directory>` from PowerShell while Compose is up. It creates a timestamped custom-format dump; protect the directory, copy backups off-host, and periodically test restoration. Schedule this script through Windows Task Scheduler or your deployment platform. The script does not encrypt or prune backup files.

The `.env` file is for a local Compose deployment. For production, inject `POSTGRES_PASSWORD` and
`API_TOKEN` from the deployment platform's secret manager; do not commit them or paste them into
source control. Before public or shared use, configure a domain and TLS reverse proxy, add SSO or an
authenticated access proxy, and arrange encrypted off-host backups with restore testing. Those
settings depend on your domain and hosting provider and are not activated by the local Compose file.

The API and worker load the same `WORKFLOWS_MODULE`. The default points to the included
`invoice_review` workflow. `PGPOOL_MAX` applies per process, so size it against the PostgreSQL connection limit and
the number of API and worker replicas. Worker polling, lease, and heartbeat settings are configurable
with `WORKER_POLL_INTERVAL_MS`, `WORKER_LEASE_DURATION_MS`, and `WORKER_HEARTBEAT_INTERVAL_MS`.
Worker tick failures are logged with rate limiting; collect container logs centrally and alert on
repeated database or workflow errors.

For host-run development, `pnpm --filter @durable/api worker:dev` starts a worker after the engine
and API packages are built; set `DATABASE_URL` and `WORKFLOWS_MODULE` in the process environment.

For local Compose, a failed run can be retried with
`.\scripts\resume-run.ps1 -RunId <run-id>` from the project folder. The helper reads `API_TOKEN`
from `.env` without printing it; durable step history and idempotency keys are retained.
