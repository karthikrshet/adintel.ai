export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  onRetry?: (attempt: number, error: unknown) => void;
}

/**
 * Retries a transient-failure-prone async operation with exponential
 * backoff (base * 2^attempt, capped, plus jitter to avoid thundering-herd
 * retries against the same rate-limited API). Used around every Meta
 * Graph API call in the sync pipeline — ad platform APIs throttle
 * aggressively and a single 429 shouldn't fail an entire sync job.
 */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 400;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      opts.onRetry?.(attempt, err);
      if (attempt < attempts) {
        const jitter = Math.random() * 150;
        const delay = Math.min(baseDelayMs * 2 ** (attempt - 1), 4000) + jitter;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError;
}
