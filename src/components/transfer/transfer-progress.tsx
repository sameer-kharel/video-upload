import { CheckCircle2, Gauge, Timer } from "lucide-react";
import type { ReactNode } from "react";
import { FileIcon } from "@/components/file-icon";
import type { FileKind } from "@/lib/file-types";
import { formatBytes } from "@/lib/format";
import { KIND_STYLE } from "@/lib/palette";
import { formatDuration } from "@/lib/transfer";
import { cn } from "@/lib/utils";
import { ProgressRing } from "./progress-ring";
import type { TransferView } from "./use-transfer-progress";

/** The progress card shown while a file uploads or downloads: a ring, the numbers, and actions. */
export function TransferProgress({
  kind,
  title,
  status,
  view,
  total,
  done = false,
  preview,
  children,
}: {
  kind: FileKind;
  title: string;
  status: string;
  view: TransferView;
  total: number;
  done?: boolean;
  /** Optional picture of the file (data URL). */
  preview?: string | null;
  children?: ReactNode;
}) {
  const percent = done ? 100 : view.percent;
  const bytes = done ? total : view.bytes;
  const style = KIND_STYLE[kind];
  const speed = done ? "—" : view.speed > 0 ? `${formatBytes(view.speed)}/s` : "Measuring…";
  const timeLeft = done
    ? "Done"
    : view.pausedFor > 0
      ? `Paused ${view.pausedFor} s`
      : view.secondsLeft !== null && view.speed > 0
        ? formatDuration(view.secondsLeft)
        : "Measuring…";

  return (
    <div className="@container overflow-hidden rounded-3xl border bg-card shadow-sm">
      <div className="flex flex-col items-center gap-6 p-6 @lg:flex-row @lg:items-center @lg:gap-8 @lg:p-8">
        <ProgressRing percent={percent} label={title} size={136} stroke={11}>
          {done ? (
            <CheckCircle2 className="size-12 text-emerald-500" aria-hidden />
          ) : (
            <span>
              <span className="block text-3xl font-semibold tracking-tight tabular-nums">{percent}%</span>
              <span className="block text-[0.7rem] font-medium tracking-wide text-muted-foreground uppercase">
                {view.pausedFor > 0 ? "Paused" : "Done"}
              </span>
            </span>
          )}
        </ProgressRing>

        <div className="w-full min-w-0 flex-1">
          <div className="flex items-center gap-3">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
              <img src={preview} alt="" className="size-12 shrink-0 rounded-xl object-cover ring-1 ring-border" />
            ) : (
              <span
                className={cn(
                  "grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white",
                  style.solid,
                )}
              >
                <FileIcon kind={kind} className="size-5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold">{title}</p>
              <p aria-live="polite" className="line-clamp-2 text-sm text-muted-foreground">
                {status}
              </p>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-1 gap-2 @sm:grid-cols-3 @lg:text-left">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2 @sm:block @sm:py-2.5 @sm:text-center @lg:text-left">
              <dt className="text-[0.7rem] text-muted-foreground">Transferred</dt>
              <dd className="truncate text-sm font-semibold tabular-nums">
                {formatBytes(bytes)} <span className="font-normal text-muted-foreground">/ {formatBytes(total)}</span>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2 @sm:block @sm:py-2.5 @sm:text-center @lg:text-left">
              <dt className="inline-flex items-center gap-1 text-[0.7rem] text-muted-foreground">
                <Gauge className="size-3" aria-hidden /> Speed
              </dt>
              <dd className="truncate text-sm font-semibold tabular-nums">{speed}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2 @sm:block @sm:py-2.5 @sm:text-center @lg:text-left">
              <dt className="inline-flex items-center gap-1 text-[0.7rem] text-muted-foreground">
                <Timer className="size-3" aria-hidden /> Time left
              </dt>
              <dd className="truncate text-sm font-semibold tabular-nums">{timeLeft}</dd>
            </div>
          </dl>

          {children ? <div className="mt-5 flex flex-wrap items-center gap-3">{children}</div> : null}
        </div>
      </div>
      <div className="h-1 bg-muted">
        <div
          className={cn("bg-brand h-full transition-[width] duration-150 ease-linear", !done && view.pausedFor === 0 && "bar-shimmer")}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
