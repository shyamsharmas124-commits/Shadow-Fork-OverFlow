CREATE UNIQUE INDEX IF NOT EXISTS invoice_reviews_vendor_invoice_unique_idx
  ON invoice_reviews (lower(btrim(vendor)), lower(btrim(invoice_number)));
