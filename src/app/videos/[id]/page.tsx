import { ArrowLeft, CalendarDays, Download, Globe, HardDrive, Lock, Tag, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { DeleteFileButton } from "@/components/delete-file-button";
import { DownloadButton } from "@/components/download-button";
import { FileThumb } from "@/components/file-thumb";
import { VideoDetailSkeleton } from "@/components/skeletons";
import { fileKind, formatLabel } from "@/lib/file-types";
import { formatBytes, formatDate, formatDateTime, formatRelativeTime } from "@/lib/format";
import { KIND_STYLE } from "@/lib/palette";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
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

  // Only members of the file's workspace get it; everyone else sees "not found".
  const video = await getVideoDetail(id, user.id);
  if (!video) notFound();

  const kind = fileKind(video.fileName, video.mimeType);
  const style = KIND_STYLE[kind];
  const uploadedByYou = video.uploaderId === user.id;
  const canDelete = uploadedByYou || video.workspaceOwnerId === user.id;
  const facts = [
    { label: "Size", value: formatBytes(video.sizeBytes), icon: HardDrive },
    { label: "Type", value: `${style.label} · ${formatLabel(video.fileName)}`, icon: Tag },
    { label: "Downloads", value: video.downloadCount.toLocaleString("en"), icon: Download },
    { label: "Uploaded", value: formatDate(video.createdAt), title: formatDateTime(video.createdAt), icon: CalendarDays },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href={`/w/${video.workspaceId}`}
        className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {video.workspaceName}
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start">
        <FileThumb
          id={video.id}
          kind={kind}
          label={formatLabel(video.fileName)}
          hasThumbnail={video.hasThumbnail}
          durationSeconds={video.durationSeconds}
          iconClassName="size-14"
          priority
          className="aspect-video rounded-3xl border shadow-sm lg:sticky lg:top-24"
        />

        <article className="rounded-3xl border bg-card p-5 shadow-xs sm:p-7">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", style.chip)}>
            {video.workspaceIsPersonal ? <Lock className="size-3" aria-hidden /> : <Users className="size-3" aria-hidden />}
            {video.workspaceIsPersonal ? "Only you can see this" : `Shared in ${video.workspaceName}`}
          </span>
          {kind === "image" && video.workspaceHasPublicLink ? (
            <span
              className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
              title={`Anyone with ${video.workspaceName}'s public link can see this photo`}
            >
              <Globe className="size-3" aria-hidden />
              Public link
            </span>
          ) : null}
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">{video.title}</h1>

          <div className="mt-3 flex items-center gap-2.5 text-sm">
            <Avatar name={video.uploaderName} size="sm" />
            <span className="text-muted-foreground">
              <span className="font-medium text-foreground">{uploadedByYou ? "You" : video.uploaderName}</span> ·{" "}
              {formatRelativeTime(video.createdAt)}
            </span>
          </div>

          {video.description ? (
            <p className="mt-4 text-pretty whitespace-pre-wrap break-words text-muted-foreground">{video.description}</p>
          ) : null}

          <dl className="mt-6 grid grid-cols-2 gap-2.5">
            {facts.map(({ label, value, title, icon: Icon }) => (
              <div key={label} className="rounded-xl bg-muted/60 px-3 py-2.5">
                <dt className="flex items-center gap-1 text-[0.7rem] text-muted-foreground">
                  <Icon className="size-3" aria-hidden />
                  {label}
                </dt>
                <dd className="mt-0.5 truncate text-sm font-semibold" title={title}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-6">
            <DownloadButton
              file={{
                id: video.id,
                title: video.title,
                fileName: video.fileName,
                mimeType: video.mimeType,
                sizeBytes: video.sizeBytes,
                chunkSize: video.chunkSize,
              }}
            />
            <p className="mt-3 text-xs text-pretty break-words text-muted-foreground">
              Saved as <span className="font-medium text-foreground">{video.fileName}</span>. On a slow connection you
              can also{" "}
              <a href={`/api/videos/${video.id}/download`} download className="underline underline-offset-4 hover:text-foreground">
                let your browser download it
              </a>{" "}
              (it can resume if interrupted).
            </p>
          </div>

          {canDelete ? (
            <div className="mt-6 flex justify-end border-t pt-4">
              <DeleteFileButton fileId={video.id} title={video.title} shared={!video.workspaceIsPersonal} />
            </div>
          ) : null}
        </article>
      </div>
    </div>
  );
}
