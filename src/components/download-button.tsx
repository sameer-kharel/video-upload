"use client";

import { AlertCircle, CheckCircle2, Download, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { TransferProgress } from "@/components/transfer/transfer-progress";
import { useTransferProgress } from "@/components/transfer/use-transfer-progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fileKind } from "@/lib/file-types";
import { formatBytes } from "@/lib/format";
import { readError, readRetryAfter, runPool, sleep, TransferTracker } from "@/lib/transfer";
import { cn } from "@/lib/utils";

export type DownloadableFile = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkSize: number;
};

/** Parts fetched at the same time: each is a separate request, so they download in parallel. */
const PARALLEL_PARTS = 4;
const MAX_ATTEMPTS = 4;
/** Above this the file is too big to assemble in memory, so the browser downloads it directly. */
const IN_APP_LIMIT = 1024 * 1024 * 1024;

type Stage = "idle" | "downloading" | "done" | "failed";

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads the file in parallel byte ranges, reporting progress to `tracker`. */
async function fetchFile(file: DownloadableFile, tracker: TransferTracker, signal: AbortSignal): Promise<Blob> {
  const url = `/api/videos/${file.id}/download`;
  const partCount = Math.max(1, Math.ceil(file.sizeBytes / file.chunkSize));
  const parts: Uint8Array[][] = new Array(partCount);

  await runPool(
    Array.from({ length: partCount }, (_, i) => i),
    PARALLEL_PARTS,
    async (index) => {
      const start = index * file.chunkSize;
      const end = Math.min(file.sizeBytes, start + file.chunkSize) - 1;
      const length = end - start + 1;
      let failures = 0;
      for (;;) {
        const wait = tracker.pausedUntil - performance.now();
        if (wait > 0) await sleep(wait, signal);
        tracker.begin(index, length);
        try {
          // A distinct URL per part: browsers otherwise queue requests for the same URL
          // one behind the other (HTTP cache lock), which would undo the parallelism.
          const response = await fetch(`${url}?part=${index}`, {
            headers: { range: `bytes=${start}-${end}` },
            cache: "no-store",
            signal,
          });
          if (response.status === 429) {
            tracker.drop(index);
            const seconds = await readRetryAfter(response);
            tracker.pausedUntil = Math.max(tracker.pausedUntil, performance.now() + seconds * 1000);
            continue;
          }
          const whole = response.status === 200 && start === 0 && end === file.sizeBytes - 1;
          if ((response.status !== 206 && !whole) || !response.body) {
            const message = await readError(response);
            if (response.status < 500) throw Object.assign(new Error(message), { fatal: true });
            throw new Error(message);
          }
          const reader = response.body.getReader();
          const received: Uint8Array[] = [];
          let count = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            received.push(value);
            count += value.byteLength;
            tracker.advance(index, count);
          }
          if (count !== length) throw new Error("The download was interrupted.");
          parts[index] = received;
          tracker.complete(index);
          return;
        } catch (error) {
          tracker.drop(index);
          if (signal.aborted || (error as { fatal?: boolean }).fatal) throw error;
          failures += 1;
          if (failures >= MAX_ATTEMPTS) throw error;
          await sleep(700 * 2 ** failures, signal);
        }
      }
    },
  );

  return new Blob(parts.flat() as BlobPart[], { type: file.mimeType || "application/octet-stream" });
}

/**
 * Download with progress, speed and time left.
 * - "full": a big button that turns into a progress card (file page).
 * - "compact": a small button that fills up with the percentage (file cards).
 */
export function DownloadButton({
  file,
  variant = "full",
  className,
}: {
  file: DownloadableFile;
  variant?: "full" | "compact";
  className?: string;
}) {
  const [stage, setStage] = useState<Stage>("idle");
  const [tracker, setTracker] = useState<TransferTracker | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const view = useTransferProgress(tracker, stage === "downloading");

  async function start() {
    if (file.sizeBytes > IN_APP_LIMIT) {
      // Very large: let the browser's own download manager handle it (it can resume).
      const link = document.createElement("a");
      link.href = `/api/videos/${file.id}/download`;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const activeTracker = new TransferTracker(file.sizeBytes);
    setTracker(activeTracker);
    setError(null);
    setStage("downloading");
    try {
      const blob = await fetchFile(file, activeTracker, controller.signal);
      saveBlob(blob, file.fileName);
      setStage("done");
      if (variant === "compact") setTimeout(() => setStage((s) => (s === "done" ? "idle" : s)), 4000);
    } catch (caught) {
      if (controller.signal.aborted) {
        setStage("idle");
        return;
      }
      const message = caught instanceof Error ? caught.message : "The download failed.";
      setError(message);
      setStage("failed");
      if (variant === "compact") toast.error(`Couldn't download “${file.title}”. ${message}`);
    } finally {
      abortRef.current = null;
    }
  }

  const cancel = () => abortRef.current?.abort();

  if (variant === "compact") {
    const downloading = stage === "downloading";
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={downloading ? cancel : start}
        aria-label={downloading ? `Cancel download of ${file.title}` : `Download ${file.title}`}
        title={downloading ? "Cancel download" : undefined}
        className={cn("relative z-10 min-w-24 overflow-hidden rounded-full tabular-nums", className)}
      >
        {downloading ? (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 bg-primary/15 transition-[width] duration-150 ease-linear"
            style={{ width: `${view.percent}%` }}
          />
        ) : null}
        <span className="relative inline-flex items-center gap-1.5">
          {downloading ? (
            <>
              <X aria-hidden />
              {view.percent}%
            </>
          ) : stage === "done" ? (
            <>
              <CheckCircle2 aria-hidden className="text-emerald-600 dark:text-emerald-400" />
              Saved
            </>
          ) : (
            <>
              <Download aria-hidden />
              {stage === "failed" ? "Retry" : "Download"}
            </>
          )}
        </span>
      </Button>
    );
  }

  if (stage === "downloading" || stage === "done") {
    return (
      <div className={className}>
        <TransferProgress
          kind={fileKind(file.fileName, file.mimeType)}
          title={file.fileName}
          status={
            stage === "done"
              ? "Downloaded. Check your Downloads folder."
              : view.pausedFor > 0
                ? `The server is busy. Continuing in ${view.pausedFor} s…`
                : "Downloading…"
          }
          view={view}
          total={file.sizeBytes}
          done={stage === "done"}
        >
          {stage === "done" ? (
            <Button variant="outline" size="lg" className="h-10 px-5" onClick={start}>
              <Download aria-hidden />
              Download again
            </Button>
          ) : (
            <Button variant="outline" size="lg" className="h-10 px-5" onClick={cancel}>
              Cancel
            </Button>
          )}
        </TransferProgress>
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      {stage === "failed" && error ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        size="lg"
        className="bg-brand h-12 w-full gap-2 rounded-xl px-7 text-base text-white shadow-lg shadow-primary/25 hover:opacity-95"
        onClick={start}
      >
        <Download className="size-5" aria-hidden />
        {stage === "failed" ? "Try again" : `Download (${formatBytes(file.sizeBytes)})`}
      </Button>
    </div>
  );
}
