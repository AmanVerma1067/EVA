/**
 * Local-only enforcement: EVA only serves loopback clients.
 * Host check defeats DNS rebinding; Origin check defeats cross-site requests.
 */
import type { IncomingMessage } from 'node:http';

export const LOOPBACK_HOST = '127.0.0.1';

const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for localhost / 127.0.0.1 / [::1] with an optional port. */
export function isLoopbackHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  const m = /^(\[[^\]]+\]|[^:]+)(?::\d+)?$/.exec(hostHeader.trim().toLowerCase());
  return !!m && LOOPBACK_NAMES.has(m[1]);
}

/** True when the Origin header is a loopback http(s) origin. */
export function isLoopbackOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && LOOPBACK_NAMES.has(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Returns a rejection reason, or null if the request is allowed.
 * Host must always be loopback; Origin, when present, must be loopback
 * for state-changing methods and WebSocket upgrades (`strictOrigin`).
 */
export function checkLoopbackRequest(req: IncomingMessage, strictOrigin: boolean): string | null {
  if (!isLoopbackHost(req.headers.host)) return 'Forbidden: non-loopback Host';
  const origin = req.headers.origin;
  if (strictOrigin && origin !== undefined && !isLoopbackOrigin(origin)) return 'Forbidden: non-loopback Origin';
  return null;
}

/** Config guard: EVA refuses to bind anything but loopback. */
export function assertLoopbackBind(host: string): string {
  if (!LOOPBACK_NAMES.has(host.toLowerCase())) {
    throw new Error(`EVA is local-only: refusing to bind to non-loopback host '${host}'`);
  }
  return host;
}
