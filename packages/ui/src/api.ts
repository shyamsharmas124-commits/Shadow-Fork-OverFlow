import type {
  EffectDiffResponse,
  InvoiceReviewsResponse,
  RunDetail,
  RunsResponse,
  WorkersResponse,
} from "./types.js";

// Same-origin by default; override at build time with VITE_API_BASE for split deployments.
const API_BASE = (import.meta.env.VITE_API_BASE ?? "/api").replace(/\/+$/, "");

function authHeaders(apiToken?: string): Record<string, string> {
  return apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
}

function assertReadResponse(res: Response, resource: string): void {
  if (res.status === 401) {
    throw new Error("Unauthorized. Set or check the API token in the dashboard header.");
  }
  if (!res.ok) throw new Error(`Failed to fetch ${resource}: ${res.statusText}`);
}

export async function startWorkflowRun(
  workflowType: string,
  input: unknown,
  apiToken?: string,
): Promise<{ runId: string }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiToken) headers.Authorization = `Bearer ${apiToken}`;
  const res = await fetch(`${API_BASE}/runs`, {
    method: "POST",
    headers,
    body: JSON.stringify({ workflowType, input }),
  });
  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody.error || `Workflow start failed: ${res.statusText}`);
  }
  return res.json();
}

export async function getRuns(
  params?: {
    status?: string;
    mode?: string;
    limit?: number;
  },
  apiToken?: string,
): Promise<RunsResponse> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.mode) query.set("mode", params.mode);
  if (params?.limit) query.set("limit", String(params.limit));

  const qs = query.toString();
  const url = `${API_BASE}/runs${qs ? `?${qs}` : ""}`;
  const res = await fetch(url, { headers: authHeaders(apiToken) });
  assertReadResponse(res, "runs");
  return res.json();
}

export async function getInvoiceReviews(
  limit = 50,
  apiToken?: string,
): Promise<InvoiceReviewsResponse> {
  const res = await fetch(`${API_BASE}/invoice-reviews?limit=${limit}`, {
    headers: authHeaders(apiToken),
  });
  assertReadResponse(res, "invoice reviews");
  return res.json();
}

export async function getRun(id: string, apiToken?: string): Promise<RunDetail> {
  const res = await fetch(`${API_BASE}/runs/${id}`, { headers: authHeaders(apiToken) });
  assertReadResponse(res, `run ${id}`);
  return res.json();
}

export async function getEffects(id: string, apiToken?: string): Promise<EffectDiffResponse> {
  const res = await fetch(`${API_BASE}/runs/${id}/effects`, { headers: authHeaders(apiToken) });
  assertReadResponse(res, `effects for run ${id}`);
  return res.json();
}

export async function forkRun(
  runId: string,
  payload: {
    atSeq: number;
    edit: {
      input?: unknown;
      result?: unknown;
      mocks?: Array<{ stepName: string; occurrence?: number; result: unknown }>;
    };
  },
  apiToken?: string,
): Promise<{
  runId: string;
  forkRunId: string;
  parentRunId?: string;
  forkedFromSeq?: number;
  warnings?: string[];
}> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiToken) {
    headers.Authorization = `Bearer ${apiToken}`;
  }
  const res = await fetch(`${API_BASE}/runs/${runId}/fork`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Fork failed: ${res.statusText}`);
  }
  return res.json();
}

export async function submitApprovalApi(
  runId: string,
  approvalName: string,
  decision: "approve" | "reject",
  note?: string,
  apiToken?: string,
): Promise<{ success: boolean; eventSeq: number; decision: "approve" | "reject"; status: string }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiToken) {
    headers.Authorization = `Bearer ${apiToken}`;
  }
  const res = await fetch(
    `${API_BASE}/runs/${runId}/approvals/${encodeURIComponent(approvalName)}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ decision, note }),
    },
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Approval failed: ${res.statusText}`);
  }
  return res.json();
}

export async function getWorkersApi(apiToken?: string): Promise<WorkersResponse> {
  const res = await fetch(`${API_BASE}/workers`, { headers: authHeaders(apiToken) });
  assertReadResponse(res, "workers");
  return res.json();
}

export interface HealthResponse {
  status: string;
  dbLatencyMs: number;
  schemaVersion: string;
  leaseHolders60s: number;
}

export async function getHealthApi(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) {
    throw new Error(`Health check failed: ${res.statusText}`);
  }
  return res.json();
}
