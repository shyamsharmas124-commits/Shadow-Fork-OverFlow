export interface RunSummary {
  id: string;
  workflowType: string;
  status: "running" | "completed" | "failed";
  mode: "live" | "shadow";
  input: unknown;
  parentRunId: string | null;
  forkedFromSeq: number | null;
  forkEdit: unknown;
  timing: {
    createdAt: string;
    startedAt: string;
    completedAt: string | null;
    durationMs: number | null;
  };
}

export interface RunsResponse {
  runs: RunSummary[];
  total: number;
}

export interface InvoiceReviewItem {
  name: string;
  amount: number | string;
  riskLevel: "low" | "medium" | "high";
  decision: "approve" | "reject";
  status: "approved" | "rejected";
  note: string | null;
}

export interface InvoiceReview {
  runId: string;
  invoiceNumber: string;
  vendor: string;
  amount: number | string;
  riskLevel: "low" | "medium" | "high";
  status: "approved" | "rejected" | "partially_approved";
  approvalMode: "invoice" | "per_product";
  items: InvoiceReviewItem[];
  approvalNote: string | null;
  createdAt: string;
}

export interface InvoiceReviewsResponse {
  reviews: InvoiceReview[];
  total: number;
}

export interface RunEvent {
  seq: number;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface RunTask {
  id: string;
  runId: string;
  stepKey: string;
  attempt: number;
  status: string;
  runAt: string;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  lastHeartbeatAt: string | null;
}

export interface RunDetail {
  id: string;
  workflowType: string;
  status: string;
  mode: string;
  input: unknown;
  parentRunId: string | null;
  forkedFromSeq: number | null;
  forkEdit: unknown;
  timing: {
    createdAt: string;
    startedAt: string;
    completedAt: string | null;
    durationMs: number | null;
  };
  events: RunEvent[];
  tasks: RunTask[];
}

export interface EffectDiffItem {
  stepName: string;
  occurrence: number;
  reusedFromParent: boolean;
  inputChangedFromParent: boolean;
  status: "reused" | "modified" | "added" | "live" | "only-in-parent" | "failed-in-parent";
  parent: {
    seq?: number;
    input?: unknown;
    result?: unknown;
    error?: string;
    failed?: boolean;
    effects: Array<{
      kind: string;
      request: unknown;
      wouldHaveResult?: unknown;
      resultSource?: string;
    }>;
  } | null;
  shadow: {
    seq?: number;
    input?: unknown;
    result?: unknown;
    error?: string;
    failed?: boolean;
    effects: Array<{
      kind: string;
      request: unknown;
      wouldHaveResult?: unknown;
      resultSource?: string;
      reusedFromParent?: boolean;
      inputChangedFromParent?: boolean;
    }>;
  } | null;
}

export interface EffectDiffResponse {
  runId: string;
  isFork: boolean;
  parentRunId: string | null;
  forkedFromSeq: number | null;
  mode: string;
  steps: EffectDiffItem[];
}

export interface WorkerInfo {
  workerId: string;
  status: "active" | "idle" | "stale";
  activeTasksCount: number;
  totalTasksCount: number;
  lastHeartbeatAt: string | null;
  leaseExpiresAt: string | null;
  currentTasks: Array<{
    id: string;
    runId: string;
    stepKey: string;
    attempt: number;
    status: string;
    leaseExpiresAt: string | null;
    lastHeartbeatAt: string | null;
    workflowType: string;
  }>;
}

export interface ActiveLeaseInfo {
  id: string;
  runId: string;
  stepKey: string;
  attempt: number;
  status: string;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  lastHeartbeatAt: string | null;
  workflowType: string;
}

export interface WorkersResponse {
  workers: WorkerInfo[];
  activeLeases: ActiveLeaseInfo[];
  totalWorkers: number;
  totalActiveLeases: number;
}
