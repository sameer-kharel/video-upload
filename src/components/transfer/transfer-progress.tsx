import type { ReactNode } from "react";
import { FileIcon } from "@/components/file-icon";
import type { FileKind } from "@/lib/file-types";
import { formatBytes } from "@/lib/format";
import { formatDuration } from "@/lib/transfer";
import { cn } from "@/lib/utils";
import type { TransferView } from "./use-transfer-progress";

/** The big progress card shown while a file uploads or downloads. */
export function TransferProgress({
  kind,
  title,
  status,
  view,
  total,
  done = false,
  children,
}: {
  kind: FileKind;
  title: string;
  status: string;
  view: TransferView;
  total: number;
  done?: boolean;
  children?: ReactNode;
}) {
  const percent = done ? 100 : view.percent;
  const bytes = done ? total : view.bytes;
  const stats = done
    ? `${formatBytes(total)}`
    : view.pausedFor > 0
      ? `Continuing in ${view.pausedFor} s`
      : view.speed > 0
        ? `${formatBytes(view.speed)}/s · ${formatDuration(view.secondsLeft ?? 0)} left`
        : "Measuring speed…";

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <FileIcon kind={kind} className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{title}</p>
          <p aria-live="polite" className="truncate text-sm text-muted-foreground">
            {status}
          </p>
        </div>
        <span className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{percent}%</span>
      </div>

      <div
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-5 h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full bg-primary transition-[width] duration-150 ease-linear",
            !done && view.pausedFor === 0 && "bar-shimmer",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
        <span>
          {formatBytes(bytes)} of {formatBytes(total)}
        </span>
        <span>{stats}</span>
      </div>

      {children ? <div className="mt-5 flex flex-wrap items-center gap-3">{children}</div> : null}
    </div>
  );
}
