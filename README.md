# Durable Engine

A PostgreSQL-backed workflow engine for business processes that need to survive retries, worker crashes, and human approval pauses. The repository includes a React operations dashboard and an invoice-review workflow that demonstrates the engine.

**Live demo:** [Open the dashboard](https://shadow-fork-over-flow.vercel.app/) · [API](https://durable-api.onrender.com) · [API health](https://durable-api.onrender.com/health)

> This is a free-tier portfolio demo. The dashboard requires a private API token to read or change runs. Never publish that token or use real invoice data. Render may sleep while idle, so the first request can take about a minute.

## What it does

- **Durable execution:** records workflow events and step results in PostgreSQL, then replays completed work after a retry or restart.
- **Human approvals:** pauses a workflow at an approval gate and resumes it after a person approves or rejects.
- **Shadow forks:** branch from a recorded event, change inputs or mock results, and compare the new execution with its parent.
- **Operations UI:** inspect runs, event timelines, approvals, workers, leases, invoice reviews, and execution diffs.

The sample `invoice_review` workflow parses and validates invoice totals, assesses risk, supports invoice-wide or per-product approval, and stores the decision. It does not charge a card or contact an accounting service. See [`workflows/index.mjs`](workflows/index.mjs).

## Architecture

```mermaid
flowchart LR
    UI["React dashboard<br/>Vercel"] -->|"HTTP + bearer token"| API["Hono API + worker<br/>Render"]
    API --> Engine["TypeScript workflow engine"]
    Engine --> DB[("PostgreSQL<br/>Neon")]
    Engine --> Connectors["Live or shadow connectors"]
```

The API and worker run together on Render’s free web-service tier. Neon stores workflow history and invoice reviews; Vercel serves the static dashboard. For provider setup, see [`docs/DEPLOY-RENDER-VERCEL.md`](docs/DEPLOY-RENDER-VERCEL.md).

## Reliability model

- **Append-only history:** events have per-run sequence numbers; database constraints and a trigger protect the event log from edits and duplicate sequences.
- **Deterministic replay:** completed steps return recorded results. The engine hashes step inputs and reports when replay no longer matches history; time and random values are recorded too.
- **Worker recovery:** workers claim tasks with PostgreSQL `FOR UPDATE SKIP LOCKED`, renew leases with heartbeats, and use fencing checks to prevent expired workers from committing stale results.
- **Approval parking:** a run waiting for a person releases its worker lease and resumes when a decision is submitted.
- **Retry semantics:** retries reuse a stable idempotency key for each step occurrence. External delivery is at-least-once; a receiving service must honor that key to deduplicate its own side effects.

## Shadow forks and safety

A fork copies history up to the selected point, then continues as a separate shadow run. Shadow SQL runs inside a bounded transaction that rolls back. The egress guard intercepts common `fetch`, `http`, and `https` calls. Captured effect data is redacted before storage; API responses also redact stored workflow inputs and results at read time.

Shadow mode is a testing aid, not a complete security sandbox: other network paths may bypass the guard. Do not run untrusted workflow code in it.

## Run locally

**Requirements:** Docker Desktop.

1. Copy `.env.example` to `.env`.
2. Set different, strong values for `POSTGRES_PASSWORD` and `API_TOKEN` in `.env`.
3. Start the stack:

   ```powershell
   docker compose up --build -d
   ```

4. Open [http://127.0.0.1:8081](http://127.0.0.1:8081) and enter the `API_TOKEN` in the dashboard’s token control.
5. Choose **New invoice review**, enter synthetic invoice data, then approve or reject the requested items.

The API’s unauthenticated health check is available at `http://127.0.0.1:3000/health` when using the local stack.

## Verify changes

With Node.js 24+ and pnpm 12 installed:

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm build
pnpm typecheck
pnpm test
pnpm --filter @durable/ui test:e2e
```

The UI end-to-end suite needs PostgreSQL on `localhost:5432` with the `postgres` user and password. GitHub Actions provisions this database automatically.

## API overview

- `GET /health` — service and database health (no token)
- `GET /runs`, `GET /runs/:id`, `GET /runs/:id/effects` — run history and diffs
- `GET /invoice-reviews`, `GET /workers` — persisted reviews and worker status
- `POST /runs` — start a workflow
- `POST /runs/:id/approvals/:name` — approve or reject a gate
- `POST /runs/:id/fork` — create a shadow fork
- `POST /runs/:id/resume` — retry a failed or stalled run

Protected routes require the `API_TOKEN` bearer token. The hosted demo uses one shared token; it has no user accounts, roles, or tenant isolation. Keep the token private and use synthetic data only.

## Repository layout

- `packages/engine` — replay, events, task leases, retries, connectors, and shadow forks
- `packages/api` — REST API, authentication, and combined API/worker process
- `packages/ui` — React workflow inspector
- `workflows/index.mjs` — invoice-review example
- `render.yaml`, `vercel.json` — free-tier deployment configuration
