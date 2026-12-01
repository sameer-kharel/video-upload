import { ChevronLeft, ChevronRight, Download, FolderOpen, ShieldCheck, Upload, UploadCloud } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { VideoGridSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { VideoCard } from "@/components/video-card";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listReadyVideos } from "@/lib/videos";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<VideoGridSkeleton />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}

async function Home({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) return <Landing />;

  const { page: rawPage } = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(String(rawPage ?? "1"), 10) || 1));
  const { items, hasMore } = await listReadyVideos(page);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Files</h1>
          <p className="mt-1 text-muted-foreground">Everything shared with the group, newest first.</p>
        </div>
        <Link href="/upload" className={buttonVariants()}>
          <Upload aria-hidden />
          Upload a file
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState firstPage={page === 1} />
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
            <Link href={page === 2 ? "/" : `/?page=${page - 1}`} className={buttonVariants({ variant: "outline" })}>
              <ChevronLeft aria-hidden />
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">Page {page}</span>
          {hasMore ? (
            <Link href={`/?page=${page + 1}`} className={buttonVariants({ variant: "outline" })}>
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

function EmptyState({ firstPage }: { firstPage: boolean }) {
  return (
    <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed px-6 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
        <FolderOpen className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-semibold">{firstPage ? "Nothing shared yet" : "Nothing on this page"}</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">
        {firstPage ? "Be the first to share something with the group." : "You've reached the end of the list."}
      </p>
      <Link href={firstPage ? "/upload" : "/"} className={cn(buttonVariants(), "mt-6")}>
        {firstPage ? "Upload the first file" : "Back to the newest files"}
      </Link>
    </div>
  );
}

const FEATURES = [
  {
    icon: UploadCloud,
    title: "Any file, big or small",
    text: "Videos, photos, music, PDFs, any file. Big ones are sent in small pieces and retried, so a shaky connection won't ruin your upload.",
  },
  {
    icon: Download,
    title: "One-click downloads",
    text: "Every file gets its own page and a download button. Interrupted downloads can pick up where they stopped.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default",
    text: "Only signed-in members can browse and download. Files are kept in a private Telegram group.",
  },
];

function Landing() {
  return (
    <section className="mx-auto max-w-4xl py-6 text-center sm:py-12">
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
        <ShieldCheck className="size-3.5 text-primary" aria-hidden />
        Private to your group
      </span>
      <h1 className="mx-auto mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        Share files with your group
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-lg text-pretty text-muted-foreground">
        Upload a video, photo, song or PDF once. Everyone you invite can find it and download it whenever they need it.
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
