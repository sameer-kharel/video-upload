"use client";

import { AlertCircle, Check, FolderUp, RefreshCw, UploadCloud } from "lucide-react";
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
import { BatchUpload } from "@/components/upload/batch-upload";
import { Step } from "@/components/upload/step";
import { audience, NEW_WORKSPACE, WorkspacePicker, type UploadWorkspace } from "@/components/upload/workspace-picker";
import { fileKind, FILE_TYPES_LABEL, formatLabel, titleFromFileName, validateFile } from "@/lib/file-types";
import { formatBytes } from "@/lib/format";
import { formatDuration, KIND_STYLE } from "@/lib/palette";
import { fromDrop, fromFileList, sortPicked, type Picked, type PickedFile, type SkippedFile } from "@/lib/pick-files";
import { makePreview, type FilePreview } from "@/lib/thumbnail";
import { sleep, TransferTracker } from "@/lib/transfer";
import {
  completeUploadSession,
  createUploadSession,
  sendRemainingParts,
  storedBytes,
  type UploadSession,
} from "@/lib/upload-client";
import { cn } from "@/lib/utils";

type Stage = "editing" | "uploading" | "finishing" | "failed" | "done";
type Batch = { files: PickedFile[]; skipped: SkippedFile[]; folderName: string | null };

export function UploadForm({
  workspaces,
  defaultWorkspaceId,
  preselected,
  maxUploadBytes,
  maxUploadMb,
  maxFilesAtOnce,
}: {
  workspaces: UploadWorkspace[];
  defaultWorkspaceId: string;
  /** The workspace came from the link ("Upload here"), so a folder goes there too by default. */
  preselected: boolean;
  maxUploadBytes: number;
  maxUploadMb: number;
  /** Most files in one upload, or null for no limit (MAX_FILES_AT_ONCE). */
  maxFilesAtOnce: number | null;
}) {
  const router = useRouter();
  const inputId = useId();
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [reading, setReading] = useState(false);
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

  // Folder picking: `webkitdirectory` isn't in React's attribute types, so set it directly.
  useEffect(() => {
    folderInputRef.current?.setAttribute("webkitdirectory", "");
  }, [batch, file]);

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

  /** One loose file → the single-file screen. Several files or a folder → the many-files screen. */
  function choosePicked(picked: Picked) {
    if (picked.files.length === 0) return;
    if (picked.files.length === 1 && !picked.folderName) {
      chooseFile(picked.files[0].file);
      return;
    }
    const { ready, skipped } = sortPicked(picked, maxUploadBytes);
    if (maxFilesAtOnce !== null && ready.length > maxFilesAtOnce) {
      setFileError(
        `That's ${ready.length.toLocaleString("en")} files. Upload at most ${maxFilesAtOnce.toLocaleString("en")} at once: pick a smaller folder, or a few at a time.`,
      );
      return;
    }
    if (ready.length === 0 && skipped.length === 0) {
      setFileError("That folder is empty.");
      return;
    }
    setFileError(null);
    setBatch({ files: ready, skipped, folderName: picked.folderName });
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
        session = await createUploadSession(
          { file: currentFile, title: currentTitle, description: description.trim(), workspaceId, preview: made },
          controller.signal,
        );
        sessionRef.current = session;
      }
      const current = session;

      const activeTracker = new TransferTracker(currentFile.size, storedBytes(current, currentFile));
      setTracker(activeTracker);
      await sendRemainingParts(current, currentFile, activeTracker, controller.signal);

      setStage("finishing");
      await completeUploadSession(current, controller.signal);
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
    // A big folder takes a moment to read, so say so.
    setReading(true);
    setFileError(null);
    void fromDrop(event.dataTransfer)
      .then(choosePicked, () => setFileError("Couldn't read what was dropped. Try choosing it instead."))
      .finally(() => setReading(false));
  }

  /* ---------- Many files or a folder ---------- */
  if (batch) {
    return (
      <BatchUpload
        files={batch.files}
        skipped={batch.skipped}
        folderName={batch.folderName}
        workspaces={workspaces}
        defaultDestination={!preselected && batch.folderName ? NEW_WORKSPACE : workspaceId}
        onBack={() => setBatch(null)}
      />
    );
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
          {audience(workspace, { total: 1, photos: fileKind(file?.name ?? "", file?.type) === "image" ? 1 : 0 })}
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
      <Step number={1} title="Pick files or a folder">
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
              {reading ? "Reading the folder…" : dragging ? "Drop it here" : "Drop files or a folder here"}
              <span className="block text-base font-normal text-muted-foreground">
                or <span className="font-medium text-primary underline underline-offset-4">browse your device</span>
              </span>
            </span>
            <span id={`${inputId}-help`} className="text-sm text-pretty text-muted-foreground">
              {FILE_TYPES_LABEL} Up to {maxUploadMb} MB each.
            </span>
            <input
              id={inputId}
              type="file"
              className="sr-only"
              multiple
              aria-describedby={fileError ? `${inputId}-error` : `${inputId}-help`}
              onChange={(event) => {
                if (event.target.files) choosePicked(fromFileList(event.target.files));
                event.target.value = "";
              }}
            />
          </label>
        )}
        {!file ? (
          <div className="mt-3 flex justify-center">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-10 rounded-full px-5"
              onClick={() => folderInputRef.current?.click()}
            >
              <FolderUp aria-hidden />
              Upload a folder
            </Button>
            <input
              ref={folderInputRef}
              type="file"
              multiple
              data-folder
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                if (event.target.files) choosePicked(fromFileList(event.target.files));
                event.target.value = "";
              }}
            />
          </div>
        ) : null}
        {fileError ? (
          <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm text-destructive">
            {fileError}
          </p>
        ) : null}
      </Step>

      <Step number={2} title="Who can see it">
        <WorkspacePicker workspaces={workspaces} value={workspaceId} onChange={setWorkspaceId} />
        <p className="mt-2.5 text-sm text-pretty text-muted-foreground">{audience(workspace, { total: 1, photos: kind === "image" ? 1 : 0 })}</p>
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
