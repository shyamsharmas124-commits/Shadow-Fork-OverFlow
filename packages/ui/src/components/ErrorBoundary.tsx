import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Changing this value resets the boundary (e.g. the selected run id). */
  resetKey?: string | null;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ui] render error", error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        data-testid="error-boundary"
        className="mx-auto max-w-lg mt-16 p-6 border border-[var(--status-failed-border)] bg-[var(--status-failed-bg)] text-[var(--status-failed-fg)] flex flex-col gap-3"
      >
        <div className="flex items-center gap-2 font-bold">
          <AlertTriangle className="w-4 h-4" /> Something went wrong rendering this view
        </div>
        <p className="text-xs opacity-90 break-words">{this.state.error.message}</p>
        <div>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="btn btn-secondary"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Try again
          </button>
        </div>
      </div>
    );
  }
}
