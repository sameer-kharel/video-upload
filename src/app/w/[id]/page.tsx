import { ChevronLeft, ChevronRight, FolderOpen, UploadCloud, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { VideoGridSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { VideoCard } from "@/components/video-card";
import { ShareDialog } from "@/components/workspace/share-dialog";
import { WorkspaceHeader } from "@/components/workspace/workspace-header";
import { getRequestOrigin } from "@/lib/origin";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { countPhotos, listWorkspaceFiles, type FileFilter } from "@/lib/videos";
import { getMembership, listMembers } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Workspace" };

const FILTERS: { value: FileFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "video", label: "Videos" },
  { value: "image", label: "Photos" },
  { value: "audio", label: "Audio" },
  { value: "other", label: "Documents & other" },
];

export default function WorkspacePage({ params, searchParams }: PageProps<"/w/[id]">) {
  return (
    <Suspense fallback={<VideoGridSkeleton />}>
      <WorkspaceView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function WorkspaceView({
  params,
  searchParams,
}: {
  params: PageProps<"/w/[id]">["params"];
  searchParams: PageProps<"/w/[id]">["searchParams"];
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${id}`)}`);
  const workspace = await getMembership(user.id, id);
  if (!workspace) notFound();

  const { page: rawPage, type: rawType } = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(String(rawPage ?? "1"), 10) || 1));
  const filter = FILTERS.find((f) => f.value === rawType)?.value ?? "all";
  const [{ items, hasMore }, members, photoCount, origin] = await Promise.all([
    listWorkspaceFiles(id, page, filter),
    listMembers(id),
    countPhotos(id),
    getRequestOrigin(),
  ]);

  const hrefFor = (next: { page?: number; type?: FileFilter }) => {
    const query = new URLSearchParams();
    const type = next.type ?? filter;
    if (type !== "all") query.set("type", type);
    if ((next.page ?? 1) > 1) query.set("page", String(next.page));
    const qs = query.toString();
    return qs ? `/w/${id}?${qs}` : `/w/${id}`;
  };

  return (
    <div>
      <WorkspaceHeader
        id={id}
        name={workspace.name}
        isPersonal={workspace.isPersonal}
        role={workspace.role}
        memberNames={members.map((m) => m.name)}
        memberCount={members.length}
        publicLink={Boolean(workspace.publicLinkCode)}
        actions={
          <>
            <ShareDialog
              workspace={{ id, name: workspace.name, isPersonal: workspace.isPersonal }}
              isOwner={workspace.role === "owner"}
              memberCount={members.length}
              photoCount={photoCount}
              publicCode={workspace.publicLinkCode}
              origin={origin}
              className="flex-1 sm:flex-none"
            />
            {!workspace.isPersonal ? (
              <Link href={`/w/${id}/members`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 flex-1 rounded-full px-4 sm:flex-none")}>
                <UserPlus aria-hidden />
                {workspace.role === "owner" ? "Members & invite" : "Members"}
              </Link>
            ) : null}
            <Link
              href={`/upload?w=${id}`}
              className={cn(buttonVariants({ size: "lg" }), "bg-brand h-10 flex-1 rounded-full px-5 text-white shadow-md shadow-primary/25 hover:opacity-95 sm:flex-none")}
            >
              <UploadCloud aria-hidden />
              Upload here
            </Link>
          </>
        }
      />

      <nav aria-label="Filter by type" className="-mx-4 mt-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2">
          {FILTERS.map(({ value, label }) => {
            const active = value === filter;
            return (
              <li key={value}>
                <Link
                  href={hrefFor({ type: value, page: 1 })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors",
                    active ? "border-transparent bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {items.length === 0 ? (
        <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            <FolderOpen className="size-7" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">
            {filter !== "all" ? "Nothing of this type yet" : page === 1 ? "No files here yet" : "Nothing on this page"}
          </h2>
          <p className="mt-1 max-w-sm text-pretty text-muted-foreground">
            {filter !== "all"
              ? "Try another filter, or upload something."
              : page > 1
                ? "You've reached the end of the list."
                : workspace.isPersonal
                  ? "Files you upload here are only visible to you."
                  : "Upload a file and everyone in this workspace can download it."}
          </p>
          <Link href={page > 1 ? hrefFor({ page: 1 }) : `/upload?w=${id}`} className={cn(buttonVariants({ size: "lg" }), "mt-6 h-10 rounded-full px-5")}>
            {page > 1 ? "Back to the newest files" : "Upload a file"}
          </Link>
        </div>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((video) => (
            <li key={video.id}>
              <VideoCard video={video} />
            </li>
          ))}
        </ul>
      )}

      {page > 1 || hasMore ? (
        <nav aria-label="Pages" className="mt-10 flex items-center justify-between gap-4">
          {page > 1 ? (
            <Link href={hrefFor({ page: page - 1 })} className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
              <ChevronLeft aria-hidden />
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">Page {page}</span>
          {hasMore ? (
            <Link href={hrefFor({ page: page + 1 })} className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
              Older
              <ChevronRight aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
