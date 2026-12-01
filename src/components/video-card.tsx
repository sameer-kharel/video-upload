import { Users } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { DownloadButton } from "@/components/download-button";
import { FileThumb } from "@/components/file-thumb";
import { fileKind, formatLabel } from "@/lib/file-types";
import { formatBytes, formatRelativeTime, pluralize } from "@/lib/format";
import type { VideoListItem } from "@/lib/videos";

/** A file in a grid: preview, title, who shared it, and a download button. */
export function VideoCard({ video, showWorkspace = false }: { video: VideoListItem; showWorkspace?: boolean }) {
  const kind = fileKind(video.fileName, video.mimeType);

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-all duration-300 focus-within:ring-3 focus-within:ring-ring/50 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5">
      <FileThumb
        id={video.id}
        kind={kind}
        label={formatLabel(video.fileName)}
        hasThumbnail={video.hasThumbnail}
        durationSeconds={video.durationSeconds}
        className="aspect-[16/10]"
      />

      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-1 font-semibold tracking-tight">
          {/* Stretched link: the whole card opens the file page. */}
          <Link href={`/videos/${video.id}`} className="outline-none after:absolute after:inset-0">
            {video.title}
          </Link>
        </h3>
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <Avatar name={video.uploaderName} size="xs" />
          <span className="truncate">
            {video.uploaderName} · {formatRelativeTime(video.createdAt)}
          </span>
        </div>
        {showWorkspace ? (
          <span className="mt-2 inline-flex w-fit max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            <Users className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{video.workspaceName}</span>
          </span>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatBytes(video.sizeBytes)} · {pluralize(video.downloadCount, "download")}
          </span>
          <DownloadButton
            variant="compact"
            file={{
              id: video.id,
              title: video.title,
              fileName: video.fileName,
              mimeType: video.mimeType,
              sizeBytes: video.sizeBytes,
              chunkSize: video.chunkSize,
            }}
          />
        </div>
      </div>
    </article>
  );
}
