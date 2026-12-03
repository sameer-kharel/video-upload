"use client";

import { AlertCircle, Check, CheckCircle2, Circle, Folder, Files, Loader2, RefreshCw, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { FileIcon } from "@/components/file-icon";
import { TransferProgress } from "@/components/transfer/transfer-progress";
import { useTransferProgress } from "@/components/transfer/use-transfer-progress";
import { Button, buttonVariants } from "@/components/ui/button";
import { Step } from "@/components/upload/step";
import { audience, NEW_WORKSPACE, WorkspacePicker, type UploadWorkspace } from "@/components/upload/workspace-picker";
import { fileKind, titleFromFileName, type FileKind } from "@/lib/file-types";
import { formatBytes } from "@/lib/format";
import { KIND_STYLE } from "@/lib/palette";
import type { PickedFile, SkippedFile } from "@/lib/pick-files";
import { makePreview } from "@/lib/thumbnail";
import { readError, sleep, TransferTracker } from "@/lib/transfer";
import {
  completeUploadSession,
  createUploadSession,
  sendRemainingParts,
  storedBytes,
  type UploadSession,
} from "@/lib/upload-client";
import { cn } from "@/lib/utils";

type Status = "waiting" | "uploading" | "done" | "failed";
type Item = { id: number; file: File; path: string; kind: FileKind; status: Status; error?: string };
type Phase = "review" | "uploading" | "finished";

/** Keeps part ids from different files apart in the shared progress tracker. */
const IDS_PER_FILE = 100_000;
/** After this many files fail in a row, stop (the connection is probably down). */
const MAX_FAILURES_IN_A_ROW = 3;

/** Rows shown in a file list; bigger batches show the ones that matter (see FileList). */
const MAX_ROWS = 200;

const plural = (n: number, word: string) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
const KIND_WORDS: Record<FileKind, string> = {
  image: "photo",
  video: "video",
  audio: "audio file",
  pdf: "PDF",
  document: "document",
  archive: "archive",
  other: "other file",
};

/**
 * Uploads many files (or a whole folder) into one workspace, one file after
 * another. One overall percentage, a status for every file, and files that fail
 * don't stop the rest: they can be retried at the end.
 */
export function BatchUpload({
  files,
  skipped,
  folderName,
  workspaces,
  defaultDestination,
  onBack,
}: {
  files: PickedFile[];
  skipped: SkippedFile[];
  folderName: string | null;
  workspaces: UploadWorkspace[];
  defaultDestination: string;
  /** Back to choosing files. */
  onBack: () => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(() =>
    files.map(({ file, path }, id) => ({ id, file, path, kind: fileKind(file.name, file.type), status: "waiting" })),
  );
  const [destination, setDestination] = useState(defaultDestination);
  const [phase, setPhase] = useState<Phase>("review");
  const [tracker, setTracker] = useState<TransferTracker | null>(null);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [currentPreview, setCurrentPreview] = useState<string | null>(null);
  const [stopReason, setStopReason] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const sessions = useRef(new Map<number, UploadSession>());
  const abortRef = useRef<AbortController | null>(null);

  const uploading = phase === "uploading";
  const view = useTransferProgress(tracker, uploading);
  const totalBytes = useMemo(() => items.reduce((sum, item) => sum + item.file.size, 0), [items]);
  const photoCount = items.filter((item) => item.kind === "image").length;
  const doneCount = items.filter((item) => item.status === "done").length;
  const failedCount = items.filter((item) => item.status === "failed").length;
  const mainKind: FileKind = items.every((item) => item.kind === items[0]?.kind) ? (items[0]?.kind ?? "other") : "other";
  const label = folderName ?? plural(items.length, "file");
  const chosen = workspaces.find((w) => w.id === (targetId ?? destination));
  const destinationName = chosen ? (chosen.isPersonal ? "your Personal workspace" : chosen.name) : (folderName ?? "the new workspace");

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

  const update = (id: number, change: Partial<Item>) =>
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));

  /** Uploads every file that isn't done yet (first run, Retry and Continue). */
  async function run() {
    const controller = new AbortController();
    abortRef.current = controller;
    const queue = items.filter((item) => item.status !== "done");
    setItems((list) => list.map((item) => (item.status === "failed" ? { ...item, status: "waiting", error: undefined } : item)));
    setStopReason(null);
    setCancelled(false);
    setPhase("uploading");

    const already = queue.reduce((sum, item) => {
      const session = sessions.current.get(item.id);
      return sum + (session ? storedBytes(session, item.file) : 0);
    }, 0);
    const activeTracker = new TransferTracker(
      queue.reduce((sum, item) => sum + item.file.size, 0),
      already,
    );
    setTracker(activeTracker);

    try {
      // A folder can get its own new workspace, made once (a retry reuses it).
      let workspaceId = targetId;
      if (!workspaceId) {
        if (destination === NEW_WORKSPACE) {
          const response = await fetch("/api/workspaces", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: (folderName ?? "New workspace").slice(0, 60) }),
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(await readError(response));
          workspaceId = ((await response.json()) as { id: string }).id;
        } else {
          workspaceId = destination;
        }
        setTargetId(workspaceId);
      }

      let failuresInARow = 0;
      for (const [position, item] of queue.entries()) {
        if (controller.signal.aborted) break;
        setCurrentId(item.id);
        update(item.id, { status: "uploading" });
        try {
          let session = sessions.current.get(item.id);
          if (!session) {
            setCurrentPreview(null);
            const preview = await Promise.race([makePreview(item.file), sleep(4000).then(() => null)]);
            setCurrentPreview(preview?.thumbnail ?? null);
            const folder = [folderName, item.path.includes("/") ? item.path.slice(0, item.path.lastIndexOf("/")) : null]
              .filter(Boolean)
              .join("/");
            session = await createUploadSession(
              {
                file: item.file,
                title: titleFromFileName(item.file.name) || item.file.name.slice(0, 120),
                description: folder ? `From the folder ${folder}`.slice(0, 2000) : undefined,
                workspaceId,
                preview,
              },
              controller.signal,
            );
            sessions.current.set(item.id, session);
          }
          await sendRemainingParts(session, item.file, activeTracker, controller.signal, position * IDS_PER_FILE);
          await completeUploadSession(session, controller.signal);
          update(item.id, { status: "done" });
          failuresInARow = 0;
        } catch (error) {
          if (controller.signal.aborted) {
            update(item.id, { status: "waiting" });
            break;
          }
          update(item.id, { status: "failed", error: error instanceof Error ? error.message : "It didn't upload." });
          const session = sessions.current.get(item.id);
          activeTracker.skip(item.file.size - (session ? storedBytes(session, item.file) : 0));
          failuresInARow += 1;
          if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
            setStopReason("Several files in a row didn't upload, so it stopped. Check your connection, then press Continue.");
            break;
          }
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setStopReason(error instanceof Error ? error.message : "The upload couldn't start.");
    } finally {
      if (controller.signal.aborted) setCancelled(true);
      abortRef.current = null;
      setCurrentId(null);
      setPhase("finished");
      router.refresh(); // so lists are fresh when you go back
    }
  }

  /* ---------- Uploading ---------- */
  if (uploading && tracker) {
    const position = items.findIndex((item) => item.id === currentId) + 1;
    const current = items.find((item) => item.id === currentId);
    const status =
      view.pausedFor > 0
        ? `The server is busy. Continuing in ${view.pausedFor} s…`
        : current
          ? `File ${position} of ${items.length}: ${current.file.name}`
          : "Getting ready…";
    return (
      <div className="space-y-4">
        <TransferProgress kind={mainKind} title={label} status={status} view={view} total={tracker.total} preview={currentPreview}>
          <Button variant="outline" size="lg" className="h-10 px-5" onClick={() => abortRef.current?.abort("cancelled")}>
            Cancel
          </Button>
          <span className="text-sm text-muted-foreground">Keep this tab open until it finishes.</span>
        </TransferProgress>
        <FileList items={items} summary />
      </div>
    );
  }

  /* ---------- Finished ---------- */
  if (phase === "finished") {
    const workspaceHref = targetId ? `/w/${targetId}` : null;
    if (doneCount === items.length) {
      return (
        <div className="relative overflow-hidden rounded-3xl border bg-card px-6 py-12 text-center shadow-sm">
          <div className="bg-brand pointer-events-none absolute inset-x-0 -top-24 mx-auto h-48 w-2/3 rounded-full opacity-20 blur-3xl" aria-hidden />
          <span className="relative mx-auto grid size-20 place-items-center rounded-3xl bg-emerald-500 text-white shadow-lg">
            <Check className="size-10" aria-hidden />
          </span>
          <h2 className="relative mt-7 text-2xl font-semibold tracking-tight">
            {plural(doneCount, "file")} uploaded
          </h2>
          <p className="relative mx-auto mt-1.5 max-w-md text-pretty text-muted-foreground">
            {folderName ? `Everything from “${folderName}” is` : "They're"} in {destinationName}.{" "}
            {chosen ? audience(chosen, { total: items.length, photos: photoCount }) : "Only you are in it so far: add people from its Members page."}
          </p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            {workspaceHref ? (
              <Link href={workspaceHref} className={cn(buttonVariants({ size: "lg" }), "bg-brand h-11 rounded-full px-6 text-white hover:opacity-95")}>
                Open workspace
              </Link>
            ) : null}
            <Button variant="ghost" size="lg" className="h-11 rounded-full px-6" onClick={onBack}>
              Upload more
            </Button>
          </div>
        </div>
      );
    }

    const left = items.length - doneCount;
    return (
      <div className="space-y-4">
        <div className="rounded-3xl border bg-card p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", cancelled ? "bg-muted text-muted-foreground" : "bg-destructive/10 text-destructive")}>
              {cancelled ? <Circle className="size-5" aria-hidden /> : <AlertCircle className="size-5" aria-hidden />}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">
                {cancelled ? "Upload stopped" : `${doneCount.toLocaleString("en")} of ${plural(items.length, "file")} uploaded`}
              </h2>
              <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
                {cancelled
                  ? `${plural(doneCount, "file")} uploaded, ${left.toLocaleString("en")} not yet. Continue picks up where it stopped.`
                  : (stopReason ??
                    `${plural(failedCount, "file")} didn't upload. Retry sends ${failedCount === 1 ? "it" : "them"} again, carrying on from where ${failedCount === 1 ? "it" : "they"} stopped.`)}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="lg" className="h-10 px-5" onClick={() => void run()}>
              <RefreshCw aria-hidden />
              {cancelled || stopReason ? "Continue" : failedCount === 1 ? "Retry 1 file" : `Retry ${failedCount} files`}
            </Button>
            {workspaceHref && doneCount > 0 ? (
              <Link href={workspaceHref} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-5")}>
                Open workspace
              </Link>
            ) : null}
          </div>
        </div>
        <FileList items={items} summary />
      </div>
    );
  }

  /* ---------- Review ---------- */
  const kinds = Object.entries(
    items.reduce<Partial<Record<FileKind, number>>>((acc, item) => ({ ...acc, [item.kind]: (acc[item.kind] ?? 0) + 1 }), {}),
  ) as [FileKind, number][];

  return (
    <div className="space-y-8">
      <Step number={1} title={folderName ? "Folder" : "Files"}>
        <div className="overflow-hidden rounded-3xl border bg-card shadow-xs">
          <div className="flex items-center gap-3 border-b p-4">
            <span className="bg-brand grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-md shadow-primary/20">
              {folderName ? <Folder className="size-6" aria-hidden /> : <Files className="size-6" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{label}</p>
              <p className="text-sm text-muted-foreground">
                {plural(items.length, "file")} · {formatBytes(totalBytes)}
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={onBack}>
              <RefreshCw aria-hidden />
              Change
            </Button>
          </div>
          {kinds.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 px-4 pt-3">
              {kinds.map(([kind, count]) => (
                <span key={kind} className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", KIND_STYLE[kind].chip)}>
                  {plural(count, KIND_WORDS[kind])}
                </span>
              ))}
            </div>
          ) : null}
          <FileList items={items} />
          {skipped.length > 0 ? (
            <div className="border-t bg-muted/40 px-4 py-3">
              <p className="text-sm font-medium">
                {plural(skipped.length, "file")} won&apos;t be uploaded
              </p>
              <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto text-sm">
                {skipped.map((item) => (
                  <li key={item.path} className="flex gap-2 text-muted-foreground">
                    <span className="min-w-0 flex-1 truncate">{item.path}</span>
                    <span className="shrink-0 text-destructive first-letter:uppercase">{item.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Step>

      {items.length > 0 ? (
        <>
          <Step number={2} title="Where to put them">
            <WorkspacePicker workspaces={workspaces} value={destination} onChange={setDestination} newWorkspaceName={folderName} />
            <p className="mt-2.5 text-sm text-pretty text-muted-foreground">
              {destination === NEW_WORKSPACE
                ? `A new workspace called “${folderName}” will be made for this folder. Only you will be in it until you add people.`
                : audience(chosen, { total: items.length, photos: photoCount })}
            </p>
          </Step>

          <Button
            size="lg"
            className="bg-brand h-12 w-full rounded-full text-base text-white shadow-lg shadow-primary/25 hover:opacity-95 sm:w-auto sm:px-10"
            onClick={() => void run()}
          >
            <UploadCloud aria-hidden />
            Upload {plural(items.length, "file")}
          </Button>
        </>
      ) : (
        <Button variant="outline" size="lg" className="h-11 rounded-full px-6" onClick={onBack}>
          Choose something else
        </Button>
      )}
    </div>
  );
}

/**
 * Every file with its size; with `summary`, also counts on top and each file's status.
 * Memoised, so it doesn't re-render on every progress tick. Lists longer than
 * MAX_ROWS show the first ones (or, while uploading, failed files, the current
 * one and the next ones) plus a count of the rest.
 */
const FileList = memo(function FileList({ items, summary = false }: { items: Item[]; summary?: boolean }) {
  const counts = { done: 0, failed: 0, waiting: 0 };
  for (const item of items) {
    if (item.status === "done") counts.done += 1;
    else if (item.status === "failed") counts.failed += 1;
    else counts.waiting += 1;
  }
  let rows = items;
  if (items.length > MAX_ROWS) {
    rows = summary
      ? [
          ...items.filter((item) => item.status === "failed"),
          ...items.filter((item) => item.status === "uploading"),
          ...items.filter((item) => item.status === "waiting"),
          ...items.filter((item) => item.status === "done").reverse(),
        ].slice(0, MAX_ROWS)
      : items.slice(0, MAX_ROWS);
  }
  const hidden = items.length - rows.length;

  return (
    <div className={cn(summary && "overflow-hidden rounded-3xl border bg-card shadow-xs")}>
      {summary ? (
        <p className="flex flex-wrap gap-x-3 gap-y-1 border-b px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
          <span>
            <span className="font-medium text-foreground tabular-nums">{counts.done.toLocaleString("en")}</span> uploaded
          </span>
          {counts.failed > 0 ? (
            <span className="text-destructive">
              <span className="font-medium tabular-nums">{counts.failed.toLocaleString("en")}</span> didn&apos;t upload
            </span>
          ) : null}
          {counts.waiting > 0 ? (
            <span>
              <span className="font-medium text-foreground tabular-nums">{counts.waiting.toLocaleString("en")}</span> to go
            </span>
          ) : null}
        </p>
      ) : null}
      <ul className="max-h-80 divide-y overflow-y-auto">
        {rows.map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white", KIND_STYLE[item.kind].solid)}>
              <FileIcon kind={item.kind} className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.path}</p>
              {item.status === "failed" && item.error ? (
                <p className="truncate text-xs text-destructive" title={item.error}>
                  {item.error}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">{formatBytes(item.file.size)}</p>
              )}
            </div>
            {summary ? <StatusIcon status={item.status} /> : null}
          </li>
        ))}
        {hidden > 0 ? (
          <li className="px-4 py-2.5 text-center text-sm text-muted-foreground">
            and {plural(hidden, "more file")}
          </li>
        ) : null}
      </ul>
    </div>
  );
});

function StatusIcon({ status }: { status: Status }) {
  switch (status) {
    case "done":
      return <CheckCircle2 className="size-5 shrink-0 text-emerald-500" aria-label="Uploaded" />;
    case "uploading":
      return <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-label="Uploading" />;
    case "failed":
      return <AlertCircle className="size-5 shrink-0 text-destructive" aria-label="Didn't upload" />;
    default:
      return <Circle className="size-5 shrink-0 text-muted-foreground/40" aria-label="Waiting" />;
  }
}
