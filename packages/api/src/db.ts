import pg from "pg";

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

/** Uses DATABASE_URL when supplied, otherwise the standard PG* environment variables. */
export function createPoolFromEnv(): pg.Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  const pool = new pg.Pool({
    ...(connectionString ? { connectionString } : {}),
    max: positiveIntegerEnv("PGPOOL_MAX", 10),
    connectionTimeoutMillis: positiveIntegerEnv("PGCONNECT_TIMEOUT_MS", 5_000),
    idleTimeoutMillis: positiveIntegerEnv("PGIDLE_TIMEOUT_MS", 30_000),
  });
  pool.on("error", (err) => {
    console.error("[PostgreSQL] Idle connection error:", err);
  });
  return pool;
}
