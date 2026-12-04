import { Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { startWorkflowRun } from "../api.js";
import { useApiToken } from "../auth.js";
import { useDialogA11y } from "../utils/useDialogA11y.js";

interface ProductDraft {
  id: number;
  name: string;
  amount: string;
}

interface StartInvoiceReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStarted: (runId: string) => void;
}

export function StartInvoiceReviewModal({
  isOpen,
  onClose,
  onStarted,
}: StartInvoiceReviewModalProps) {
  const apiToken = useApiToken();
  const nextProductId = useRef(1);
  const [vendor, setVendor] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [approvalMode, setApprovalMode] = useState<"invoice" | "per_product">("invoice");
  const [products, setProducts] = useState<ProductDraft[]>([{ id: 0, name: "", amount: "" }]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dialogRef = useDialogA11y(isOpen, isSubmitting ? undefined : onClose);

  if (!isOpen) return null;

  const total =
    Math.round(products.reduce((sum, product) => sum + (Number(product.amount) || 0), 0) * 100) /
    100;

  const updateProduct = (index: number, field: keyof ProductDraft, value: string) => {
    setProducts((current) =>
      current.map((product, productIndex) =>
        productIndex === index ? { ...product, [field]: value } : product,
      ),
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const parsedProducts = products.map((product) => ({
      name: product.name.trim(),
      amount: Number(product.amount),
    }));
    if (!vendor.trim() || !invoiceNumber.trim()) {
      setErrorMessage("Enter the vendor and invoice number.");
      return;
    }
    if (
      parsedProducts.some(
        (product, index) =>
          !product.name ||
          product.name.includes("|") ||
          !/^\d+(?:\.\d{1,2})?$/.test(products[index]?.amount.trim() ?? "") ||
          !Number.isFinite(product.amount) ||
          product.amount <= 0 ||
          product.amount > 999_999_999_999.99,
      )
    ) {
      setErrorMessage("Each product needs a name and a positive amount with up to two decimals.");
      return;
    }
    if (total <= 0 || total > 999_999_999_999.99) {
      setErrorMessage("The invoice total is outside the supported range.");
      return;
    }

    const invoiceRawText = [
      `Vendor: ${vendor.trim()}`,
      `Invoice Number: ${invoiceNumber.trim()}`,
      `Total: $${total.toFixed(2)}`,
      ...parsedProducts.map(
        (product) => `Product: ${product.name} | Amount: $${product.amount.toFixed(2)}`,
      ),
    ].join("\n");

    setIsSubmitting(true);
    try {
      const result = await startWorkflowRun(
        "invoice_review",
        { invoiceRawText, approvalMode },
        apiToken || undefined,
      );
      onStarted(result.runId);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not start the invoice review.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      data-testid="start-invoice-review-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-invoice-review-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--ink-primary)]">
        <div className="sticky top-0 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
          <div>
            <h2
              id="start-invoice-review-title"
              className="text-xs font-bold uppercase tracking-wider"
            >
              Start invoice review
            </h2>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              The configured threshold is applied by the workflow.
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn btn-icon" aria-label="Close">
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-[var(--ink-secondary)]">
              Vendor
              <input
                data-autofocus
                required
                maxLength={200}
                value={vendor}
                onChange={(event) => setVendor(event.target.value)}
                className="field w-full"
                placeholder="Acme Example"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--ink-secondary)]">
              Invoice number
              <input
                required
                maxLength={200}
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
                className="field w-full"
                placeholder="INV-2026-03"
              />
            </label>
          </div>

          <label className="flex max-w-md flex-col gap-1 text-xs text-[var(--ink-secondary)]">
            Approval mode
            <select
              value={approvalMode}
              onChange={(event) => setApprovalMode(event.target.value as "invoice" | "per_product")}
              className="field"
            >
              <option value="invoice">One decision for the whole invoice</option>
              <option value="per_product">Separate decision for each product</option>
            </select>
            <span className="text-[11px] text-[var(--ink-muted)]">
              Product lines at or above the configured threshold require approval. Lower-value lines
              are approved automatically in per-product mode.
            </span>
          </label>

          <section aria-labelledby="invoice-products-title" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3
                  id="invoice-products-title"
                  className="text-xs font-bold uppercase tracking-wider"
                >
                  Products
                </h3>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                  The invoice total is calculated from these lines.
                </p>
              </div>
              <button
                type="button"
                className="btn"
                disabled={products.length >= 100}
                onClick={() =>
                  setProducts((current) => [
                    ...current,
                    { id: nextProductId.current++, name: "", amount: "" },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add product
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {products.map((product, index) => (
                <div
                  key={product.id}
                  className="grid grid-cols-1 items-end gap-2 border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]"
                >
                  <label className="flex min-w-0 flex-col gap-1 text-[11px] text-[var(--ink-secondary)]">
                    Product name
                    <input
                      required
                      maxLength={200}
                      value={product.name}
                      onChange={(event) => updateProduct(index, "name", event.target.value)}
                      className="field w-full"
                      placeholder="Annual Service"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--ink-secondary)]">
                    Amount
                    <input
                      required
                      type="number"
                      min="0.01"
                      max="999999999999.99"
                      step="0.01"
                      value={product.amount}
                      onChange={(event) => updateProduct(index, "amount", event.target.value)}
                      className="field w-full"
                      placeholder="0.00"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={`Remove product ${index + 1}`}
                    disabled={products.length <= 1}
                    onClick={() => setProducts((current) => current.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end border-t border-[var(--border-hairline)] pt-2 text-xs">
              <span className="mr-2 text-[var(--ink-secondary)]">Invoice total</span>
              <strong>${total.toFixed(2)}</strong>
            </div>
          </section>

          {!apiToken && (
            <p className="border border-[var(--status-running-border)] bg-[var(--status-running-bg)] p-2 text-xs text-[var(--status-running-fg)]">
              Set the API token in the dashboard header before starting a review.
            </p>
          )}
          {errorMessage && (
            <p
              role="alert"
              className="border border-[var(--status-failed-border)] bg-[var(--status-failed-bg)] p-2 text-xs text-[var(--status-failed-fg)]"
            >
              {errorMessage}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
            <button type="button" onClick={onClose} className="btn" disabled={isSubmitting}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting || !apiToken}
              data-testid="start-invoice-review-submit"
            >
              {isSubmitting ? "Starting…" : "Start review"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
