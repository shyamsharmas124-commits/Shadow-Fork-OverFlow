import { CheckCircle2, Info, XCircle } from "lucide-react";
import { useEffect, useRef } from "react";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  message: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  // One timer per toast, started once when the toast first appears
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    for (const t of toasts) {
      if (timers.current.has(t.id)) continue;
      const delay = t.type === "error" ? 8000 : 4000;
      timers.current.set(
        t.id,
        setTimeout(() => {
          timers.current.delete(t.id);
          dismissRef.current(t.id);
        }, delay),
      );
    }
    for (const [id, timer] of timers.current) {
      if (!toasts.some((t) => t.id === id)) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
    }
  }, [toasts]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) clearTimeout(timer);
      map.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <section
      data-testid="toast-container"
      aria-label="Notifications"
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm font-mono text-xs"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === "success" ? CheckCircle2 : toast.type === "error" ? XCircle : Info;

        const borderBg =
          toast.type === "success"
            ? "border-[var(--status-completed-border)] text-[var(--status-completed-fg)] bg-[var(--bg-panel)]"
            : toast.type === "error"
              ? "border-[var(--status-failed-border)] text-[var(--status-failed-fg)] bg-[var(--bg-panel)]"
              : "border-[var(--border-hairline)] text-[var(--ink-primary)] bg-[var(--bg-panel)]";

        return (
          <div
            key={toast.id}
            data-testid={`toast-${toast.id}`}
            className={`animate-toast-in p-2.5 border shadow-md flex items-center gap-2 ${borderBg}`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="flex-1 text-xs text-[var(--ink-primary)]">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="px-1.5 text-base leading-none hover:opacity-70 cursor-pointer"
            >
              &times;
            </button>
          </div>
        );
      })}
    </section>
  );
}
