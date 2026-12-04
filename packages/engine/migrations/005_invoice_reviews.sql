CREATE TABLE IF NOT EXISTS invoice_reviews (
  workflow_key   text PRIMARY KEY,
  invoice_number text NOT NULL,
  vendor         text NOT NULL,
  amount         numeric(14, 2) NOT NULL CHECK (amount > 0),
  risk_level     text NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
  status         text NOT NULL CHECK (status IN ('approved', 'rejected')),
  approval_note  text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoice_reviews_created_at_idx
  ON invoice_reviews (created_at DESC);
