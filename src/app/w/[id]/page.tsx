import { ChevronLeft, ChevronRight, FolderOpen, Upload, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { VideoGridSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { VideoCard } from "@/components/video-card";
import { WorkspaceHeader } from "@/components/workspace/workspace-header";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listWorkspaceFiles } from "@/lib/videos";
import { getMembership, listMembers } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Workspace" };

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

  const { page: rawPage } = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(String(rawPage ?? "1"), 10) || 1));
  const [{ items, hasMore }, members] = await Promise.all([listWorkspaceFiles(id, page), listMembers(id)]);

  return (
    <div>
      <WorkspaceHeader
        name={workspace.name}
        isPersonal={workspace.isPersonal}
        role={workspace.role}
        memberCount={members.length}
        actions={
          <>
            {!workspace.isPersonal ? (
              <Link href={`/w/${id}/members`} className={buttonVariants({ variant: "outline" })}>
                <UserPlus aria-hidden />
                {workspace.role === "owner" ? "Members & invite" : "Members"}
              </Link>
            ) : null}
            <Link href={`/upload?w=${id}`} className={buttonVariants()}>
              <Upload aria-hidden />
              Upload here
            </Link>
          </>
        }
      />

      {!workspace.isPersonal ? (
        <div className="mt-5 flex items-center gap-2">
          <div className="flex -space-x-2">
            {members.slice(0, 6).map((member) => (
              <span
                key={member.id}
                title={`${member.name} (@${member.username})`}
                className="grid size-8 place-items-center rounded-full border-2 border-background bg-primary/10 text-xs font-semibold text-primary"
              >
                {member.name.trim().slice(0, 1).toUpperCase() || "?"}
              </span>
            ))}
          </div>
          {members.length > 6 ? <span className="text-sm text-muted-foreground">+{members.length - 6}</span> : null}
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
            <FolderOpen className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">{page === 1 ? "No files here yet" : "Nothing on this page"}</h2>
          <p className="mt-1 max-w-sm text-muted-foreground">
            {page === 1
              ? workspace.isPersonal
                ? "Files you upload here are only visible to you."
                : "Upload a file and everyone in this workspace can download it."
              : "You've reached the end of the list."}
          </p>
          <Link href={page === 1 ? `/upload?w=${id}` : `/w/${id}`} className={cn(buttonVariants(), "mt-6")}>
            {page === 1 ? "Upload a file" : "Back to the newest files"}
          </Link>
        </div>
      ) : (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
            <Link
              href={page === 2 ? `/w/${id}` : `/w/${id}?page=${page - 1}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <ChevronLeft aria-hidden />
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">Page {page}</span>
          {hasMore ? (
            <Link href={`/w/${id}?page=${page + 1}`} className={buttonVariants({ variant: "outline" })}>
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
