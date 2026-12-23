export interface ClientErrorRecord {
  at: string;
  source: string;
  message: string;
  stack?: string;
  url?: string;
}

type Reporter = (record: ClientErrorRecord) => void;
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>;

const KEY = 'design.client-errors';
const LIMIT = 20;
let reporter: Reporter | undefined;
let installed = false;
const INSTALL_FLAG = '__designClientErrorReportingInstalled';

function read(): ClientErrorRecord[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    return Array.isArray(value) ? value.filter(item => item && typeof item.message === 'string').slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

function write(records: ClientErrorRecord[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(records.slice(0, LIMIT)));
  } catch {
    // A full or disabled session storage must never turn one error into two.
  }
}

function describe(value: unknown) {
  if (value instanceof Error) return { message: value.message, stack: value.stack };
  if (typeof value === 'string') return { message: value };
  try {
    return { message: JSON.stringify(value).slice(0, 2000) };
  } catch {
    return { message: String(value) };
  }
}

/** Keep a small per-tab ring so a crash dialog can explain what led to it. */
export function recordClientError(value: unknown, source = 'runtime'): ClientErrorRecord {
  const detail = describe(value);
  const record: ClientErrorRecord = {
    at: new Date().toISOString(),
    source,
    message: detail.message.slice(0, 2000) || '未知错误',
    stack: detail.stack?.slice(0, 6000),
    url: typeof location === 'undefined' ? undefined : location.href,
  };
  const records = [record, ...read()].slice(0, LIMIT);
  write(records);
  try {
    console.error('[client-error]', source, value);
  } catch {
    // Console may be unavailable in a hardened embedding.
  }
  try {
    reporter?.(record);
  } catch {
    // A telemetry adapter must not break the editor.
  }
  return record;
}

export function recentClientErrors(): ClientErrorRecord[] {
  return read();
}

/** Install once per tab; a future transport can plug in without touching the UI. */
export function setClientErrorReporter(next: Reporter | undefined) {
  reporter = next;
}

export function installClientErrorReporting() {
  if (installed || typeof window === 'undefined') return;
  // Shell and micro-app bundles each evaluate this module; only the first
  // bundle may attach global listeners or every error is reported twice.
  const state = window as unknown as Record<string, unknown>;
  if (state[INSTALL_FLAG]) { installed = true; return; }
  state[INSTALL_FLAG] = true;
  installed = true;
  window.addEventListener('error', event => {
    recordClientError(event.error || event.message || '脚本加载失败', 'window.error');
  });
  window.addEventListener('unhandledrejection', event => {
    recordClientError(event.reason || '未处理的异步错误', 'unhandledrejection');
  });
}

export function clientErrorDiagnostics(error?: unknown, componentStack?: string) {
  const detail = error === undefined ? undefined : describe(error);
  return JSON.stringify(
    {
      at: new Date().toISOString(),
      url: typeof location === 'undefined' ? undefined : location.href,
      userAgent: typeof navigator === 'undefined' ? undefined : navigator.userAgent,
      error: detail,
      componentStack,
      recent: recentClientErrors(),
    },
    null,
    2,
  );
}


/** Best-effort, anonymous transport with per-tab throttling and URL sanitization. */
export function createRemoteClientErrorReporter(endpoint: string, fetcher: Fetcher | undefined = typeof fetch === 'undefined' ? undefined : fetch): Reporter {
 let windowStart = 0, sent = 0;
 const seen = new Map<string, number>();
 return record => {
  if (!fetcher) return;
  const now = Date.now();
  if (now - windowStart >= 60_000) { windowStart = now; sent = 0; }
  if (sent >= 20) return;
  const key = record.source + '|' + record.message + '|' + (record.url || '');
  const last = seen.get(key);
  if (last !== undefined && now - last < 30_000) return;
  if (seen.size > 200) seen.clear();
  seen.set(key, now);
  sent++;
  let url = record.url;
  try {
   if (url && typeof location !== 'undefined') {
    const parsed = new URL(url, location.href);
    parsed.search = '';
    parsed.hash = '';
    url = parsed.toString();
   }
  } catch {
   url = undefined;
  }
  try {
   void fetcher(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...record, url, stack: record.stack?.slice(0, 8000) }),
    keepalive: true,
   }).catch(() => {});
  } catch {
   // Reporting must never create a second failure.
  }
 };
}
