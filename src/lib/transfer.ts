// Progress tracking for uploads and downloads that move a file in several parts
// at once. Real byte counts arrive in bursts (a part is confirmed only once the
// server has stored it), so `estimate()` also uses the measured speed of
// finished parts to fill in the parts still in flight. That makes the bar move
// smoothly without ever running ahead of what is really done.

type Part = { bytes: number; received: number; startedAt: number };

/** Speed guess used until the first part finishes: about 250 KB/s per part (bytes per ms). */
const INITIAL_BYTES_PER_MS = 250;

export class TransferTracker {
  readonly total: number;
  /** When the server asked us to wait (rate limit), in performance.now() time. */
  pausedUntil = 0;
  private done = 0;
  private parts = new Map<number, Part>();
  /** Measured bytes per millisecond for one part (moving average). */
  private rate = 0;

  constructor(total: number, alreadyDone = 0) {
    this.total = total;
    this.done = alreadyDone;
  }

  /** A part starts (or restarts after a failed attempt). */
  begin(id: number, bytes: number) {
    this.parts.set(id, { bytes, received: 0, startedAt: performance.now() });
  }

  /** Real bytes received so far for a part (downloads stream these). */
  advance(id: number, received: number) {
    const part = this.parts.get(id);
    if (part) part.received = received;
  }

  /** A part is fully done. */
  complete(id: number) {
    const part = this.parts.get(id);
    if (!part) return;
    this.parts.delete(id);
    this.done += part.bytes;
    const measured = part.bytes / Math.max(performance.now() - part.startedAt, 1);
    this.rate = this.rate ? this.rate * 0.6 + measured * 0.4 : measured;
  }

  /** A part's attempt failed; it will begin again later. */
  drop(id: number) {
    this.parts.delete(id);
  }

  /** Counts bytes that won't be sent after all (a file that failed), so the bar shows what's left. */
  skip(bytes: number) {
    this.done = Math.min(this.total, this.done + bytes);
  }

  /** Bytes known to be done. */
  get confirmed() {
    return this.done;
  }

  /** Best estimate of bytes done right now, for a smooth progress bar. */
  estimate(now = performance.now()): number {
    let bytes = this.done;
    for (const part of this.parts.values()) {
      const elapsed = now - part.startedAt;
      // Never claim a part is finished before it is: cap guesses at 97% (50% before we know the speed).
      const guess = this.rate
        ? Math.min(part.bytes * 0.97, elapsed * this.rate)
        : Math.min(part.bytes * 0.5, elapsed * INITIAL_BYTES_PER_MS);
      bytes += Math.max(part.received, guess);
    }
    return Math.min(bytes, this.total);
  }
}

/** "8 s", "1 min 20 s", "about 12 min" */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const s = Math.max(1, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.floor(s / 60);
  if (minutes < 10) return `${minutes} min ${s % 60} s`;
  return `about ${Math.round(s / 60)} min`;
}

export function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Seconds to wait from a 429 response (Retry-After header, or { retryAfter } body). */
export async function readRetryAfter(response: Response): Promise<number> {
  const header = Number(response.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.ceil(header);
  try {
    const body = (await response.json()) as { retryAfter?: number };
    if (body.retryAfter && body.retryAfter > 0) return Math.ceil(body.retryAfter);
  } catch {
    // Not JSON.
  }
  return 5;
}

/** The `error` message from a JSON error response, or a generic sentence. */
export async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Not JSON.
  }
  return `Something went wrong (error ${response.status}). Please try again.`;
}

/** Runs `task` for every item with at most `limit` running at once. Stops all on the first error. */
export async function runPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  const queue = [...items];
  let failure: unknown = null;
  const worker = async () => {
    while (queue.length > 0 && failure === null) {
      const item = queue.shift() as T;
      try {
        await task(item);
      } catch (error) {
        failure ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failure !== null) throw failure;
}
