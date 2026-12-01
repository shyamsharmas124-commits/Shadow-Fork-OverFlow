import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Engine } from "@durable/engine";
import { serve } from "@hono/node-server";
import pg from "pg";
import { type CreateApiOptions, createApiApp, isLoopback } from "./api.js";

export interface StartServerOptions extends CreateApiOptions {
  port?: number;
}

export function startServer(options: StartServerOptions) {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 3000;
  const apiToken = options.apiToken ?? process.env.API_TOKEN;

  if (host !== "127.0.0.1") {
    console.warn(
      `[SECURITY WARNING] Binding API server to non-default host '${host}'. Ensure API is secured behind a trusted proxy or firewall.`,
    );
  }

  if (!isLoopback(host) && !apiToken) {
    throw new Error(
      `Refusing to start API server on non-loopback host '${host}' without API_TOKEN configured.`,
    );
  }

  const app = createApiApp({ ...options, host, apiToken });
  return serve({ fetch: app.fetch, port, hostname: host });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const databaseUrl =
    process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/durable";
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const engine = new Engine(pool);

  const workflowsModule = process.env.WORKFLOWS_MODULE?.trim();
  if (workflowsModule) {
    const resolved = path.isAbsolute(workflowsModule)
      ? pathToFileURL(workflowsModule).href
      : pathToFileURL(path.resolve(workflowsModule)).href;
    const mod = (await import(resolved)) as {
      registerWorkflows?: (e: Engine, p: pg.Pool) => Promise<void> | void;
      default?: (e: Engine, p: pg.Pool) => Promise<void> | void;
    };
    const register = mod.registerWorkflows ?? mod.default;
    if (typeof register !== "function") {
      throw new Error(
        `WORKFLOWS_MODULE '${workflowsModule}' must export a registerWorkflows(engine, pool) or default function.`,
      );
    }
    await register(engine, pool);
    console.log(
      `[API Server] Registered workflows from ${workflowsModule}: [${engine.getWorkflowTypes().join(", ")}]`,
    );
  }

  const rawPort = process.env.PORT ?? "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${rawPort}`);
  }
  const host = process.env.HOST || "127.0.0.1";
  const server = startServer({ engine, pool, port, host });
  console.log(`[API Server] Running on http://${host}:${port}`);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[API Server] Received ${signal}, shutting down...`);
    const forceTimer = setTimeout(() => {
      console.error("[API Server] Graceful shutdown timed out, forcing exit.");
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async (err) => {
      if (err) {
        console.error("[API Server] Error closing HTTP server:", err);
      }
      try {
        await pool.end();
      } catch (poolErr) {
        console.error("[API Server] Error closing database pool:", poolErr);
      }
      process.exit(err ? 1 : 0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}
