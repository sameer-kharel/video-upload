"use client";

import { AlertCircle, CheckCircle2, FileVideo, UploadCloud, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  getExtension,
  titleFromFileName,
  validateVideoFile,
  VIDEO_ACCEPT,
  VIDEO_FORMATS_LABEL,
} from "@/lib/video-types";

type UploadSession = { videoId: string; chunkSize: number; totalChunks: number; nextIndex: number };
type Stage = "editing" | "uploading" | "failed" | "done";
type UploadProgress = { sentBytes: number; chunksDone: number; totalChunks: number };

const NO_PROGRESS: UploadProgress = { sentBytes: 0, chunksDone: 0, totalChunks: 0 };
/** Attempts per chunk for network/server errors. Rate-limit waits don't count. */
const MAX_ATTEMPTS = 3;

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Not JSON.
  }
  if (response.status === 413) return "That piece was too large for the server.";
  return `The server answered with an error (${response.status}). Please try again.`;
}

async function readRetryAfter(response: Response): Promise<number> {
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

export function UploadForm({ maxUploadBytes, maxUploadMb }: { maxUploadBytes: number; maxUploadMb: number }) {
  const router = useRouter();
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [titleEdited, setTitleEdited] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [stage, setStage] = useState<Stage>("editing");
  const [progress, setProgress] = useState<UploadProgress>(NO_PROGRESS);
  const [waitLeft, setWaitLeft] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [doneVideoId, setDoneVideoId] = useState<string | null>(null);
  const sessionRef = useRef<UploadSession | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const uploading = stage === "uploading";
  const locked = uploading || stage === "failed"; // details are saved once the upload starts

  // Ask before closing the tab mid-upload.
  useEffect(() => {
    if (!uploading) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [uploading]);

  function chooseFile(next: File | undefined) {
    if (!next) return;
    const problem = validateVideoFile(next, maxUploadBytes);
    setFileError(problem);
    if (problem) return;
    setFile(next);
    sessionRef.current = null;
    setStage("editing");
    setProgress(NO_PROGRESS);
    setFailure(null);
    if (!titleEdited) {
      setTitle(titleFromFileName(next.name));
      setTitleError(null);
    }
  }

  function startOver(keepFile: boolean) {
    sessionRef.current = null;
    setStage("editing");
    setProgress(NO_PROGRESS);
    setFailure(null);
    setDoneVideoId(null);
    if (!keepFile) {
      setFile(null);
      setFileError(null);
      setTitle("");
      setTitleEdited(false);
      setTitleError(null);
      setDescription("");
    }
  }

  async function waitWithCountdown(seconds: number, signal: AbortSignal) {
    for (let left = seconds; left > 0; left--) {
      setWaitLeft(left);
      await sleep(1000, signal);
    }
    setWaitLeft(null);
  }

  /** Sends one piece, waiting out Telegram rate limits and retrying network/server errors. */
  async function sendChunk(videoId: string, index: number, body: Blob, signal: AbortSignal) {
    let failures = 0;
    for (;;) {
      let response: Response | null = null;
      try {
        response = await fetch(`/api/uploads/${videoId}/chunks/${index}`, {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body,
          signal,
        });
      } catch (error) {
        if (signal.aborted) throw error;
      }
      if (response?.ok) return;

      if (response?.status === 429) {
        await waitWithCountdown(await readRetryAfter(response), signal);
        continue;
      }

      const retryable = !response || response.status >= 500 || response.status === 408;
      failures += 1;
      if (!retryable || failures >= MAX_ATTEMPTS) {
        throw new Error(
          response ? await readError(response) : "Lost the connection to the server. Check your internet, then retry.",
        );
      }
      await sleep(1000 * 2 ** failures, signal); // 2 s, then 4 s
    }
  }

  async function runUpload(currentFile: File, currentTitle: string) {
    const controller = new AbortController();
    abortRef.current = controller;
    setStage("uploading");
    setFailure(null);
    try {
      let session = sessionRef.current;
      if (!session) {
        const response = await fetch("/api/uploads", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: currentTitle,
            description: description.trim() || undefined,
            fileName: currentFile.name,
            mimeType: currentFile.type,
            sizeBytes: currentFile.size,
          }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(await readError(response));
        const created = (await response.json()) as Omit<UploadSession, "nextIndex">;
        session = { ...created, nextIndex: 0 };
        sessionRef.current = session;
      }

      setProgress({
        sentBytes: Math.min(session.nextIndex * session.chunkSize, currentFile.size),
        chunksDone: session.nextIndex,
        totalChunks: session.totalChunks,
      });

      for (let index = session.nextIndex; index < session.totalChunks; index++) {
        const start = index * session.chunkSize;
        const end = Math.min(start + session.chunkSize, currentFile.size);
        await sendChunk(session.videoId, index, currentFile.slice(start, end), controller.signal);
        session.nextIndex = index + 1;
        setProgress({ sentBytes: end, chunksDone: index + 1, totalChunks: session.totalChunks });
      }

      const response = await fetch(`/api/uploads/${session.videoId}/complete`, {
        method: "POST",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(await readError(response));

      setDoneVideoId(session.videoId);
      setStage("done");
      router.refresh(); // so the video list is fresh when you go back
    } catch (error) {
      if (controller.signal.aborted) {
        startOver(true);
        toast("Upload cancelled.");
        return;
      }
      setFailure(error instanceof Error ? error.message : "The upload stopped unexpectedly.");
      setStage("failed");
    } finally {
      setWaitLeft(null);
      abortRef.current = null;
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setFileError("Choose a video to upload.");
      return;
    }
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError("Add a title so people know what this is.");
      return;
    }
    void runUpload(file, trimmed);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (!locked) chooseFile(event.dataTransfer.files[0]);
  }

  if (stage === "done" && doneVideoId) {
    return (
      <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-7" aria-hidden />
        </span>
        <h2 className="mt-4 text-xl font-semibold">Upload complete</h2>
        <p className="mt-1 max-w-sm text-pretty text-muted-foreground">
          “{title.trim()}” is ready. Everyone who&apos;s signed in can download it now.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href={`/videos/${doneVideoId}`} className={cn(buttonVariants({ size: "lg" }), "h-10 px-5")}>
            View video
          </Link>
          <Button variant="outline" size="lg" className="h-10 px-5" onClick={() => startOver(false)}>
            Upload another
          </Button>
        </div>
      </div>
    );
  }

  const percent = file && progress.totalChunks > 0 ? Math.floor((progress.sentBytes / file.size) * 100) : 0;
  const statusText =
    waitLeft !== null
      ? `Telegram is rate-limiting. Resuming in ${waitLeft} s…`
      : stage === "failed"
        ? "Upload paused"
        : progress.totalChunks > 0 && progress.chunksDone === progress.totalChunks
          ? "Finishing up…"
          : progress.totalChunks > 0
            ? `Uploading piece ${progress.chunksDone + 1} of ${progress.totalChunks}…`
            : "Starting…";

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {file ? (
        <div className="flex items-center gap-3 rounded-xl border bg-muted/30 p-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <FileVideo className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{file.name}</p>
            <p className="text-sm text-muted-foreground">
              {formatBytes(file.size)} · {getExtension(file.name).toUpperCase()}
            </p>
          </div>
          {!locked ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)}>
              <X aria-hidden />
              Change
            </Button>
          ) : null}
        </div>
      ) : (
        <label
          htmlFor={inputId}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={onDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors hover:border-primary/60 hover:bg-primary/5 has-[input:focus-visible]:border-primary has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
            dragging && "border-primary bg-primary/5",
            fileError && "border-destructive/60",
          )}
        >
          <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
            <UploadCloud className="size-6" aria-hidden />
          </span>
          <span className="font-medium">
            Drag a video here, or <span className="text-primary underline underline-offset-4">choose a file</span>
          </span>
          <span id={`${inputId}-help`} className="text-sm text-muted-foreground">
            {VIDEO_FORMATS_LABEL} · up to {maxUploadMb} MB
          </span>
          <input
            id={inputId}
            type="file"
            accept={VIDEO_ACCEPT}
            className="sr-only"
            aria-describedby={fileError ? `${inputId}-error` : `${inputId}-help`}
            onChange={(event) => {
              chooseFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      )}
      {fileError ? (
        <p id={`${inputId}-error`} role="alert" className="-mt-3 text-sm text-destructive">
          {fileError}
        </p>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          value={title}
          maxLength={120}
          disabled={locked}
          className="h-10"
          placeholder="e.g. Saturday match highlights"
          aria-invalid={titleError ? true : undefined}
          aria-describedby="title-note"
          onChange={(event) => {
            setTitle(event.target.value);
            setTitleEdited(true);
            setTitleError(null);
          }}
        />
        <p id="title-note" className={cn("text-xs", titleError ? "text-sm text-destructive" : "text-muted-foreground")}>
          {titleError ?? `${title.length}/120`}
        </p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="description">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="description"
          rows={4}
          maxLength={2000}
          disabled={locked}
          value={description}
          placeholder="What's in this video?"
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>

      {locked && progress.totalChunks > 0 ? (
        <div className="space-y-3 rounded-xl border p-4">
          <div className="flex items-center justify-between gap-4 text-sm">
            <span aria-live="polite" className="font-medium">
              {statusText}
            </span>
            <span className="text-muted-foreground tabular-nums">{percent}%</span>
          </div>
          <Progress value={percent} aria-label="Upload progress" className="[&_[data-slot=progress-track]]:h-2" />
          <div className="flex justify-between gap-4 text-xs text-muted-foreground tabular-nums">
            <span>
              {formatBytes(progress.sentBytes)} of {file ? formatBytes(file.size) : "?"}
            </span>
            <span>
              {progress.chunksDone} of {progress.totalChunks} pieces stored
            </span>
          </div>
        </div>
      ) : null}

      {stage === "failed" && failure ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>The upload stopped</AlertTitle>
          <AlertDescription>{failure} Pieces already stored are kept, so Retry carries on from here.</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {uploading ? (
          <>
            <Button type="button" variant="outline" size="lg" className="h-10 px-5" onClick={() => abortRef.current?.abort()}>
              Cancel upload
            </Button>
            <span className="text-sm text-muted-foreground">Keep this tab open until it finishes.</span>
          </>
        ) : stage === "failed" && file ? (
          <>
            <Button type="button" size="lg" className="h-10 px-5" onClick={() => void runUpload(file, title.trim())}>
              Retry
            </Button>
            <Button type="button" variant="ghost" size="lg" className="h-10" onClick={() => startOver(true)}>
              Start over
            </Button>
          </>
        ) : (
          <Button type="submit" size="lg" className="h-10 px-5" disabled={!file}>
            <UploadCloud aria-hidden />
            Upload video
          </Button>
        )}
      </div>
    </form>
  );
}
