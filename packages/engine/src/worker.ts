import { randomUUID } from "node:crypto";
import { type Clock, SystemClock } from "./clock.js";
import type { Engine } from "./engine.js";
import { FencingError } from "./errors.js";
import { claimTask, completeTask } from "./leasing.js";

export interface WorkerOptions {
  workerId?: string;
  leaseDurationMs?: number;
  heartbeatIntervalMs?: number;
  pollIntervalMs?: number;
  clock?: Clock;
  reapErrorThrottleMs?: number;
  onReapError?: (err: unknown) => void;
  tickErrorThrottleMs?: number;
  onTickError?: (err: unknown) => void;
  /** Test-only hook: invoked before StepCompleted is committed. Gated by NODE_ENV === 'test'. */
  __testHookBeforeStepCommit?: (stepName: string, attempt: number) => Promise<void> | void;
}

export class Worker {
  public readonly workerId: string;
  public readonly leaseDurationMs: number;
  public readonly heartbeatIntervalMs: number;
  public readonly pollIntervalMs: number;
  public readonly clock: Clock;
  private readonly options: WorkerOptions;
  private lastReapErrorLoggedAt = 0;
  private readonly reapErrorThrottleMs: number;
  private lastTickErrorLoggedAt = 0;
  private readonly tickErrorThrottleMs: number;

  public lastFencingError?: FencingError;

  private running = false;
  private killed = false;
  private loopPromise?: Promise<void>;
  private heartbeatTimers = new Set<NodeJS.Timeout>();

  constructor(
    private readonly engine: Engine,
    options: WorkerOptions = {},
  ) {
    this.options = options;
    this.workerId = options.workerId ?? `worker-${randomUUID().slice(0, 8)}`;
    this.leaseDurationMs = options.leaseDurationMs ?? 5000;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 1000;
    this.pollIntervalMs = options.pollIntervalMs ?? 50;
    this.clock = options.clock ?? engine.getClock() ?? new SystemClock();
    this.reapErrorThrottleMs = options.reapErrorThrottleMs ?? 5000;
    this.tickErrorThrottleMs = options.tickErrorThrottleMs ?? 5000;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isKilled(): boolean {
    return this.killed;
  }

  /**
   * Executes a single claim-and-execute cycle.
   * Returns true if a task was claimed and processed, false if no task was available.
   */
  async tick(): Promise<boolean> {
    if (this.killed) return false;
    const types = this.engine.getWorkflowTypes();
    // Autonomous recovery: reap expired tasks for registered workflows so stalled tasks are recovered by workers
    try {
      await this.engine.reap(this.clock.now(), types.length > 0 ? types : undefined);
    } catch (err) {
      const nowMs = this.clock.now().getTime();
      if (nowMs - this.lastReapErrorLoggedAt >= this.reapErrorThrottleMs) {
        this.lastReapErrorLoggedAt = nowMs;
        console.error(`[Worker ${this.workerId}] Error during autonomous task reaping:`, err);
        this.options.onReapError?.(err);
      }
    }

    const task = await claimTask(
      this.engine.getPool(),
      this.workerId,
      this.leaseDurationMs,
      types.length > 0 ? types : undefined,
      this.clock.now(),
    );
    if (!task) return false;

    // Check if run is already finished
    const { rows: runRows } = await this.engine
      .getPool()
      .query<{ status: string }>(`SELECT status FROM runs WHERE id = $1`, [task.run_id]);
    if (runRows[0]?.status === "completed" || runRows[0]?.status === "failed") {
      await completeTask(this.engine.getPool(), task.id, this.workerId).catch(() => {});
      return true;
    }

    try {
      await this.engine.execute(task.run_id, {
        workerId: this.workerId,
        activeTask: task,
        leaseDurationMs: this.leaseDurationMs,
        heartbeatIntervalMs: this.heartbeatIntervalMs,
        clock: this.clock,
        registerHeartbeat: (timer) => this.heartbeatTimers.add(timer),
        unregisterHeartbeat: (timer) => this.heartbeatTimers.delete(timer),
        __testHookBeforeStepCommit:
          process.env.NODE_ENV === "test" ? this.options.__testHookBeforeStepCommit : undefined,
      });

      return true;
    } catch (e) {
      if (e instanceof FencingError) {
        this.lastFencingError = e;
        // Lost lease to another worker, safely ignored
        return true;
      }
      throw e;
    }
  }

  /**
   * Starts background polling loop.
   */
  start(): void {
    if (this.running || this.killed) return;
    this.running = true;
    this.loopPromise = (async () => {
      while (this.running) {
        try {
          const didWork = await this.tick();
          if (!didWork && this.running) {
            await new Promise((resolve) => setTimeout(resolve, this.pollIntervalMs));
          }
        } catch (err) {
          const nowMs = Date.now();
          if (nowMs - this.lastTickErrorLoggedAt >= this.tickErrorThrottleMs) {
            this.lastTickErrorLoggedAt = nowMs;
            console.error(`[Worker ${this.workerId}] tick error:`, err);
            this.options.onTickError?.(err);
          }
          if (!this.running) break;
          await new Promise((resolve) => setTimeout(resolve, this.pollIntervalMs));
        }
      }
    })();
  }

  /**
   * Graceful stop: signals running loop to exit and waits for it.
   */
  async stop(): Promise<void> {
    this.running = false;
    // Keep heartbeats alive while the active tick drains so a graceful deployment does
    // not let another worker steal a lease from work that is about to commit.
    await this.loopPromise;
    for (const timer of this.heartbeatTimers) {
      clearInterval(timer);
    }
    this.heartbeatTimers.clear();
  }

  /**
   * Abrupt kill: stops the worker immediately, clears in-flight heartbeat timers,
   * without updating database tasks, simulating process crash / SIGKILL.
   */
  kill(): void {
    this.killed = true;
    this.running = false;
    for (const timer of this.heartbeatTimers) {
      clearInterval(timer);
    }
    this.heartbeatTimers.clear();
  }
}
