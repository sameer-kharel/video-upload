// Browser side of an upload, shared by the single-file and the many-files screens:
// create the upload, send its parts (several at once), then mark it complete.
// An upload "session" remembers which parts are stored, so a retry carries on
// from where it stopped instead of starting again.
import type { FilePreview } from "@/lib/thumbnail";
import { readError, readRetryAfter, runPool, sleep, type TransferTracker } from "@/lib/transfer";

export type UploadSession = {
  videoId: string;
  chunkSize: number;
  totalChunks: number;
  workspaceId: string;
  /** Parts already stored. */
  done: Set<number>;
};

/** Parts sent at the same time. More parallel parts = faster on slow, far-away links. */
const PARALLEL_PARTS = 3;
/** Attempts per part for network/server errors. Waiting out a busy server doesn't count. */
const MAX_ATTEMPTS = 4;

/** Registers the file with the server, which answers how to split it. */
export async function createUploadSession(
  details: {
    file: File;
    title: string;
    description?: string;
    workspaceId: string;
    preview?: FilePreview | null;
  },
  signal: AbortSignal,
): Promise<UploadSession> {
  const response = await fetch("/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: details.title,
      description: details.description || undefined,
      fileName: details.file.name,
      mimeType: details.file.type,
      sizeBytes: details.file.size,
      workspaceId: details.workspaceId,
      thumbnail: details.preview?.thumbnail ?? undefined,
      durationSeconds: details.preview?.durationSeconds ?? undefined,
    }),
    signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  const created = (await response.json()) as { videoId: string; chunkSize: number; totalChunks: number };
  return { ...created, workspaceId: details.workspaceId, done: new Set() };
}

/** Bytes of the file already stored by this session. */
export function storedBytes(session: UploadSession, file: File): number {
  let bytes = 0;
  for (const index of session.done) bytes += Math.min(session.chunkSize, file.size - index * session.chunkSize);
  return bytes;
}

/**
 * Sends every part that isn't stored yet, a few at a time. If one part fails for
 * good, the others stop right away (parts already stored are kept for a retry).
 * `trackerOffset` keeps part ids unique when one tracker follows several files.
 */
export async function sendRemainingParts(
  session: UploadSession,
  file: File,
  tracker: TransferTracker,
  signal: AbortSignal,
  trackerOffset = 0,
): Promise<void> {
  const inner = new AbortController();
  const forward = () => inner.abort(signal.reason);
  if (signal.aborted) forward();
  signal.addEventListener("abort", forward, { once: true });
  try {
    const remaining = Array.from({ length: session.totalChunks }, (_, i) => i).filter((i) => !session.done.has(i));
    await runPool(remaining, PARALLEL_PARTS, async (index) => {
      const start = index * session.chunkSize;
      try {
        await sendPart(session, index, file.slice(start, start + session.chunkSize), tracker, inner.signal, trackerOffset);
      } catch (error) {
        if (!inner.signal.aborted) inner.abort("failed");
        throw error;
      }
    });
  } finally {
    signal.removeEventListener("abort", forward);
  }
}

/** Tells the server every part has arrived; the file becomes visible. */
export async function completeUploadSession(session: UploadSession, signal: AbortSignal): Promise<void> {
  const response = await fetch(`/api/uploads/${session.videoId}/complete`, { method: "POST", signal });
  if (!response.ok) throw new Error(await readError(response));
}

/** Sends one part, waiting out "server busy" answers and retrying network/server errors. */
async function sendPart(
  session: UploadSession,
  index: number,
  body: Blob,
  tracker: TransferTracker,
  signal: AbortSignal,
  trackerOffset: number,
) {
  const id = trackerOffset + index;
  let failures = 0;
  for (;;) {
    const wait = tracker.pausedUntil - performance.now();
    if (wait > 0) await sleep(wait, signal);

    tracker.begin(id, body.size);
    let response: Response | null = null;
    try {
      response = await fetch(`/api/uploads/${session.videoId}/chunks/${index}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body,
        signal,
      });
    } catch (error) {
      tracker.drop(id);
      if (signal.aborted) throw error;
    }

    if (response?.ok) {
      tracker.complete(id);
      session.done.add(index);
      return;
    }
    tracker.drop(id);

    if (response?.status === 429) {
      // The storage service asked us to slow down: every part waits, then carries on.
      const seconds = await readRetryAfter(response);
      tracker.pausedUntil = Math.max(tracker.pausedUntil, performance.now() + seconds * 1000);
      continue;
    }

    const retryable = !response || response.status >= 500 || response.status === 408;
    failures += 1;
    if (!retryable || failures >= MAX_ATTEMPTS) {
      throw new Error(response ? await readError(response) : "Lost the connection. Check your internet, then press Retry.");
    }
    await sleep(800 * 2 ** failures, signal);
  }
}
