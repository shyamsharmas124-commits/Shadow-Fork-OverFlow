import path from "node:path";
import { fileURLToPath } from "node:url";
import { Engine, Worker } from "@durable/engine";
import { createPoolFromEnv } from "./db.js";
import { registerConfiguredWorkflows } from "./workflows.js";

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const pool = createPoolFromEnv();
  const engine = new Engine(pool);
  await registerConfiguredWorkflows(engine, pool, { required: true });
  const shutdownTimeoutMs = positiveIntegerEnv("WORKER_SHUTDOWN_TIMEOUT_MS", 30_000);
  const leaseDurationMs = positiveIntegerEnv("WORKER_LEASE_DURATION_MS", 30_000);
  const heartbeatIntervalMs = positiveIntegerEnv("WORKER_HEARTBEAT_INTERVAL_MS", 5_000);
  if (heartbeatIntervalMs >= leaseDurationMs) {
    throw new Error("WORKER_HEARTBEAT_INTERVAL_MS must be shorter than WORKER_LEASE_DURATION_MS.");
  }

  const worker = new Worker(engine, {
    workerId: process.env.WORKER_ID?.trim() || undefined,
    pollIntervalMs: positiveIntegerEnv("WORKER_POLL_INTERVAL_MS", 1_000),
    leaseDurationMs,
    heartbeatIntervalMs,
  });
  worker.start();
  console.log(
    `[Worker ${worker.workerId}] Started for ${engine.getWorkflowTypes().length} workflow type(s).`,
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Worker ${worker.workerId}] Received ${signal}; draining current work...`);
    const forceTimer = setTimeout(() => {
      console.error(`[Worker ${worker.workerId}] Graceful shutdown timed out.`);
      process.exit(1);
    }, shutdownTimeoutMs);
    forceTimer.unref();
    try {
      await worker.stop();
      await pool.end();
      clearTimeout(forceTimer);
    } catch (err) {
      console.error(`[Worker ${worker.workerId}] Shutdown failed:`, err);
      process.exitCode = 1;
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}
