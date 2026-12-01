import { auth } from "../firebase";
import { API_BASE_URL } from "../utils/constants";

const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);

async function request(path, { method = "GET", body, headers = {}, retries = 0, ...options } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    try {
      const response = await fetch(API_BASE_URL + path, {
        ...options,
        method,
        headers: { "Content-Type": "application/json", ...headers },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      const issue = new Error(data.error || "Request failed (" + response.status + ").");
      issue.status = response.status;
      if (attempt === retries || !TRANSIENT.has(response.status)) throw issue;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (attempt === retries || (error.status && !TRANSIENT.has(error.status))) {
        if (error.name === "AbortError") throw new Error("The service took too long to respond. Please retry.", { cause: error });
        if (error instanceof TypeError) throw new Error("Cannot reach the service. Check your connection and retry.", { cause: error });
        throw error;
      }
    } finally {
      window.clearTimeout(timeout);
      options.signal?.removeEventListener("abort", abort);
    }
    // Retry read-only/idempotent queries only, with a short backoff for cold starts.
    await new Promise((resolve) => window.setTimeout(resolve, 650 * (attempt + 1)));
  }
  throw new Error("The service is temporarily unavailable.");
}

export async function apiFetch(path, { method = "GET", headers = {}, ...options } = {}) {
  await auth.authStateReady?.();
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Your session is not ready. Sign in or refresh your session.");
  return request(path, {
    method, headers: { Authorization: "Bearer " + token, ...headers },
    retries: method === "GET" ? 1 : 0,
    ...options,
  });
}

export function publicApi(path, body) {
  // Only safe, read-only queries are called through this helper.
  return request(path, { method: "POST", body, retries: 1 });
}
