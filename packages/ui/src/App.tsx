import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  GitCompare,
  HelpCircle,
  Inbox,
  KeyRound,
  List,
  Moon,
  RefreshCw,
  Search,
  Server,
  Sun,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRetryDelay, getHealthApi, getRun, getRuns, shouldRetryApiRequest } from "./api.js";
import { AuthTokenProvider } from "./auth.js";
import { ApprovalInbox } from "./components/ApprovalInbox.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { CompareRunsModal } from "./components/CompareRunsModal.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { InvoiceReviewsView } from "./components/InvoiceReviewsView.js";
import { LivePollingControl, type PollingSpeed } from "./components/LivePollingControl.js";
import { RunDetail } from "./components/RunDetail.js";
import { RunList } from "./components/RunList.js";
import { StatusBar } from "./components/StatusBar.js";
import { ToastContainer, type ToastMessage } from "./components/Toast.js";
import { WorkerPoolView } from "./components/WorkerPoolView.js";
import type { RunDetail as RunDetailType, RunSummary } from "./types.js";
import { startViewTransition } from "./utils/motion.js";
import { applyTheme, getInitialTheme, type Theme } from "./utils/theme.js";
import { useDialogA11y } from "./utils/useDialogA11y.js";

function parseRunIdFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash.startsWith("run=")) {
    return new URLSearchParams(hash).get("run") || null;
  }
  return hash || null;
}

/** Counts approval gates that were requested but have no recorded decision yet. */
function countPendingApprovals(details: RunDetailType[]): number {
  let total = 0;
  for (const detail of details) {
    for (const req of detail.events) {
      if (req.type !== "ApprovalRequested") continue;
      const name = (req.payload as { name?: string }).name || "default";
      const decided = detail.events.some(
        (e) =>
          (e.type === "ApprovalGranted" || e.type === "ApprovalRejected") &&
          (e.payload as { name?: string }).name === name,
      );
      if (!decided) total += 1;
    }
  }
  return total;
}

