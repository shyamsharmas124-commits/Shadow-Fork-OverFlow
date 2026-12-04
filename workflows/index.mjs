const approvalThreshold = Number(process.env.INVOICE_APPROVAL_THRESHOLD ?? "1000");

if (!Number.isFinite(approvalThreshold) || approvalThreshold <= 0) {
  throw new Error("INVOICE_APPROVAL_THRESHOLD must be a positive number");
}

function parseAmount(value, label) {
  const amountMatch = value.match(/^(?:\$\s*)?([\d,]+(?:\.\d{1,2})?)$/);
  const amount = amountMatch ? Number(amountMatch[1].replaceAll(",", "")) : Number.NaN;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999_999_999_999.99) {
    throw new Error(`${label} must be positive, fit the database range, and use up to two decimals`);
  }
  return Math.round(amount * 100) / 100;
}

function riskFor(amount) {
  return amount >= approvalThreshold ? "high" : amount >= approvalThreshold * 0.75 ? "medium" : "low";
}

function parseInvoice(rawText, approvalMode) {
  if (typeof rawText !== "string" || rawText.trim().length === 0) {
    throw new Error("invoiceRawText must be a non-empty string");
  }
  if (rawText.length > 100_000) {
    throw new Error("invoiceRawText must be no larger than 100 KB");
  }
  if (!["invoice", "per_product"].includes(approvalMode)) {
    throw new Error("approvalMode must be 'invoice' or 'per_product'");
  }

  const vendor = rawText.match(/^\s*Vendor\s*:\s*(.+)$/im)?.[1]?.trim();
  const invoiceNumber = rawText.match(/^\s*Invoice\s*(?:#|Number)\s*:\s*(.+)$/im)?.[1]?.trim();
  const totalText = rawText.match(/^\s*(?:Invoice\s+)?Total\s*:\s*(.+)$/im)?.[1]?.trim();

  if (!vendor) throw new Error("Invoice is missing a Vendor: line");
  if (!invoiceNumber) throw new Error("Invoice is missing an Invoice Number: line");
  if (!totalText) throw new Error("Invoice is missing a Total: line");

  const total = parseAmount(totalText, "Invoice total");
  const productLineCount = (rawText.match(/^\s*Product\s*:/gim) ?? []).length;
  const productLines = [...rawText.matchAll(/^\s*Product\s*:\s*([^|]+?)\s*\|\s*Amount\s*:\s*(.+?)\s*$/gim)];

  if (productLineCount !== productLines.length) {
    throw new Error("Each Product line must use: Product: Name | Amount: $0.00");
  }

  const items = productLines.map((match) => {
    const name = match[1]?.trim();
    const amountText = match[2]?.trim();
    if (!name || !amountText) throw new Error("Product name and amount are required");
    return { name, amount: parseAmount(amountText, `Amount for ${name}`) };
  });

  if (
    items.length > 0 &&
    Math.abs(items.reduce((sum, item) => sum + item.amount, 0) - total) > 0.01
  ) {
    throw new Error("For this starter format, Product amounts must add up to the invoice Total");
  }

  if (approvalMode === "per_product" && items.length === 0) {
    throw new Error("Per-product approval requires at least one Product line");
  }

  return { vendor, invoiceNumber, amount: total, items };
}

export function registerWorkflows(engine) {
  engine.register("invoice_review", async (ctx, input) => {
    const approvalMode = input?.approvalMode ?? "invoice";
    const invoice = await ctx.step(
      "parse-invoice",
      (value) => parseInvoice(value.invoiceRawText, value.approvalMode),
      { invoiceRawText: input?.invoiceRawText, approvalMode },
      { kind: "pure" },
    );

    const assessment = await ctx.step(
      "assess-invoice",
      ({ amount, items, mode }) => {
        if (mode === "invoice") {
          const riskLevel = riskFor(amount);
          return { mode, riskLevel, requiresApproval: amount >= approvalThreshold };
        }

        const assessedItems = items.map((item, index) => ({
          ...item,
          index,
          riskLevel: riskFor(item.amount),
          requiresApproval: item.amount >= approvalThreshold,
        }));
        const riskLevel = assessedItems.some((item) => item.riskLevel === "high")
          ? "high"
          : assessedItems.some((item) => item.riskLevel === "medium")
            ? "medium"
            : "low";
        return { mode, riskLevel, items: assessedItems };
      },
      { amount: invoice.amount, items: invoice.items, mode: approvalMode, threshold: approvalThreshold },
      { kind: "pure" },
    );

    let approval;
    let persistedItems;
    if (approvalMode === "invoice") {
      const decision = assessment.requiresApproval
        ? await ctx.waitForApproval("invoice-review", {
            invoice,
            riskLevel: assessment.riskLevel,
            threshold: approvalThreshold,
          })
        : { decision: "approve", note: "Automatically approved below configured threshold." };
      const status = decision.decision === "approve" ? "approved" : "rejected";
      approval = { mode: "invoice", decision: decision.decision, status, note: decision.note ?? null };
      persistedItems = invoice.items.map((item) => ({
        ...item,
        decision: decision.decision,
        status,
        note: decision.note ?? null,
      }));
    } else {
      const decisions = [];
      for (const item of assessment.items) {
        const decision = item.requiresApproval
          ? await ctx.waitForApproval(`invoice-product-${item.index + 1}`, {
              invoiceNumber: invoice.invoiceNumber,
              vendor: invoice.vendor,
              product: item.name,
              amount: item.amount,
              riskLevel: item.riskLevel,
              threshold: approvalThreshold,
            })
          : { decision: "approve", note: "Automatically approved below configured threshold." };
        decisions.push({
          name: item.name,
          amount: item.amount,
          riskLevel: item.riskLevel,
          decision: decision.decision,
          status: decision.decision === "approve" ? "approved" : "rejected",
          note: decision.note ?? null,
        });
      }

      const approvedCount = decisions.filter((item) => item.status === "approved").length;
      const status = approvedCount === decisions.length
        ? "approved"
        : approvedCount === 0
          ? "rejected"
          : "partially_approved";
      approval = { mode: "per_product", status, items: decisions };
      persistedItems = decisions;
    }

    const status = approval.status;
    const persistence = await ctx.step(
      "persist-invoice-review",
      async (record, stepCtx) => {
        const insertResult = await stepCtx.sql.query(
          `INSERT INTO invoice_reviews
             (workflow_key, invoice_number, vendor, amount, risk_level, status, approval_mode, items, approval_note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
           ON CONFLICT DO NOTHING
           RETURNING workflow_key`,
          [
            stepCtx.idempotencyKey,
            record.invoice.invoiceNumber,
            record.invoice.vendor,
            record.invoice.amount,
            record.riskLevel,
            record.status,
            record.approvalMode,
            JSON.stringify(record.items),
            record.approvalNote,
          ],
        );
        if (insertResult.rowCount > 0) {
          return { recorded: true, duplicate: false };
        }

        const existingResult = await stepCtx.sql.query(
          `SELECT status FROM invoice_reviews
           WHERE lower(btrim(vendor)) = lower(btrim($1))
             AND lower(btrim(invoice_number)) = lower(btrim($2))
           LIMIT 1`,
          [record.invoice.vendor, record.invoice.invoiceNumber],
        );
        const existing = existingResult.rows[0];
        return {
          recorded: false,
          duplicate: true,
          existingStatus: existing?.status ?? null,
        };
      },
      {
        invoice,
        riskLevel: assessment.riskLevel,
        status,
        approvalMode,
        items: persistedItems,
        approvalNote: approval.note ?? null,
      },
      { kind: "effectful-reversible" },
    );

    return {
      invoice,
      riskLevel: assessment.riskLevel,
      approval,
      duplicate: persistence.duplicate,
      persistence,
    };
  });
}
