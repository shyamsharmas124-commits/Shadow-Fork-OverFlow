# UI production-readiness changes

## Bugs fixed
- `tsc` failed (no `vite-env.d.ts`), so `pnpm --filter @durable/ui build` (`tsc && vite build`) could not succeed. Added it.
- Approve/Reject in Run Detail never sent the API token -> 401 whenever `API_TOKEN` is set. Token now flows through an in-memory `AuthTokenProvider`; Fork modal pre-fills from it.
- Pending-approvals badge/inbox used run details cached once and never refreshed (badge never dropped after a decision, new gates never appeared). Now live `useQueries`.
- "Pause" only paused one of three pollers (RunList / RunDetail polled every 5s regardless). One shared interval now.
- Toast timers reset for every existing toast whenever a new one arrived. Per-toast timers; errors stay 8s.
- `handleSelectRun` triggered side effects inside a state updater (impure under StrictMode). Fixed.
- Run table: `display:flex` on a `<td>` broke table layout; rows were mouse-only. Run id is now a real button.
- Pagination was computed from server `total` though only 50 runs are loaded (empty pages). Now based on loaded runs, with an honest "(latest 50 of N)" note.
- Status bar showed OFFLINE while the first health check was in flight. Now CONNECTING / ONLINE / DEGRADED / OFFLINE, plus a banner when the API is unreachable.

## Accessibility / UX
- `useDialogA11y`: focus moves in, Tab trapped, Esc closes, scroll locked, focus restored. Applied to all 7 dialogs (Fork modal ignores Esc when it has unsaved edits).
- Global `:focus-visible` ring (previously `focus:outline-hidden` removed it from inputs/selects), skip link, `aria-current` nav, icon buttons labelled, live regions for toasts/status.
- Header rebuilt: nav and every control stay reachable on mobile (icon-only below lg) instead of disappearing; "TOKEN: [NONE]" -> "API token" with state colour; token dialog is a real form (Enter submits, show/hide).
- Shared `.btn/.field/.kbd/.eyebrow` classes; 44px touch targets on coarse pointers; minimum text size lifted 10/11px -> 11/12px.
- Error boundary around views; retry actions on list/detail errors; clearer empty state.
- Hard-coded status hexes replaced by theme tokens (dark mode contrast).

## Production plumbing
- `index.html`: SVG favicon (was `/vite.svg`, which doesn't exist), description, theme-color, no-flash theme bootstrap, noscript.
- `vite.config.ts`: vendor chunking, es2022 target, `preview` proxy, `DURABLE_API_URL`; `VITE_API_BASE` for split deployments.
- `deploy/nginx.conf`, `docs/PRODUCTION.md`.

## Not verified here
Sandbox has Windows-only native binaries (rollup/esbuild) and no network: `vite build`, vitest and Playwright were NOT run.
Verified: `tsc --noEmit` clean; a happy-dom smoke test of the real `<App/>` (20 checks: nav, badge, dialog focus trap/Esc/restore, token sent on approve, theme toggle) passed.
Please run: `pnpm install && pnpm typecheck && pnpm --filter @durable/ui test && pnpm --filter @durable/ui test:e2e`.
