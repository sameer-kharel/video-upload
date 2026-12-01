import {
  ArrowRight,
  Download,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Lock,
  Music,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { VideoCard } from "@/components/video-card";
import { NewWorkspaceButton } from "@/components/workspace/new-workspace-button";
import { WorkspaceCard } from "@/components/workspace/workspace-card";
import { formatBytes } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listRecentFiles } from "@/lib/videos";
import { listMyWorkspaces } from "@/lib/workspaces";

export default function HomePage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const user = await getCurrentUser();
  if (!user) return <Landing />;

  const [workspaces, recent] = await Promise.all([listMyWorkspaces(user.id), listRecentFiles(user.id, 6)]);
  const fileCount = workspaces.reduce((sum, w) => sum + w.fileCount, 0);
  const totalBytes = workspaces.reduce((sum, w) => sum + w.totalBytes, 0);
  const sharedCount = workspaces.filter((w) => !w.isPersonal).length;
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;

  const stats = [
    { label: "Workspaces", value: workspaces.length.toLocaleString("en"), icon: Users, tint: "from-indigo-500 to-violet-500" },
    { label: "Files", value: fileCount.toLocaleString("en"), icon: FolderOpen, tint: "from-emerald-500 to-teal-500" },
    { label: "Stored", value: formatBytes(totalBytes), icon: Sparkles, tint: "from-amber-500 to-orange-500" },
  ];

  return (
    <div className="space-y-10 sm:space-y-12">
      <section className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Welcome back,</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{firstName}</h1>
          <p className="mt-2 max-w-xl text-pretty text-muted-foreground">
            {sharedCount === 0
              ? "Your files live in workspaces. Create one to start sharing with friends."
              : "Everything shared with you, in one place."}
          </p>
        </div>
        <Link href="/upload" className={cn(buttonVariants({ size: "lg" }), "bg-brand h-11 rounded-full px-6 text-base text-white shadow-lg shadow-primary/25 hover:opacity-95")}>
          <UploadCloud aria-hidden />
          Upload a file
        </Link>
      </section>

      <section aria-label="Overview" className="grid grid-cols-3 gap-3 sm:gap-4">
        {stats.map(({ label, value, icon: Icon, tint }) => (
          <div key={label} className="rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
            <span className={cn("grid size-9 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm", tint)}>
              <Icon className="size-4" aria-hidden />
            </span>
            <p className="mt-3 truncate text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{value}</p>
            <p className="text-xs text-muted-foreground sm:text-sm">{label}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Workspaces</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Only a workspace&apos;s members can see what&apos;s inside.</p>
          </div>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <WorkspaceCard workspace={workspace} />
            </li>
          ))}
          <li>
            <NewWorkspaceButton />
          </li>
        </ul>
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Recent files</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">The newest files from all your workspaces.</p>
          </div>
        </div>
        {recent.length === 0 ? (
          <div className="relative flex flex-col items-center overflow-hidden rounded-3xl border border-dashed px-6 py-14 text-center">
            <div className="flex -space-x-3" aria-hidden>
              {[
                { icon: Film, tint: "from-indigo-500 to-violet-500", rotate: "-rotate-6" },
                { icon: ImageIcon, tint: "from-emerald-500 to-teal-500", rotate: "rotate-0 -translate-y-2" },
                { icon: Music, tint: "from-amber-500 to-orange-500", rotate: "rotate-6" },
              ].map(({ icon: Icon, tint, rotate }) => (
                <span key={tint} className={cn("grid size-14 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg ring-4 ring-background", tint, rotate)}>
                  <Icon className="size-6" />
                </span>
              ))}
            </div>
            <h3 className="mt-6 text-lg font-semibold">Nothing here yet</h3>
            <p className="mt-1 max-w-sm text-pretty text-muted-foreground">
              Upload a video, photo, song or PDF, or ask a friend to add you to their workspace.
            </p>
            <Link href="/upload" className={cn(buttonVariants({ size: "lg" }), "mt-6 h-10 rounded-full px-5")}>
              Upload your first file
            </Link>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

/* ------------------------------------------------------------------ */
/* Landing page (signed out)                                          */
/* ------------------------------------------------------------------ */

const STEPS = [
  { icon: Users, title: "Create a workspace", text: "One for family, one for the football team, one for your study group." },
  { icon: UserPlus, title: "Invite your people", text: "Add them by username or email, or send an invite link they can open on any phone." },
  { icon: UploadCloud, title: "Share anything", text: "Drop in videos, photos, music or PDFs. Everyone in the workspace can download them." },
];

const FEATURES = [
  { icon: ShieldCheck, title: "Private by default", text: "Files are visible only to the workspace's members. Your Personal space is just for you." },
  { icon: Zap, title: "Fast, with live progress", text: "Big files move in several parts at once, with a clear percentage, speed and time left." },
  { icon: Link2, title: "Invite links", text: "Share one link. New people sign up and land straight in your workspace." },
  { icon: Download, title: "Download anywhere", text: "Phone, tablet or computer. Interrupted downloads can carry on where they stopped." },
];

function PreviewTile({ icon: Icon, tint, title, meta }: { icon: typeof Film; tint: string; title: string; meta: string }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className={cn("grid aspect-[16/10] place-items-center bg-gradient-to-br text-white", tint)}>
        <Icon className="size-6 opacity-90" />
      </div>
      <div className="p-2.5">
        <p className="truncate text-xs font-semibold">{title}</p>
        <p className="truncate text-[0.65rem] text-muted-foreground">{meta}</p>
      </div>
    </div>
  );
}

function ProductPreview() {
  return (
    <div className="relative mx-auto mt-14 max-w-4xl sm:mt-16" aria-hidden>
      <div className="bg-brand absolute -inset-4 -z-10 rounded-[2rem] opacity-25 blur-3xl" />
      <div className="overflow-hidden rounded-2xl border bg-background/80 shadow-2xl backdrop-blur">
        <div className="flex items-center gap-1.5 border-b px-4 py-3">
          <span className="size-2.5 rounded-full bg-rose-400" />
          <span className="size-2.5 rounded-full bg-amber-400" />
          <span className="size-2.5 rounded-full bg-emerald-400" />
          <span className="ml-3 h-5 flex-1 rounded-md bg-muted sm:max-w-64" />
        </div>
        <div className="grid sm:grid-cols-[180px_1fr]">
          <div className="hidden border-r p-3 sm:block">
            {[
              { name: "Personal", icon: Lock, active: false, tint: "from-slate-700 to-slate-900" },
              { name: "Family", icon: Users, active: true, tint: "from-rose-500 to-pink-500" },
              { name: "Football team", icon: Users, active: false, tint: "from-emerald-500 to-teal-500" },
            ].map(({ name, icon: Icon, active, tint }) => (
              <div key={name} className={cn("flex items-center gap-2 rounded-lg px-2 py-2 text-xs", active && "bg-muted font-semibold")}>
                <span className={cn("grid size-6 place-items-center rounded-md bg-gradient-to-br text-white", tint)}>
                  <Icon className="size-3" />
                </span>
                {name}
              </div>
            ))}
          </div>
          <div className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold">Family</span>
              <span className="flex -space-x-1.5">
                {["from-indigo-500 to-violet-500", "from-amber-500 to-orange-500", "from-sky-500 to-cyan-500"].map((tint) => (
                  <span key={tint} className={cn("size-5 rounded-full bg-gradient-to-br ring-2 ring-background", tint)} />
                ))}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <PreviewTile icon={Film} tint="from-indigo-500 to-violet-500" title="Wedding highlights" meta="Video · 4:32" />
              <PreviewTile icon={ImageIcon} tint="from-emerald-500 to-teal-500" title="Trip photos" meta="Photo · 3.1 MB" />
              <PreviewTile icon={Music} tint="from-amber-500 to-orange-500" title="Grandpa's song" meta="Audio · 3:05" />
              <PreviewTile icon={FileText} tint="from-rose-500 to-red-500" title="Recipes" meta="PDF · 820 KB" />
              <PreviewTile icon={Film} tint="from-fuchsia-500 to-purple-500" title="Birthday party" meta="Video · 12:10" />
              <PreviewTile icon={ImageIcon} tint="from-sky-500 to-blue-500" title="Old family album" meta="Photo · 5.6 MB" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Landing() {
  return (
    <div className="-mt-6 sm:-mt-10">
      <section className="relative pt-12 pb-8 text-center sm:pt-20">
        <div className="bg-grid pointer-events-none absolute inset-x-0 -top-10 -z-10 h-[560px]" aria-hidden />
        <div className="bg-brand animate-float pointer-events-none absolute top-10 -left-24 -z-10 size-72 rounded-full opacity-20 blur-3xl" aria-hidden />
        <div className="bg-brand animate-float pointer-events-none absolute top-40 -right-24 -z-10 size-72 rounded-full opacity-20 blur-3xl [animation-delay:-4s]" aria-hidden />

        <span className="inline-flex animate-in items-center gap-1.5 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur duration-700 fade-in">
          <Sparkles className="size-3.5 text-primary" aria-hidden />
          Private workspaces for your people
        </span>
        <h1 className="mx-auto mt-6 max-w-3xl animate-in text-4xl font-semibold tracking-tight text-balance duration-700 fade-in slide-in-from-bottom-3 sm:text-6xl">
          Share files with <span className="text-brand">the people you choose</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl animate-in text-lg text-pretty text-muted-foreground duration-700 fade-in slide-in-from-bottom-4">
          Upload a video, photo, song or PDF into a workspace. Only the people in that workspace can see and download it.
        </p>
        <div className="mt-8 flex animate-in flex-col justify-center gap-3 duration-700 fade-in slide-in-from-bottom-5 sm:flex-row">
          <Link
            href="/signup"
            className={cn(buttonVariants({ size: "lg" }), "bg-brand h-12 rounded-full px-7 text-base text-white shadow-lg shadow-primary/30 hover:opacity-95")}
          >
            Create an account
            <ArrowRight aria-hidden />
          </Link>
          <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full bg-background/70 px-7 text-base")}>
            Log in
          </Link>
        </div>
        <ProductPreview />
      </section>

      <section className="mt-16 sm:mt-24">
        <p className="text-center text-sm font-semibold tracking-wide text-primary uppercase">How it works</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight sm:text-3xl">Three steps, then just share</h2>
        <ol className="mt-10 grid gap-4 sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="relative rounded-2xl border bg-card p-6 shadow-xs">
              <span className="absolute top-5 right-5 text-4xl font-bold text-muted/80 tabular-nums">{i + 1}</span>
              <span className="bg-brand grid size-11 place-items-center rounded-xl text-white shadow-md shadow-primary/20">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-5 font-semibold">{title}</h3>
              <p className="mt-1.5 text-sm text-pretty text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-16 sm:mt-24">
        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-4 rounded-2xl border bg-card p-6 shadow-xs">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-pretty text-muted-foreground">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-brand relative mt-16 overflow-hidden rounded-3xl px-6 py-12 text-center text-white sm:mt-24 sm:py-16">
        <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <h2 className="relative text-2xl font-semibold tracking-tight text-balance sm:text-4xl">Start sharing in a minute</h2>
        <p className="relative mx-auto mt-3 max-w-md text-pretty text-white/85">
          Make an account, create a workspace, and send the invite link to your people.
        </p>
        <Link
          href="/signup"
          className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "relative mt-8 h-12 rounded-full bg-white px-7 text-base text-indigo-700 hover:bg-white/90")}
        >
          Get started
          <ArrowRight aria-hidden />
        </Link>
      </section>
    </div>
  );
}
