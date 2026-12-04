ALTER TABLE invoice_reviews
  ADD COLUMN IF NOT EXISTS approval_mode text NOT NULL DEFAULT 'invoice',
  ADD COLUMN IF NOT EXISTS items jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE invoice_reviews
  DROP CONSTRAINT IF EXISTS invoice_reviews_status_check;

ALTER TABLE invoice_reviews
  ADD CONSTRAINT invoice_reviews_status_check
  CHECK (status IN ('approved', 'rejected', 'partially_approved'));

ALTER TABLE invoice_reviews
  ADD CONSTRAINT invoice_reviews_approval_mode_check
  CHECK (approval_mode IN ('invoice', 'per_product'));

ALTER TABLE invoice_reviews
  ADD CONSTRAINT invoice_reviews_items_array_check
  CHECK (jsonb_typeof(items) = 'array');
