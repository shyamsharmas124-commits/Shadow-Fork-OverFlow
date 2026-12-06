import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Engine } from "@durable/engine";
import type { Pool } from "pg";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export async function registerConfiguredWorkflows(
  engine: Engine,
  pool: Pool,
  options: { required?: boolean } = {},
): Promise<string[]> {
  const workflowsModule = process.env.WORKFLOWS_MODULE?.trim();
  if (!workflowsModule) {
    if (options.required) {
      throw new Error("WORKFLOWS_MODULE must point to a module that registers workflows.");
    }
    return [];
  }

  const modulePath = path.isAbsolute(workflowsModule)
    ? workflowsModule
    : path.resolve(repositoryRoot, workflowsModule);
  const resolved = pathToFileURL(modulePath).href;
  const mod = (await import(resolved)) as {
    registerWorkflows?: (e: Engine, p: Pool) => Promise<void> | void;
    default?: (e: Engine, p: Pool) => Promise<void> | void;
  };
  const register = mod.registerWorkflows ?? mod.default;
  if (typeof register !== "function") {
    throw new Error(
      `WORKFLOWS_MODULE '${workflowsModule}' must export registerWorkflows(engine, pool) or a default function.`,
    );
  }

  await register(engine, pool);
  const workflowTypes = engine.getWorkflowTypes();
  if (workflowTypes.length === 0) {
    throw new Error(`WORKFLOWS_MODULE '${workflowsModule}' did not register any workflows.`);
  }
  console.log(`[Runtime] Registered workflows: [${workflowTypes.join(", ")}]`);
  return workflowTypes;
}
