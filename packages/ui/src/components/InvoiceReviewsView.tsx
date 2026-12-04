import { useQuery } from "@tanstack/react-query";
import { FileText, RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { getInvoiceReviews } from "../api.js";
import { useApiToken, useApiTokenVersion } from "../auth.js";
import type { InvoiceReview } from "../types.js";
import { formatDate } from "../utils/date.js";

interface InvoiceReviewsViewProps {
  onSelectRun: (id: string) => void;
  pollInterval?: number | false;
}

const formatMoney = (amount: number | string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(amount));

const statusClass = (status: InvoiceReview["status"]) => {
  if (status === "approved") {
    return "border-[var(--status-completed-border)] bg-[var(--status-completed-bg)] text-[var(--status-completed-fg)]";
  }
  if (status === "rejected") {
    return "border-[var(--status-failed-border)] bg-[var(--status-failed-bg)] text-[var(--status-failed-fg)]";
  }
  return "border-[var(--status-running-border)] bg-[var(--status-running-bg)] text-[var(--status-running-fg)]";
};

export function InvoiceReviewsView({ onSelectRun, pollInterval = 5000 }: InvoiceReviewsViewProps) {
  const apiToken = useApiToken();
  const tokenVersion = useApiTokenVersion();
  const [search, setSearch] = useState("");
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["invoice-reviews", tokenVersion],
    queryFn: () => getInvoiceReviews(50, apiToken || undefined),
    refetchInterval: pollInterval,
  });

  const reviews = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return data?.reviews ?? [];
    return (data?.reviews ?? []).filter(
      (review) =>
        review.invoiceNumber.toLowerCase().includes(query) ||
        review.vendor.toLowerCase().includes(query) ||
        review.items.some((item) => item.name.toLowerCase().includes(query)),
    );
  }, [data, search]);

  return (
    <section data-testid="invoice-reviews-view" className="flex flex-col gap-4 font-mono text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-3">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[var(--ink-secondary)]" aria-hidden="true" />
          <div>
            <h1 className="text-xs font-bold uppercase tracking-wider">Invoice reviews</h1>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {data
                ? `${data.total} saved review${data.total === 1 ? "" : "s"}`
                : "Saved decisions"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">Search invoice reviews</span>
            <Search
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="field pl-7"
              placeholder="Search invoices or products"
            />
          </label>
          <button
            type="button"
            onClick={() => refetch()}
            className="btn"
            data-testid="refresh-invoices-btn"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      <div className="overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        {error ? (
          <div role="alert" className="p-8 text-center text-[var(--status-failed-fg)]">
            Could not load invoice reviews: {String(error)}
          </div>
        ) : isLoading ? (
          <div className="p-8 text-center text-[var(--ink-muted)]">
            Loading saved invoice reviews…
          </div>
        ) : reviews.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center text-[var(--ink-muted)]">
            <FileText className="h-7 w-7" aria-hidden="true" />
            <strong className="text-[var(--ink-primary)]">
              {search ? "No matching invoice reviews" : "No invoices reviewed yet"}
            </strong>
            <span>Start a review from the Runs page; saved decisions will appear here.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                <tr>
                  <th className="p-2.5 font-bold">Invoice</th>
                  <th className="p-2.5 font-bold">Vendor</th>
                  <th className="p-2.5 text-right font-bold">Total</th>
                  <th className="p-2.5 font-bold">Decision</th>
                  <th className="p-2.5 font-bold">Approval mode</th>
                  <th className="p-2.5 font-bold">Products</th>
                  <th className="p-2.5 font-bold">Saved</th>
                  <th className="p-2.5 font-bold">Run</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {reviews.map((review) => (
                  <tr
                    key={`${review.vendor}:${review.invoiceNumber}`}
                    className="hover:bg-[var(--bg-hover)]"
                  >
                    <td className="p-2.5 font-bold text-[var(--ink-primary)]">
                      {review.invoiceNumber}
                    </td>
                    <td className="p-2.5 text-[var(--ink-secondary)]">{review.vendor}</td>
                    <td className="p-2.5 text-right tabular-nums">{formatMoney(review.amount)}</td>
                    <td className="p-2.5">
                      <span
                        className={`inline-flex border px-1.5 py-0.5 font-bold ${statusClass(review.status)}`}
                      >
                        {review.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="p-2.5 text-[var(--ink-secondary)]">
                      {review.approvalMode === "per_product" ? "Per product" : "Whole invoice"}
                    </td>
                    <td className="max-w-xs p-2.5 text-[var(--ink-secondary)]">
                      {review.items.length > 0
                        ? review.items.map((item) => item.name).join(", ")
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap p-2.5 text-[var(--ink-secondary)]">
                      {formatDate(review.createdAt)}
                    </td>
                    <td className="p-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectRun(review.runId)}
                        className="cursor-pointer text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                      >
                        View run
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
