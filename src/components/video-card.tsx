import { Download } from "lucide-react";
import Link from "next/link";
import { FileIcon } from "@/components/file-icon";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatBytes, formatRelativeTime, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { fileKind, formatLabel } from "@/lib/file-types";
import type { VideoListItem } from "@/lib/videos";

export function VideoCard({ video }: { video: VideoListItem }) {
  const format = formatLabel(video.fileName);
  const kind = fileKind(video.fileName, video.mimeType);

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-shadow focus-within:ring-3 focus-within:ring-ring/50 hover:shadow-md">
      <div className="relative grid aspect-video place-items-center bg-gradient-to-br from-muted to-muted/40">
        <FileIcon kind={kind} className="size-10 text-muted-foreground/50 transition-transform group-hover:scale-105" />
        <Badge variant="secondary" className="absolute top-3 left-3 bg-background/90">
          {format}
        </Badge>
        <span className="absolute right-3 bottom-3 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium tabular-nums">
          {formatBytes(video.sizeBytes)}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1 p-4">
        <h2 className="line-clamp-2 leading-snug font-medium">
          {/* Stretched link: the whole card opens the file page. */}
          <Link href={`/videos/${video.id}`} className="outline-none after:absolute after:inset-0">
            {video.title}
          </Link>
        </h2>
        <p className="truncate text-sm text-muted-foreground">
          {video.uploaderName} · {formatRelativeTime(video.createdAt)}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="text-xs text-muted-foreground">{pluralize(video.downloadCount, "download")}</span>
          <a
            href={`/api/videos/${video.id}/download`}
            download
            aria-label={`Download ${video.title}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "relative z-10")}
          >
            <Download aria-hidden />
            Download
          </a>
        </div>
      </div>
    </article>
  );
}