export function App() {
  const queryClient = useQueryClient();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(parseRunIdFromHash);
  const selectedRunIdRef = useRef<string | null>(selectedRunId);
  selectedRunIdRef.current = selectedRunId;

  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [showCommandPalette, setShowCommandPalette] = useState<boolean>(false);
  const [showWorkersModal, setShowWorkersModal] = useState<boolean>(false);
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false);
  const [currentView, setCurrentView] = useState<"registry" | "approvals" | "invoices">("registry");

  // In-memory token management (strictly held in memory, never persisted to disk or localStorage)
  const [inMemoryToken, setInMemoryToken] = useState<string>("");
  const [tokenDraft, setTokenDraft] = useState<string>("");
  const [tokenVersion, setTokenVersion] = useState<number>(0);
  const [showTokenInput, setShowTokenInput] = useState<boolean>(false);
  const [revealToken, setRevealToken] = useState<boolean>(false);

  // Live polling state
  const [pollingSpeed, setPollingSpeed] = useState<PollingSpeed>(5000);
  const [backoffMs, setBackoffMs] = useState<number>(0);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(new Date());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: "success" | "error" | "info", message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const handleSelectRun = useCallback((id: string) => {
    window.location.hash = `run=${id}`;
    if (selectedRunIdRef.current !== id) {
      startViewTransition(() => {
        setSelectedRunId(id);
        setCurrentView("registry");
      });
    }
  }, []);

  // Track document visibility state to pause live polling when tab is hidden
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.visibilityState !== "hidden" : true,
  );

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsTabVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // One polling interval for the whole app, so "Pause" really pauses everything.
  const pollInterval: number | false =
    !isTabVisible || pollingSpeed === "paused" ? false : pollingSpeed + backoffMs;

  // Runs Query with adaptive live polling
  const {
    data: runsData,
    refetch: refetchRuns,
    isFetching,
  } = useQuery({
    queryKey: ["all-runs", tokenVersion],
    queryFn: async () => {
      try {
        const res = await getRuns({ limit: 50 }, inMemoryToken || undefined);
        setBackoffMs(0);
        setLastSyncAt(new Date());
        return res;
      } catch (err) {
        // Exponential backoff up to 10s
        setBackoffMs((prev) => Math.min(prev === 0 ? 1000 : prev * 2, 10000));
        throw err;
      }
    },
    retry: shouldRetryApiRequest,
    retryDelay: apiRetryDelay,
    refetchInterval: (query) => {
      if (!query.state.data) return false;
      return pollInterval;
    },
  });

  // Health & System Telemetry Query
  const {
    data: healthData,
    isError: healthError,
    isFetching: isHealthFetching,
    refetch: refetchHealth,
  } = useQuery({
    queryKey: ["system-health"],
    queryFn: getHealthApi,
    retry: shouldRetryApiRequest,
    retryDelay: apiRetryDelay,
    refetchInterval: (query) => {
      if (!isTabVisible || pollingSpeed === "paused") return false;
      if (!query.state.data) return false;
      return 3000;
    },
  });

  const [showApiWakeMessage, setShowApiWakeMessage] = useState(false);
  useEffect(() => {
    if (healthData || healthError || !isHealthFetching) {
      setShowApiWakeMessage(false);
      return;
    }
    const timer = window.setTimeout(() => setShowApiWakeMessage(true), 2000);
    return () => window.clearTimeout(timer);
  }, [healthData, healthError, isHealthFetching]);

  const retryApiConnection = useCallback(() => {
    void refetchHealth();
    void refetchRuns();
    void queryClient.invalidateQueries({ queryKey: ["runs"] });
  }, [queryClient, refetchHealth, refetchRuns]);

  const runs: RunSummary[] = useMemo(() => runsData?.runs ?? [], [runsData]);

  // Details of running runs, kept fresh so the pending-approvals badge and inbox never go stale
  const runningIds = useMemo(
    () => runs.filter((r) => r.status === "running").map((r) => r.id),
    [runs],
  );
  const detailQueries = useQueries({
    queries: runningIds.map((id) => ({
      queryKey: ["run", id, tokenVersion],
      queryFn: () => getRun(id, inMemoryToken || undefined),
      refetchInterval: pollInterval,
      staleTime: 2000,
    })),
  });
  const runDetailsMap = useMemo(() => {
    const map: Record<string, RunDetailType> = {};
    detailQueries.forEach((q, i) => {
      const id = runningIds[i];
      if (id && q.data) map[id] = q.data;
    });
    return map;
  }, [detailQueries, runningIds]);

  const pendingApprovalsCount = useMemo(
    () => countPendingApprovals(Object.values(runDetailsMap)),
    [runDetailsMap],
  );

  // Handle URL hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const targetId = parseRunIdFromHash();
      if (targetId === selectedRunIdRef.current) return;
      startViewTransition(() => {
        setSelectedRunId(targetId);
        if (targetId) setCurrentView("registry");
      });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Keyboard Shortcuts (j/k, ?, m, Ctrl+K, Esc)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Command palette trigger: Ctrl+K or Cmd+K
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
        return;
      }

      // Don't trigger single-key navigation if user is inside an input or textarea
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleTheme();
      } else if (e.key === "Escape") {
        setShowShortcuts(false);
        setShowCommandPalette(false);
        setShowWorkersModal(false);
        setShowCompareModal(false);
        setShowTokenInput(false);
      } else if (e.key === "j" || e.key === "k") {
        // j/k navigation through run registry
        if (!selectedRunId && runs.length > 0) {
          e.preventDefault();
          const firstRun = runs[0];
          if (firstRun) handleSelectRun(firstRun.id);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedRunId, runs, toggleTheme, handleSelectRun]);

  const handleBack = useCallback(() => {
    window.location.hash = "";
    if (selectedRunIdRef.current !== null) {
      startViewTransition(() => {
        setSelectedRunId(null);
      });
    }
  }, []);

  const closeToken = useCallback(() => {
    setShowTokenInput(false);
    setRevealToken(false);
  }, []);
  const closeShortcuts = useCallback(() => setShowShortcuts(false), []);
  const tokenDialogRef = useDialogA11y(showTokenInput, closeToken);
  const shortcutsDialogRef = useDialogA11y(showShortcuts, closeShortcuts);

  const onRegistry = currentView === "registry" && !selectedRunId;
  const onApprovals = currentView === "approvals" && !selectedRunId;
  const onInvoices = currentView === "invoices" && !selectedRunId;

  const navClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold border cursor-pointer transition-colors ${
      active
        ? "bg-[var(--bg-subtle)] border-[var(--ink-primary)] text-[var(--ink-primary)]"
        : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
    }`;

  const headerBtn = "btn max-lg:btn-icon";

  return (
    <AuthTokenProvider token={inMemoryToken} version={tokenVersion}>
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--ink-primary)] font-mono flex flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        {/* Top bar */}
        <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] sticky top-0 z-40 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
            {/* Brand & navigation */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleBack}
                aria-label="Durable Engine / Workflow Inspector - Go to run registry"
                className="flex items-center gap-2 cursor-pointer text-left bg-transparent border-none p-0 text-[var(--ink-primary)]"
              >
                <span className="p-1 border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
                  <GitBranch className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="font-bold text-xs tracking-wider uppercase">Durable Engine</span>
                  <span className="hidden sm:inline text-[var(--ink-muted)]" aria-hidden="true">
                    /
                  </span>
                  <span className="hidden sm:inline text-xs text-[var(--ink-secondary)]">
                    Workflow Inspector
                  </span>
                </span>
              </button>

              <nav
                aria-label="Primary"
                className="flex items-center gap-1 pl-3 border-l border-[var(--border-hairline)]"
              >
                <button
                  type="button"
                  data-testid="nav-registry-btn"
                  aria-current={onRegistry ? "page" : undefined}
                  onClick={() => {
                    setCurrentView("registry");
                    if (selectedRunId) handleBack();
                  }}
                  className={navClass(onRegistry)}
                >
                  <List className="w-3.5 h-3.5 sm:hidden" aria-hidden="true" />
                  Runs ({runs.length})
                </button>
                <button
                  type="button"
                  data-testid="nav-approvals-btn"
                  aria-current={onApprovals ? "page" : undefined}
                  onClick={() => {
                    setCurrentView("approvals");
                    setSelectedRunId(null);
                  }}
                  className={navClass(onApprovals)}
                >
                  <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
                  Approvals
                  {pendingApprovalsCount > 0 && (
                    <span
                      data-testid="nav-pending-approval-count"
                      className="px-1.5 bg-[var(--status-running-bg)] border border-[var(--status-running-border)] text-[var(--status-running-fg)] text-[11px] leading-4"
                    >
                      {pendingApprovalsCount}
                    </span>
                  )}
                </button>
              </nav>
            </div>

            {/* Search + controls */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-secondary)]">
              <button
                type="button"
                data-testid="quick-command-palette-btn"
                onClick={() => setShowCommandPalette(true)}
                aria-label="Search or command Ctrl+K"
                className="btn max-md:btn-icon font-normal text-[var(--ink-secondary)]"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Search or command </span>
                <kbd className="kbd hidden md:inline">Ctrl+K</kbd>
              </button>

              <LivePollingControl
                speed={pollingSpeed}
                onChangeSpeed={setPollingSpeed}
                isPolling={isFetching}
                backoffMs={backoffMs}
                lastSyncAt={lastSyncAt}
                onManualRefresh={() => refetchRuns()}
              />

              <button
                type="button"
                data-testid="open-workers-modal-btn"
                onClick={() => setShowWorkersModal(true)}
                aria-label="Workers and leases"
                title="Worker pool & task leases"
                className={headerBtn}
              >
                <Server className="w-3.5 h-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                <span className="hidden lg:inline">Workers</span>
              </button>

              <button
                type="button"
                data-testid="top-compare-btn"
                onClick={() => setShowCompareModal(true)}
                aria-label="Compare two runs"
                title="Compare any two runs"
                className={headerBtn}
              >
                <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Compare</span>
              </button>

              <button
                type="button"
                data-testid="token-status-indicator"
                onClick={() => {
                  setTokenDraft(inMemoryToken);
                  setShowTokenInput(true);
                }}
                aria-label={inMemoryToken ? "API token set" : "Set API token"}
                title="API token (kept in memory only; used for protected reads and changes)"
                className={headerBtn}
              >
                <KeyRound
                  className={`w-3.5 h-3.5 ${inMemoryToken ? "text-[var(--status-completed-fg)]" : "text-[var(--ink-muted)]"}`}
                  aria-hidden="true"
                />
                <span className="hidden xl:inline">
                  {inMemoryToken ? "Token set" : "API token"}
                </span>
              </button>
              <button
                type="button"
                data-testid="nav-invoices-btn"
                aria-current={onInvoices ? "page" : undefined}
                onClick={() => {
                  setCurrentView("invoices");
                  if (selectedRunId) handleBack();
                }}
                className={navClass(onInvoices)}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                Invoices
              </button>

              <button
                type="button"
                data-testid="theme-toggle-btn"
                onClick={toggleTheme}
                aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
                title="Switch theme (m)"
                className="btn btn-icon"
              >
                {theme === "light" ? (
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowShortcuts(true)}
                aria-label="Keyboard shortcuts (?)"
                title="Keyboard shortcuts (?)"
                className="btn btn-icon"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Free-tier services may need time to wake after a quiet period. */}
        {showApiWakeMessage && !healthError && (
          <div
            role="status"
            aria-live="polite"
            data-testid="api-waking-banner"
            className="px-4 py-2 text-xs bg-[var(--status-running-bg)] text-[var(--status-running-fg)] border-b border-[var(--status-running-border)]"
          >
            <div className="max-w-7xl mx-auto flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
              <span>
                The free API may be waking up. This can take about a minute; we’ll keep trying for
                up to 90 seconds.
              </span>
            </div>
          </div>
        )}

        {/* Connection problem banner */}
        {healthError && (
          <div
            role="alert"
            data-testid="api-unreachable-banner"
            className="px-4 py-2 text-xs bg-[var(--status-failed-bg)] text-[var(--status-failed-fg)] border-b border-[var(--status-failed-border)]"
          >
            <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                The API did not respond after several attempts. Check the deployment or try again.
              </span>
              <button type="button" onClick={retryApiConnection} className="btn ml-auto">
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try again
              </button>
            </div>
          </div>
        )}

        {/* Main content */}
        <main id="main-content" tabIndex={-1} className="flex-1 max-w-7xl w-full mx-auto p-4">
          <ErrorBoundary resetKey={`${selectedRunId ?? ""}|${currentView}`}>
            {selectedRunId ? (
              <RunDetail
                runId={selectedRunId}
                onBack={handleBack}
                onSelectRun={handleSelectRun}
                allRuns={runs}
                pollInterval={pollInterval}
              />
            ) : currentView === "approvals" ? (
              <ApprovalInbox
                runs={runs}
                runDetails={runDetailsMap}
                apiToken={inMemoryToken}
                onSelectRun={handleSelectRun}
                onApprovalSuccess={(runId) => {
                  addToast("success", `Decision recorded for run ${runId.slice(0, 8)}...`);
                  refetchRuns();
                }}
              />
            ) : currentView === "invoices" ? (
              <InvoiceReviewsView onSelectRun={handleSelectRun} pollInterval={pollInterval} />
            ) : (
              <RunList
                onSelectRun={handleSelectRun}
                onRunStarted={(runId) => {
                  addToast("success", `Invoice review started: ${runId.slice(0, 8)}...`);
                  void refetchRuns();
                  handleSelectRun(runId);
                }}
                pollInterval={pollInterval}
              />
            )}
          </ErrorBoundary>
        </main>

        <StatusBar
          healthData={healthData}
          healthError={healthError}
          inMemoryToken={inMemoryToken}
        />

        <CommandPalette
          isOpen={showCommandPalette}
          onClose={() => setShowCommandPalette(false)}
          runs={runs}
          currentRunId={selectedRunId}
          onSelectRun={handleSelectRun}
          onToggleTheme={toggleTheme}
          onOpenExport={() => {
            if (!selectedRunId && runs[0]) handleSelectRun(runs[0].id);
          }}
        />

        <WorkerPoolView isOpen={showWorkersModal} onClose={() => setShowWorkersModal(false)} />

        <CompareRunsModal
          isOpen={showCompareModal}
          onClose={() => setShowCompareModal(false)}
          runs={runs}
          initialRunA={runs[0]?.id}
          initialRunB={runs[1]?.id || runs[0]?.id}
        />

        {/* API token dialog */}
        {showTokenInput && (
          <div
            ref={tokenDialogRef}
            data-testid="token-config-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="token-dialog-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const nextToken = tokenDraft.trim();
                setInMemoryToken(nextToken);
                setTokenVersion((version) => version + 1);
                closeToken();
                addToast("success", nextToken ? "Token loaded in memory" : "Token cleared");
              }}
              className="animate-modal-in w-full max-w-md bg-[var(--bg-panel)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3 text-xs text-[var(--ink-primary)]"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                <h2
                  id="token-dialog-title"
                  className="font-bold uppercase tracking-wider text-xs flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  API token
                </h2>
                <button
                  type="button"
                  onClick={closeToken}
                  aria-label="Close dialog"
                  className="btn btn-ghost btn-icon"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Needed to read runs and to approve or fork when the API is protected with{" "}
                <code>API_TOKEN</code>. Held in memory only: it is never written to localStorage,
                cookies or the URL, and is forgotten when you close or reload this tab.
              </p>

              <div className="flex flex-col gap-1">
                <label htmlFor="token-input" className="eyebrow">
                  Bearer token
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="token-input"
                    data-testid="token-secret-input"
                    data-autofocus
                    type={revealToken ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={tokenDraft}
                    onChange={(e) => setTokenDraft(e.target.value)}
                    placeholder="Paste API_TOKEN here"
                    className="field flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setRevealToken((v) => !v)}
                    aria-label={revealToken ? "Hide token" : "Show token"}
                    aria-pressed={revealToken}
                    className="btn btn-icon"
                  >
                    {revealToken ? (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
                {inMemoryToken ? (
                  <button
                    type="button"
                    data-testid="clear-token-btn"
                    onClick={() => {
                      setInMemoryToken("");
                      setTokenDraft("");
                      setTokenVersion((version) => version + 1);
                      addToast("info", "In-memory API token cleared");
                    }}
                    className="text-xs text-[var(--status-failed-fg)] hover:underline cursor-pointer"
                  >
                    Clear token
                  </button>
                ) : (
                  <span />
                )}
                <button type="submit" data-testid="save-token-btn" className="btn btn-primary">
                  Use for this session
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Keyboard shortcuts dialog */}
        {showShortcuts && (
          <div
            ref={shortcutsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-dialog-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          >
            <div className="animate-modal-in w-full max-w-md bg-[var(--bg-panel)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3 text-xs text-[var(--ink-primary)]">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                <h2
                  id="shortcuts-dialog-title"
                  className="font-bold uppercase tracking-wider text-xs"
                >
                  Keyboard shortcuts
                </h2>
                <button
                  type="button"
                  onClick={closeShortcuts}
                  aria-label="Close shortcuts dialog"
                  className="btn btn-ghost btn-icon"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <dl className="flex flex-col text-xs">
                {[
                  ["Command palette", "Ctrl+K / Cmd+K"],
                  ["Toggle this cheat sheet", "?"],
                  ["Toggle light / dark theme", "m"],
                  ["Open first run (from registry)", "j / k"],
                  ["Close dialog or drawer", "Esc"],
                ].map(([label, keys]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between py-1.5 border-b border-[var(--border-hairline)] last:border-b-0"
                  >
                    <dt className="text-[var(--ink-secondary)]">{label}</dt>
                    <dd>
                      <kbd className="kbd">{keys}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="pt-2 border-t border-[var(--border-hairline)] flex justify-end">
                <button type="button" onClick={closeShortcuts} className="btn">
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        <ToastContainer toasts={toasts} onDismiss={removeToast} />
      </div>
    </AuthTokenProvider>
  );
}
