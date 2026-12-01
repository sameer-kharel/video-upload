import { Download, FolderOpen, ShieldCheck, Upload, Users } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { VideoGridSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { VideoCard } from "@/components/video-card";
import { NewWorkspaceButton } from "@/components/workspace/new-workspace-button";
import { WorkspaceCard } from "@/components/workspace/workspace-card";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listRecentFiles } from "@/lib/videos";
import { listMyWorkspaces } from "@/lib/workspaces";

export default function HomePage() {
  return (
    <Suspense fallback={<VideoGridSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const user = await getCurrentUser();
  if (!user) return <Landing />;

  const [workspaces, recent] = await Promise.all([listMyWorkspaces(user.id), listRecentFiles(user.id, 6)]);

  return (
    <div className="space-y-12">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Workspaces</h1>
            <p className="mt-1 max-w-xl text-pretty text-muted-foreground">
              Each workspace has its own files and people. Only its members can see what&apos;s inside.
            </p>
          </div>
          <NewWorkspaceButton />
        </div>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <WorkspaceCard workspace={workspace} />
            </li>
          ))}
        </ul>
        {workspaces.length === 1 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Want to share with friends? Create a workspace, then add them by username or email, or send an invite
            link.
          </p>
        ) : null}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Recent files</h2>
            <p className="mt-1 text-muted-foreground">The newest files from all your workspaces.</p>
          </div>
          <Link href="/upload" className={buttonVariants({ variant: "outline" })}>
            <Upload aria-hidden />
            Upload a file
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
              <FolderOpen className="size-6" aria-hidden />
            </span>
            <h3 className="mt-4 text-lg font-semibold">Nothing here yet</h3>
            <p className="mt-1 max-w-sm text-muted-foreground">
              Upload a file, or ask a friend to add you to their workspace.
            </p>
            <Link href="/upload" className={cn(buttonVariants(), "mt-6")}>
              Upload your first file
            </Link>
          </div>
        ) : (
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((video) => (
              <li key={video.id}>
                <VideoCard video={video} showWorkspace />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const FEATURES = [
  {
    icon: Users,
    title: "Workspaces for your people",
    text: "Create a workspace for family, friends or a team. Add people by username or email, or share an invite link.",
  },
  {
    icon: Download,
    title: "Fast uploads and downloads",
    text: "Any file: videos, photos, music, PDFs. Big files move in several parts at once, with live progress.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default",
    text: "Your Personal workspace is just for you. Files in a workspace are visible only to its members.",
  },
];

function Landing() {
  return (
    <section className="mx-auto max-w-4xl py-6 text-center sm:py-12">
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
        <ShieldCheck className="size-3.5 text-primary" aria-hidden />
        Private workspaces
      </span>
      <h1 className="mx-auto mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        Share files with the people you choose
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-lg text-pretty text-muted-foreground">
        Upload a video, photo, song or PDF into a workspace. Only the people in that workspace can see and download
        it.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/signup" className={cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base")}>
          Create an account
        </Link>
        <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-6 text-base")}>
          Log in
        </Link>
      </div>
      <ul className="mt-16 grid gap-4 text-left sm:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-xl border bg-card p-5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-4.5" aria-hidden />
            </span>
            <h2 className="mt-4 font-medium">{title}</h2>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
