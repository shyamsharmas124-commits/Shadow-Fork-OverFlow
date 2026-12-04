# Deploy with Render and Vercel

This setup hosts the API and worker on Render, stores run history in Render Postgres,
and serves the React inspector from Vercel. It uses exact host and CORS allowlists.

## Before deploying

1. Push this repository to a Git provider that both Render and Vercel can access.
2. In Render, create a Blueprint from the repository root. Render reads `render.yaml`.
   Review the three service plans before confirming: this Blueprint uses paid Render
   instances so the worker stays online and the database does not expire. Render's
   current default free Postgres database expires after 30 days and has no backups.
3. Wait for `durable-api` to deploy and copy its public `https://...onrender.com` URL.
4. In Vercel, import the same repository. Set the **Root Directory** to the repository
   root, leave “Include files outside the root directory” enabled, and use the build
   settings from `vercel.json`.
5. In Vercel Project Settings → Environment Variables, set `VITE_API_BASE` to the
   Render API URL, with no trailing slash (for example,
   `https://durable-api.onrender.com`). Set it for Production and Preview if you want
   Vercel preview deployments to connect too. Redeploy after changing it.
6. Copy the Vercel production origin (for example,
   `https://durable-inspector.vercel.app`) into Render's `CORS_ORIGINS` environment
   variable. Use only origins you control; for multiple origins, separate them with
   commas. Save and redeploy `durable-api`.
7. In Render, open the `durable-api` environment settings and copy its generated
   `API_TOKEN` into the inspector's **API token** control. Do not put this secret in a
   Vercel environment variable or commit it to the repository. The inspector keeps it
   in browser memory for that tab.
8. Confirm `/health` on the Render API reports healthy, then submit a synthetic invoice
   in the Vercel UI, complete its approval, and check the Invoices page and run timeline.

The API automatically allows Render's `RENDER_EXTERNAL_HOSTNAME`. If you attach a
custom API domain, add that hostname to `API_ALLOWED_HOSTS` in Render. Set
`CORS_ORIGINS` to the corresponding exact Vercel/custom UI origins; wildcard origins
are not accepted. Vercel preview URLs are unique per deployment, so use the stable
production domain for the normal demo, or add only specific preview origins you need.

## Public demo access

The current API uses one shared bearer token and does not provide user accounts,
roles, or tenant isolation. Keep the token private. The deployed UI can be public, but
visitors cannot read or change runs unless they have that token. Do not give the shared
token to public visitors or use this configuration for real invoices. A public
interactive portfolio demo needs a separate demo access design with synthetic data
and restricted permissions.

## What the Blueprint provisions

- `durable-api`: authenticated Hono API, public `/health` only without a token.
- `durable-worker`: background workflow executor, with graceful shutdown enabled.
- `durable-db`: private Render Postgres database. Both services apply migrations at
  startup; the migration runner's PostgreSQL advisory lock serializes concurrent runs.
- Both services load the same `workflows/index.mjs` module and invoice threshold.

No Vercel or Render account details or deployment credentials are stored in this repo.
