import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { VideoDetailSkeleton } from "@/components/skeletons";
import { FileIcon } from "@/components/file-icon";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatBytes, formatDate, formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { fileKind, formatLabel } from "@/lib/file-types";
import { getVideoDetail } from "@/lib/videos";

export const metadata: Metadata = { title: "File" };

export default function VideoPage({ params }: PageProps<"/videos/[id]">) {
  return (
    <Suspense fallback={<VideoDetailSkeleton />}>
      <VideoDetail params={params} />
    </Suspense>
  );
}

async function VideoDetail({ params }: { params: PageProps<"/videos/[id]">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/videos/${id}`)}`);

  const video = await getVideoDetail(id);
  if (!video) notFound();

  const format = formatLabel(video.fileName);
  const uploadedByYou = video.uploaderId === user.id;
  const facts = [
    { label: "Size", value: formatBytes(video.sizeBytes) },
    { label: "Format", value: format },
    { label: "Downloads", value: video.downloadCount.toLocaleString("en") },
    { label: "Uploaded", value: formatDate(video.createdAt), title: formatDateTime(video.createdAt) },
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All files
      </Link>

      <article className="mt-4 overflow-hidden rounded-2xl border bg-card">
        <div className="relative grid h-40 place-items-center bg-gradient-to-br from-primary/15 via-muted to-muted sm:h-48">
          <FileIcon kind={fileKind(video.fileName, video.mimeType)} className="size-12 text-primary/60" />
          <Badge variant="secondary" className="absolute top-4 left-4 bg-background/90">
            {format}
          </Badge>
        </div>

        <div className="p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">{video.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Uploaded by {uploadedByYou ? "you" : video.uploaderName} · {formatRelativeTime(video.createdAt)} ·{" "}
            {pluralize(video.downloadCount, "download")}
          </p>

          {video.description ? (
            <p className="mt-5 text-pretty whitespace-pre-wrap break-words">{video.description}</p>
          ) : null}

          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {facts.map((fact) => (
              <div key={fact.label} className="rounded-lg bg-muted/50 px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                <dd className="mt-0.5 truncate text-sm font-medium" title={fact.title}>
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <a
              href={`/api/videos/${video.id}/download`}
              download
              className={cn(buttonVariants({ size: "lg" }), "h-12 gap-2 px-7 text-base")}
            >
              <Download className="size-5" aria-hidden />
              Download ({formatBytes(video.sizeBytes)})
            </a>
            <p className="text-xs text-pretty break-words text-muted-foreground sm:max-w-72">
              Saved as <span className="font-medium">{video.fileName}</span>. If the download stops, your browser can
              resume it.
            </p>
          </div>
        </div>
      </article>
    </div>
  );
}
