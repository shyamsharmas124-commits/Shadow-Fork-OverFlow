const fullFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

const dateFormatCache = new Map<string, string>();
const MAX_DATE_CACHE_ENTRIES = 500;

export function formatDate(val?: string | Date | null, options?: { timeOnly?: boolean }): string {
  if (!val) return "-";
  const timeOnly = Boolean(options?.timeOnly);
  if (typeof val === "string") {
    const cacheKey = `${timeOnly ? "t:" : "f:"}${val}`;
    const cached = dateFormatCache.get(cacheKey);
    if (cached !== undefined) return cached;
    try {
      const d = new Date(val);
      const formatted = Number.isNaN(d.getTime())
        ? "-"
        : timeOnly
          ? timeFormatter.format(d)
          : fullFormatter.format(d);
      if (dateFormatCache.size >= MAX_DATE_CACHE_ENTRIES) {
        dateFormatCache.clear();
      }
      dateFormatCache.set(cacheKey, formatted);
      return formatted;
    } catch {
      return "-";
    }
  }
  try {
    if (Number.isNaN(val.getTime())) return "-";
    return timeOnly ? timeFormatter.format(val) : fullFormatter.format(val);
  } catch {
    return "-";
  }
}

export function formatTimeAgo(val?: string | Date | null): string {
  if (!val) return "-";
  try {
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return "-";
    const ms = Date.now() - d.getTime();
    if (ms < 1000) return "just now";
    const sec = Math.floor(ms / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const days = Math.floor(hr / 24);
    return `${days}d ago`;
  } catch {
    return "-";
  }
}
