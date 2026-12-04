// HTTP helper for AI providers. Kept free of Deno APIs so it can be unit tested with Node.

export class TimeoutError extends Error {}

export class ProviderError extends Error {
  status: number;
  constructor(status: number) {
    super(`Provider returned HTTP ${status}`);
    this.status = status;
  }
}

const TIMEOUT_MS = 45_000;

/**
 * POSTs and reads the whole JSON response under ONE deadline. The timer covers connecting,
 * the response headers AND reading the body, so a provider that stalls while streaming the
 * body still ends in a TimeoutError.
 */
export async function requestJson(
  url: string,
  init: RequestInit,
  timeoutMs: number = TIMEOUT_MS,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError("timeout"));
    }, timeoutMs);
  });
  const work = (async () => {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new ProviderError(res.status);
    return await res.json();
  })();
  // If the deadline wins, the aborted work rejects later: that rejection is expected.
  work.catch(() => {});
  try {
    return await Promise.race([work, deadline]);
  } catch (e) {
    if (e instanceof TimeoutError || e instanceof ProviderError) throw e;
    if ((e as Error).name === "AbortError") throw new TimeoutError("timeout");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
