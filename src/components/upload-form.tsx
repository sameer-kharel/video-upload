"use client";

import { AlertCircle, Check, Lock, RefreshCw, UploadCloud, Users } from "lucide-react";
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
import { formatDuration, gradientFor, KIND_STYLE } from "@/lib/palette";
import { makePreview, type FilePreview } from "@/lib/thumbnail";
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
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const previewRef = useRef<Promise<FilePreview> | null>(null);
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
    setPreview(null);
    const making = makePreview(next);
    previewRef.current = making;
    void making.then((result) => {
      if (previewRef.current === making) setPreview(result);
    });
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
      setPreview(null);
      previewRef.current = null;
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
        const made = previewRef.current
          ? await Promise.race([previewRef.current, sleep(4000).then(() => null)])
          : null;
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
            thumbnail: made?.thumbnail ?? undefined,
            durationSeconds: made?.durationSeconds ?? undefined,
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
      <div className="relative overflow-hidden rounded-3xl border bg-card px-6 py-12 text-center shadow-sm">
        <div className="bg-brand pointer-events-none absolute inset-x-0 -top-24 mx-auto h-48 w-2/3 rounded-full opacity-20 blur-3xl" aria-hidden />
        <div className="relative mx-auto w-fit">
          {preview?.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
            <img src={preview.thumbnail} alt="" className="h-28 w-44 rounded-2xl object-cover shadow-lg ring-1 ring-border" />
          ) : (
            <span className={cn("grid size-20 place-items-center rounded-3xl bg-gradient-to-br text-white shadow-lg", KIND_STYLE[fileKind(file?.name ?? "", file?.type)].solid)}>
              <FileIcon kind={fileKind(file?.name ?? "", file?.type)} className="size-9" />
            </span>
          )}
          <span className="absolute -right-3 -bottom-3 grid size-10 place-items-center rounded-full bg-emerald-500 text-white shadow-lg ring-4 ring-card">
            <Check className="size-5" aria-hidden />
          </span>
        </div>
        <h2 className="relative mt-7 text-2xl font-semibold tracking-tight">Uploaded</h2>
        <p className="relative mx-auto mt-1.5 max-w-sm text-pretty text-muted-foreground">
          “{title.trim()}” is in {workspace?.isPersonal ? "your Personal workspace" : workspace?.name}.{" "}
          {audience(workspace)}
        </p>
        <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href={`/videos/${doneSession.videoId}`} className={cn(buttonVariants({ size: "lg" }), "bg-brand h-11 rounded-full px-6 text-white hover:opacity-95")}>
            View file
          </Link>
          <Link
            href={`/w/${doneSession.workspaceId}`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 rounded-full px-6")}
          >
            Open workspace
          </Link>
          <Button variant="ghost" size="lg" className="h-11 rounded-full px-6" onClick={() => reset(false)}>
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
          preview={preview?.thumbnail}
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
  const kind = file ? fileKind(file.name, file.type) : null;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <Step number={1} title="Pick a file">
        {file && kind ? (
          <div className="overflow-hidden rounded-3xl border bg-card shadow-xs">
            <div className={cn("relative grid aspect-[16/8] place-items-center bg-gradient-to-br", KIND_STYLE[kind].wash)}>
              {preview?.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
                <img src={preview.thumbnail} alt="" className="absolute inset-0 size-full object-cover" />
              ) : (
                <span className={cn("grid place-items-center rounded-2xl bg-gradient-to-br p-4 text-white shadow-lg", KIND_STYLE[kind].solid)}>
                  <FileIcon kind={kind} className="size-9" />
                </span>
              )}
              {preview?.durationSeconds ? (
                <span className="absolute right-3 bottom-3 rounded-md bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
                  {formatDuration(preview.durationSeconds)}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{file.name}</p>
                <p className="text-sm text-muted-foreground">
                  {KIND_STYLE[kind].label} · {formatLabel(file.name)} · {formatBytes(file.size)}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => {
                  setFile(null);
                  setPreview(null);
                  previewRef.current = null;
                }}
              >
                <RefreshCw aria-hidden />
                Change
              </Button>
            </div>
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
              "group relative flex cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl border-2 border-dashed bg-card px-6 py-14 text-center transition-all hover:border-primary/60 hover:bg-primary/[0.03] has-[input:focus-visible]:border-primary has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50 sm:py-16",
              dragging && "scale-[1.01] border-primary bg-primary/5",
              fileError && "border-destructive/60",
            )}
          >
            <span className="bg-brand grid size-16 place-items-center rounded-2xl text-white shadow-lg shadow-primary/30 transition-transform group-hover:-translate-y-1">
              <UploadCloud className="size-8" aria-hidden />
            </span>
            <span className="text-lg font-semibold">
              {dragging ? "Drop it here" : "Drop a file here"}
              <span className="block text-base font-normal text-muted-foreground">
                or <span className="font-medium text-primary underline underline-offset-4">browse your device</span>
              </span>
            </span>
            <span id={`${inputId}-help`} className="text-sm text-pretty text-muted-foreground">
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
          <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm text-destructive">
            {fileError}
          </p>
        ) : null}
      </Step>

      <Step number={2} title="Who can see it">
        <fieldset>
          <legend className="sr-only">Share with</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {workspaces.map((w) => {
              const selected = w.id === workspaceId;
              return (
                <label
                  key={w.id}
                  className={cn(
                    "relative flex cursor-pointer items-center gap-3 rounded-2xl border bg-card p-3.5 transition-all has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
                    selected ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary" : "hover:border-foreground/20",
                  )}
                >
                  <input
                    type="radio"
                    name="workspace"
                    value={w.id}
                    checked={selected}
                    onChange={() => setWorkspaceId(w.id)}
                    className="sr-only"
                  />
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-sm font-semibold text-white",
                      w.isPersonal ? "from-slate-700 to-slate-900 dark:from-slate-600 dark:to-slate-800" : gradientFor(w.id),
                    )}
                    aria-hidden
                  >
                    {w.isPersonal ? <Lock className="size-4" /> : <Users className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{w.isPersonal ? "Personal" : w.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {w.isPersonal ? "Only you" : `${w.memberCount} ${w.memberCount === 1 ? "member" : "members"}`}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full border",
                      selected ? "border-primary bg-primary text-primary-foreground" : "border-input",
                    )}
                  >
                    {selected ? <Check className="size-3" /> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <p className="mt-2.5 text-sm text-muted-foreground">{audience(workspace)}</p>
      </Step>

      <Step number={3} title="Add details">
        <div className="space-y-4 rounded-3xl border bg-card p-5 shadow-xs">
          <div className="grid gap-1.5">
            <Label htmlFor="upload-title">Title</Label>
            <Input
              id="upload-title"
              value={title}
              maxLength={120}
              className="h-11"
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
        </div>
      </Step>

      <Button
        type="submit"
        size="lg"
        className="bg-brand h-12 w-full rounded-full text-base text-white shadow-lg shadow-primary/25 hover:opacity-95 disabled:opacity-50 sm:w-auto sm:px-10"
        disabled={!file}
      >
        <UploadCloud aria-hidden />
        Upload
      </Button>
    </form>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2.5 font-semibold">
        <span className="grid size-7 place-items-center rounded-full bg-foreground text-xs font-semibold text-background tabular-nums">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
