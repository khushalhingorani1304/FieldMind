/**
 * Returns the backend base URL at runtime.
 *
 * - Production (any non-localhost domain): empty string → relative URLs
 *   (Nginx proxies /api/* to the backend)
 * - Development (localhost / 127.0.0.1): http://localhost:8000
 */
export function getBackendUrl(): string {
  if (typeof window === "undefined") {
    // SSR — not relevant for client fetches, but return something safe
    return process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  }
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") {
    return process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  }
  // Production: use relative URLs (same origin)
  return "";
}
