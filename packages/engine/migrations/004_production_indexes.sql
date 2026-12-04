-- Keep the inspector's newest-runs query efficient as the run history grows.
CREATE INDEX IF NOT EXISTS runs_created_at_id_idx ON runs (created_at DESC, id DESC);

-- Support lineage lookups without indexing the common non-fork case.
CREATE INDEX IF NOT EXISTS runs_parent_run_idx ON runs (parent_run_id)
  WHERE parent_run_id IS NOT NULL;
