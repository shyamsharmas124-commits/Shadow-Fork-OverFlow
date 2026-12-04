import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, GitFork, Plus, RefreshCw, X } from "lucide-react";
import { useState } from "react";
import { apiRetryDelay, getRuns, shouldRetryApiRequest } from "../api.js";
import { useApiToken, useApiTokenVersion } from "../auth.js";
import { formatDate } from "../utils/date.js";
import { ModeBadge, StatusBadge } from "./Badge.js";
import { MetricsStrip } from "./MetricsStrip.js";
import { RunListSkeleton } from "./Skeleton.js";
import { StartInvoiceReviewModal } from "./StartInvoiceReviewModal.js";

interface RunListProps {
  onSelectRun: (id: string) => void;
  onRunStarted?: (id: string) => void;
  /** Polling interval in ms, or false to pause. Defaults to 5s. */
  pollInterval?: number | false;
}

export function RunList({ onSelectRun, onRunStarted, pollInterval = 5000 }: RunListProps) {
  const apiToken = useApiToken();
  const tokenVersion = useApiTokenVersion();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [modeFilter, setModeFilter] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [isStartModalOpen, setIsStartModalOpen] = useState(false);
  const pageSize = 10;

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["runs", statusFilter, modeFilter, tokenVersion],
    queryFn: () =>
      getRuns(
        {
          status: statusFilter || undefined,
          mode: modeFilter || undefined,
          limit: 50,
        },
        apiToken || undefined,
      ),
    retry: shouldRetryApiRequest,
    retryDelay: apiRetryDelay,
    refetchInterval: (query) => {
      if (!query.state.data) return false;
      return pollInterval;
    },
  });

  const runs = data?.runs ?? [];
  const total = data?.total ?? runs.length;
  // Pages are computed over the runs actually loaded (the API caps each response)
  const totalPages = Math.ceil(runs.length / pageSize) || 1;
  const currentPage = Math.min(page, totalPages);
  const paginatedRuns = runs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const hasFilters = statusFilter !== "" || modeFilter !== "";
  const clearFilters = () => {
    setStatusFilter("");
    setModeFilter("");
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-4 font-mono text-xs" data-testid="run-list-view">
      {/* Metrics Telemetry Strip */}
      <MetricsStrip runs={runs} />

      {/* Title & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
            Run Registry
          </h1>
          <span className="text-xs text-[var(--ink-muted)] font-mono">|</span>

          <label htmlFor="status-select" className="text-xs font-mono text-[var(--ink-secondary)]">
            Status:
          </label>
          <select
            id="status-select"
            data-testid="status-filter-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="field"
          >
            <option value="">All Statuses</option>
            <option value="running">Running</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>

          <label htmlFor="mode-select" className="text-xs font-mono text-[var(--ink-secondary)]">
            Mode:
          </label>
          <select
            id="mode-select"
            data-testid="mode-filter-select"
            value={modeFilter}
            onChange={(e) => {
              setModeFilter(e.target.value);
              setPage(1);
            }}
            className="field"
          >
            <option value="">All Modes</option>
            <option value="live">Live Only</option>
            <option value="shadow">Shadow Only</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              data-testid="clear-filters-btn"
              onClick={clearFilters}
              className="flex items-center gap-1 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline cursor-pointer"
            >
              <X className="w-3 h-3" /> Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="new-invoice-review-btn"
            onClick={() => setIsStartModalOpen(true)}
            disabled={!apiToken}
            title={apiToken ? "Start an invoice review" : "Set the API token to start a review"}
            className="btn btn-primary"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New invoice review
          </button>
          <button
            type="button"
            data-testid="refresh-runs-btn"
            onClick={() => refetch()}
            className="btn"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Dense Registry Table */}
      <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] overflow-hidden">
        {isLoading ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[var(--bg-subtle)] text-[var(--ink-secondary)] uppercase tracking-wider font-mono text-xs border-b border-[var(--border-hairline)]">
                <tr>
                  <th className="p-2.5 font-bold">Run ID</th>
                  <th className="p-2.5 font-bold">Workflow</th>
                  <th className="p-2.5 font-bold">Status</th>
                  <th className="p-2.5 font-bold">Mode</th>
                  <th className="p-2.5 font-bold">Parent Run</th>
                  <th className="p-2.5 font-bold text-right">Duration</th>
                  <th className="p-2.5 font-bold">Created At</th>
                </tr>
              </thead>
              <RunListSkeleton />
            </table>
          </div>
        ) : error ? (
          <div role="alert" className="p-8 flex flex-col items-center gap-3 text-center">
            <p className="text-xs text-[var(--status-failed-fg)]">
              Failed to load runs: {String(error)}
            </p>
            <button type="button" onClick={() => refetch()} className="btn">
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try again
            </button>
          </div>
        ) : runs.length === 0 ? (
          <div
            data-testid="empty-runs-state"
            className="p-12 text-center text-xs font-mono text-[var(--ink-muted)] flex flex-col items-center justify-center gap-2"
          >
            <span>
              {hasFilters
                ? "No workflow runs found matching the active filters."
                : "No workflow runs found yet."}
            </span>
            {!hasFilters && (
              <span className="text-[var(--ink-muted)]">
                Runs appear here as soon as a workflow starts, for example via{" "}
                <code className="kbd">pnpm demo</code> or <code className="kbd">POST /runs</code>.
              </span>
            )}
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-3 py-1 border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[var(--bg-subtle)] text-[var(--ink-secondary)] uppercase tracking-wider font-mono text-xs border-b border-[var(--border-hairline)]">
                <tr>
                  <th className="p-2.5 font-bold">Run ID</th>
                  <th className="p-2.5 font-bold">Workflow</th>
                  <th className="p-2.5 font-bold">Status</th>
                  <th className="p-2.5 font-bold">Mode</th>
                  <th className="p-2.5 font-bold">Parent Run</th>
                  <th className="p-2.5 font-bold text-right">Duration</th>
                  <th className="p-2.5 font-bold">Created At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] font-mono">
                {paginatedRuns.map((r) => (
                  <tr
                    key={r.id}
                    data-testid={`run-row-${r.id}`}
                    onClick={() => onSelectRun(r.id)}
                    className="hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  >
                    <td className="p-2.5 font-bold text-[var(--ink-primary)]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectRun(r.id);
                        }}
                        aria-label={`Open run ${r.id}`}
                        className="inline-flex items-center gap-1.5 bg-transparent border-none p-0 font-bold text-[var(--ink-primary)] hover:underline cursor-pointer text-left"
                      >
                        {r.mode === "shadow" && (
                          <GitFork
                            className="w-3.5 h-3.5 text-[var(--ink-secondary)]"
                            aria-hidden="true"
                          />
                        )}
                        <span>{r.id}</span>
                      </button>
                    </td>
                    <td className="p-2.5 text-[var(--ink-primary)] font-medium">
                      {r.workflowType}
                    </td>
                    <td className="p-2.5">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="p-2.5">
                      <ModeBadge mode={r.mode} />
                    </td>
                    <td className="p-2.5">
                      {r.parentRunId ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRun(r.parentRunId!);
                          }}
                          className="hover:underline text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer font-mono"
                        >
                          <GitFork className="w-3 h-3" />
                          <span>{r.parentRunId.slice(0, 8)}...</span>
                        </button>
                      ) : (
                        <span className="text-[var(--ink-muted)]">-</span>
                      )}
                    </td>
                    <td className="p-2.5 text-right text-[var(--ink-secondary)] tabular-nums">
                      {r.timing.durationMs !== null ? `${r.timing.durationMs}ms` : "Active"}
                    </td>
                    <td className="p-2.5 text-[var(--ink-secondary)] tabular-nums">
                      {formatDate(r.timing.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {runs.length > pageSize && (
          <div className="flex items-center justify-between p-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-mono text-[var(--ink-secondary)]">
            <div>
              Showing {(currentPage - 1) * pageSize + 1} to{" "}
              {Math.min(currentPage * pageSize, runs.length)} of {runs.length} runs
              {total > runs.length && (
                <span className="text-[var(--ink-muted)]">
                  {" "}
                  (latest {runs.length} of {total})
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(Math.max(currentPage - 1, 1))}
                disabled={currentPage === 1}
                aria-label="Previous page"
                className="p-1 border border-[var(--border-hairline)] bg-[var(--bg-panel)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed text-[var(--ink-primary)]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="tabular-nums">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(Math.min(currentPage + 1, totalPages))}
                disabled={currentPage === totalPages}
                aria-label="Next page"
                className="p-1 border border-[var(--border-hairline)] bg-[var(--bg-panel)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed text-[var(--ink-primary)]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
      {isStartModalOpen && (
        <StartInvoiceReviewModal
          isOpen={isStartModalOpen}
          onClose={() => setIsStartModalOpen(false)}
          onStarted={(runId) => onRunStarted?.(runId)}
        />
      )}
    </div>
  );
}
