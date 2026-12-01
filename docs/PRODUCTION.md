# Deploying the Inspector UI

## Build

```bash
pnpm install --frozen-lockfile
pnpm --filter @durable/ui build      # runs tsc, then vite build -> packages/ui/dist
```

`VITE_API_BASE` (build-time, optional) changes the API prefix; default `/api` (same origin).

## Topology

Serve `packages/ui/dist` and reverse-proxy `/api/*` to the API on the **same origin**
(see `deploy/nginx.conf`). Same-origin means no CORS configuration is needed.
For local production-like testing: `pnpm --filter @durable/ui preview` (proxies `/api` too;
set `DURABLE_API_URL` if the API is not on 127.0.0.1:3000).

## Security checklist (read before exposing this)

1. **Reads are unauthenticated.** `API_TOKEN` only guards `POST` routes. Anyone who can reach the
   API can read run inputs, step results and captured effects (redaction is best-effort, see README).
   Put the inspector and API behind SSO / basic auth / VPN.
2. **Set `API_TOKEN`** whenever the API is reachable by more than you. Operators paste it into the
   header "API token" dialog; it lives in memory only.
3. **Host header allow-list.** The API only accepts `localhost`, `127.0.0.1`, `[::1]` and its own
   `HOST[:PORT]`. Behind a proxy either rewrite `Host` to the loopback address (as in the sample)
   or bind `HOST` to the public name.
4. Keep the API bound to loopback and let the proxy be the only public entry point.
5. Add the CSP in the sample after computing the SHA-256 of the inline theme bootstrap in `index.html`.
