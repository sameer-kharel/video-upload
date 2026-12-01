"use client";

import { AlertCircle, CheckCircle2, Lock, UploadCloud, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { FileIcon } from "@/components/file-icon";
import { TransferProgress } from "@/components/transfer/transfer-progress";
import { useTransferProgress } from "@/components/transfer/use-transfer-progress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fileKind, FILE_TYPES_LABEL, formatLabel, titleFromFileName, validateFile } from "@/lib/file-types";
import { formatBytes } from "@/lib/format";
import { readError, readRetryAfter, runPool, sleep, TransferTracker } from "@/lib/transfer";
import { cn } from "@/lib/utils";

export type UploadWorkspace = { id: string; name: string; isPersonal: boolean; memberCount: number };

type UploadSession = {
  videoId: string;
  chunkSize: number;
  totalChunks: number;
  workspaceId: string;
  done: Set<number>;
};
type Stage = "editing" | "uploading" | "finishing" | "failed" | "done";

/** Parts sent at the same time. More parallel parts = faster on slow, far-away links. */
const PARALLEL_PARTS = 3;
/** Attempts per part for network/server errors. Waiting out a busy server doesn't count. */
const MAX_ATTEMPTS = 4;

function audience(workspace: UploadWorkspace | undefined): string {
  if (!workspace) return "";
  if (workspace.isPersonal) return "Only you will see it.";
  return workspace.memberCount === 1
    ? `Only you are in ${workspace.name} so far. Invite people from its Members page.`
    : `All ${workspace.memberCount} members of ${workspace.name} will see it.`;
}

export function UploadForm({
  workspaces,
  defaultWorkspaceId,
  maxUploadBytes,
  maxUploadMb,
}: {
  workspaces: UploadWorkspace[];
  defaultWorkspaceId: string;
  maxUploadBytes: number;
  maxUploadMb: number;
}) {
  const router = useRouter();
  const inputId = useId();
  const [workspaceId, setWorkspaceId] = useState(defaultWorkspaceId);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [titleEdited, setTitleEdited] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [stage, setStage] = useState<Stage>("editing");
  const [failure, setFailure] = useState<string | null>(null);
  const [tracker, setTracker] = useState<TransferTracker | null>(null);
  const [doneSession, setDoneSession] = useState<UploadSession | null>(null);
  const sessionRef = useRef<UploadSession | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const busy = stage === "uploading" || stage === "finishing";
  const view = useTransferProgress(tracker, busy);
  const workspace = workspaces.find((w) => w.id === workspaceId);

  // Ask before closing the tab mid-upload.
  useEffect(() => {
    if (!busy) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [busy]);

  function chooseFile(next: File | undefined) {
    if (!next) return;
    const problem = validateFile(next, maxUploadBytes);
    setFileError(problem);
    if (problem) return;
    setFile(next);
    sessionRef.current = null;
    setFailure(null);
    setStage("editing");
    if (!titleEdited) {
      setTitle(titleFromFileName(next.name));
      setTitleError(null);
    }
  }

  function reset(keepFile: boolean) {
    sessionRef.current = null;
    setTracker(null);
    setDoneSession(null);
    setFailure(null);
    setStage("editing");
    if (!keepFile) {
      setFile(null);
      setFileError(null);
      setTitle("");
      setTitleEdited(false);
      setTitleError(null);
      setDescription("");
    }
  }

  /** Sends one part, waiting out "server busy" answers and retrying network/server errors. */
  async function sendPart(
    session: UploadSession,
    index: number,
    body: Blob,
    activeTracker: TransferTracker,
    signal: AbortSignal,
  ) {
    let failures = 0;
    for (;;) {
      const wait = activeTracker.pausedUntil - performance.now();
      if (wait > 0) await sleep(wait, signal);

      activeTracker.begin(index, body.size);
      let response: Response | null = null;
      try {
        response = await fetch(`/api/uploads/${session.videoId}/chunks/${index}`, {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body,
          signal,
        });
      } catch (error) {
        activeTracker.drop(index);
        if (signal.aborted) throw error;
      }

      if (response?.ok) {
        activeTracker.complete(index);
        session.done.add(index);
        return;
      }
      activeTracker.drop(index);

      if (response?.status === 429) {
        // The storage service asked us to slow down: every part waits, then carries on.
        const seconds = await readRetryAfter(response);
        activeTracker.pausedUntil = Math.max(activeTracker.pausedUntil, performance.now() + seconds * 1000);
        continue;
      }

      const retryable = !response || response.status >= 500 || response.status === 408;
      failures += 1;
      if (!retryable || failures >= MAX_ATTEMPTS) {
        throw new Error(
          response ? await readError(response) : "Lost the connection. Check your internet, then press Retry.",
        );
      }
      await sleep(800 * 2 ** failures, signal);
    }
  }

  async function runUpload(currentFile: File, currentTitle: string) {
    const controller = new AbortController();
    abortRef.current = controller;
    let cancelledByUser = false;
    controller.signal.addEventListener("abort", () => {
      cancelledByUser = controller.signal.reason !== "failed";
    });
    setFailure(null);
    setStage("uploading");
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
            workspaceId,
          }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(await readError(response));
        const created = (await response.json()) as { videoId: string; chunkSize: number; totalChunks: number };
        session = { ...created, workspaceId, done: new Set() };
        sessionRef.current = session;
      }
      const current = session;

      const partSize = (index: number) => Math.min(current.chunkSize, currentFile.size - index * current.chunkSize);
      const alreadyDone = [...current.done].reduce((sum, index) => sum + partSize(index), 0);
      const activeTracker = new TransferTracker(currentFile.size, alreadyDone);
      setTracker(activeTracker);

      const remaining = Array.from({ length: current.totalChunks }, (_, i) => i).filter((i) => !current.done.has(i));
      await runPool(remaining, PARALLEL_PARTS, async (index) => {
        const start = index * current.chunkSize;
        try {
          await sendPart(current, index, currentFile.slice(start, start + current.chunkSize), activeTracker, controller.signal);
        } catch (error) {
          // One part failed for good: stop the others right away (pieces already sent are kept).
          if (!controller.signal.aborted) controller.abort("failed");
          throw error;
        }
      });

      setStage("finishing");
      const response = await fetch(`/api/uploads/${current.videoId}/complete`, {
        method: "POST",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(await readError(response));
      await sleep(500, controller.signal); // let the full bar be seen before the success screen
      setDoneSession(current);
      setStage("done");
      router.refresh(); // so lists are fresh when you go back
    } catch (error) {
      if (cancelledByUser) {
        reset(true);
        toast("Upload cancelled.");
        return;
      }
      controller.abort("failed"); // stop the other parts still running
      setFailure(error instanceof Error ? error.message : "The upload stopped unexpectedly.");
      setStage("failed");
    } finally {
      abortRef.current = null;
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setFileError("Choose a file to upload.");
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
    chooseFile(event.dataTransfer.files[0]);
  }

  /* ---------- Done ---------- */
  if (stage === "done" && doneSession) {
    return (
      <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-12 text-center shadow-sm">
        <span className="grid size-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-8" aria-hidden />
        </span>
        <h2 className="mt-5 text-xl font-semibold">Uploaded</h2>
        <p className="mt-1 max-w-sm text-pretty text-muted-foreground">
          “{title.trim()}” is in {workspace?.isPersonal ? "your Personal workspace" : workspace?.name}.{" "}
          {audience(workspace)}
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href={`/videos/${doneSession.videoId}`} className={cn(buttonVariants({ size: "lg" }), "h-10 px-5")}>
            View file
          </Link>
          <Link
            href={`/w/${doneSession.workspaceId}`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-5")}
          >
            Open workspace
          </Link>
          <Button variant="ghost" size="lg" className="h-10 px-5" onClick={() => reset(false)}>
            Upload another
          </Button>
        </div>
      </div>
    );
  }

  /* ---------- Uploading / failed ---------- */
  if ((busy || stage === "failed") && file) {
    const status =
      stage === "failed"
        ? "Paused"
        : stage === "finishing"
          ? "Finishing…"
          : view.pausedFor > 0
            ? `The server is busy. Continuing in ${view.pausedFor} s…`
            : `Uploading to ${workspace?.isPersonal ? "Personal" : (workspace?.name ?? "workspace")}…`;
    return (
      <div className="space-y-4">
        <TransferProgress
          kind={fileKind(file.name, file.type)}
          title={title.trim() || file.name}
          status={status}
          view={view}
          total={file.size}
          done={stage === "finishing"}
        >
          {stage === "failed" ? (
            <>
              <Button size="lg" className="h-10 px-5" onClick={() => void runUpload(file, title.trim())}>
                Retry
              </Button>
              <Button variant="ghost" size="lg" className="h-10" onClick={() => reset(true)}>
                Start over
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="lg"
                className="h-10 px-5"
                disabled={stage === "finishing"}
                onClick={() => abortRef.current?.abort("cancelled")}
              >
                Cancel
              </Button>
              <span className="text-sm text-muted-foreground">Keep this tab open until it finishes.</span>
            </>
          )}
        </TransferProgress>
        {stage === "failed" && failure ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertTitle>The upload stopped</AlertTitle>
            <AlertDescription>{failure} Everything sent so far is kept, so Retry carries on from here.</AlertDescription>
          </Alert>
        ) : null}
      </div>
    );
  }

  /* ---------- Choose file and details ---------- */
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <div className="grid gap-1.5">
        <Label htmlFor="upload-workspace">Share with</Label>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
            {workspace?.isPersonal ? <Lock className="size-4" aria-hidden /> : <Users className="size-4" aria-hidden />}
          </span>
          <select
            id="upload-workspace"
            value={workspaceId}
            onChange={(event) => setWorkspaceId(event.target.value)}
            className="h-10 w-full appearance-none rounded-lg border border-input bg-transparent pr-9 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.isPersonal
                  ? "Personal (only you)"
                  : `${w.name} · ${w.memberCount} ${w.memberCount === 1 ? "member" : "members"}`}
              </option>
            ))}
          </select>
          <span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
            ▼
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{audience(workspace)}</p>
      </div>

      {file ? (
        <div className="flex items-center gap-3 rounded-xl border bg-muted/30 p-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <FileIcon kind={fileKind(file.name, file.type)} className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{file.name}</p>
            <p className="text-sm text-muted-foreground">
              {formatBytes(file.size)} · {formatLabel(file.name)}
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)}>
            <X aria-hidden />
            Change
          </Button>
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
            "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors hover:border-primary/60 hover:bg-primary/5 has-[input:focus-visible]:border-primary has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
            dragging && "border-primary bg-primary/5",
            fileError && "border-destructive/60",
          )}
        >
          <span className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
            <UploadCloud className="size-7" aria-hidden />
          </span>
          <span className="text-base font-medium">
            Drop a file here, or <span className="text-primary underline underline-offset-4">browse</span>
          </span>
          <span id={`${inputId}-help`} className="text-sm text-muted-foreground">
            {FILE_TYPES_LABEL} Up to {maxUploadMb} MB.
          </span>
          <input
            id={inputId}
            type="file"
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
        <Label htmlFor="upload-title">Title</Label>
        <Input
          id="upload-title"
          value={title}
          maxLength={120}
          className="h-10"
          placeholder="e.g. Saturday match highlights"
          aria-invalid={titleError ? true : undefined}
          aria-describedby="upload-title-note"
          onChange={(event) => {
            setTitle(event.target.value);
            setTitleEdited(true);
            setTitleError(null);
          }}
        />
        <p id="upload-title-note" className={cn("text-xs", titleError ? "text-sm text-destructive" : "text-muted-foreground")}>
          {titleError ?? `${title.length}/120`}
        </p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="upload-description">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="upload-description"
          rows={3}
          maxLength={2000}
          value={description}
          placeholder="Add a note for the people who will see it"
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>

      <Button type="submit" size="lg" className="h-11 w-full text-base sm:w-auto sm:px-8" disabled={!file}>
        <UploadCloud aria-hidden />
        Upload
      </Button>
    </form>
  );
}
