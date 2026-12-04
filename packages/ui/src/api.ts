import type {
  EffectDiffResponse,
  InvoiceReviewsResponse,
  RunDetail,
  RunsResponse,
  WorkersResponse,
} from "./types.js";

// Same-origin by default; override at build time with VITE_API_BASE for split deployments.
const API_BASE = (import.meta.env.VITE_API_BASE ?? "/api").replace(/\/+$/, "");
const API_REQUEST_TIMEOUT_MS = 20_000;

export class ApiHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiHttpError";
  }
}

export function shouldRetryApiRequest(failureCount: number, error: unknown): boolean {
  if (failureCount >= 3) return false;
  if (error instanceof ApiHttpError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return (
    error instanceof TypeError ||
    error instanceof SyntaxError ||
    (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))
  );
}

export function apiRetryDelay(attemptIndex: number): number {
  return (attemptIndex + 1) * 1000;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  resource: string,
  assertResponse: (response: Response) => void,
  init?: RequestInit,
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    assertResponse(response);
    if (!response.headers.get("content-type")?.toLowerCase().includes("json")) {
      throw new ApiHttpError(`The API is still starting while loading ${resource}.`, 503);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeoutId);
  }
}

function authHeaders(apiToken?: string): Record<string, string> {
  return apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
}

function assertReadResponse(res: Response, resource: string): void {
  if (res.status === 401) {
    throw new ApiHttpError(
      "Unauthorized. Set or check the API token in the dashboard header.",
      401,
    );
  }
  if (!res.ok) {
    throw new ApiHttpError(
      `Failed to fetch ${resource}: ${res.statusText || res.status}`,
      res.status,
    );
  }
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
  return fetchJsonWithTimeout<RunsResponse>(url, "runs", (res) => assertReadResponse(res, "runs"), {
    headers: authHeaders(apiToken),
  });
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
  return fetchJsonWithTimeout<HealthResponse>(`${API_BASE}/health`, "health", (res) => {
    if (!res.ok) {
      throw new ApiHttpError(`Health check failed: ${res.statusText || res.status}`, res.status);
    }
  });
}
