import path from "node:path";
import { fileURLToPath } from "node:url";
import { Engine, Worker } from "@durable/engine";
import { createPoolFromEnv } from "./db.js";
import { startServer } from "./server.js";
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

  const rawPort = process.env.PORT ?? "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${rawPort}`);
  }
  const host = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
  const leaseDurationMs = positiveIntegerEnv("WORKER_LEASE_DURATION_MS", 30_000);
  const heartbeatIntervalMs = positiveIntegerEnv("WORKER_HEARTBEAT_INTERVAL_MS", 5_000);
  const pollIntervalMs = positiveIntegerEnv("WORKER_POLL_INTERVAL_MS", 1_000);
  const shutdownTimeoutMs = positiveIntegerEnv("WORKER_SHUTDOWN_TIMEOUT_MS", 25_000);
  if (heartbeatIntervalMs >= leaseDurationMs) {
    throw new Error("WORKER_HEARTBEAT_INTERVAL_MS must be shorter than WORKER_LEASE_DURATION_MS.");
  }

  const server = startServer({ engine, pool, port, host });
  const worker = new Worker(engine, {
    workerId: process.env.WORKER_ID?.trim() || undefined,
    pollIntervalMs,
    leaseDurationMs,
    heartbeatIntervalMs,
  });
  worker.start();
  console.log(
    `[API + Worker ${worker.workerId}] Running on http://${host}:${port} for ${engine.getWorkflowTypes().length} workflow type(s).`,
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[API + Worker] Received ${signal}; closing HTTP and draining work...`);
    const forceTimer = setTimeout(() => {
      console.error("[API + Worker] Graceful shutdown timed out; active leases will expire.");
      process.exit(1);
    }, shutdownTimeoutMs);
    forceTimer.unref();

    let exitCode = 0;
    await new Promise<void>((resolve) => {
      server.close((err) => {
        if (err) {
          console.error("[API + Worker] Error closing HTTP server:", err);
          exitCode = 1;
        }
        resolve();
      });
    });

    try {
      await worker.stop();
    } catch (err) {
      console.error("[API + Worker] Worker drain failed:", err);
      exitCode = 1;
    }
    try {
      await pool.end();
    } catch (err) {
      console.error("[API + Worker] Error closing database pool:", err);
      exitCode = 1;
    }
    clearTimeout(forceTimer);
    process.exitCode = exitCode;
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}
