import { Globe, ImageOff, Images, LinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { PhotoGallery } from "@/components/share/photo-gallery";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { APP_NAME } from "@/lib/config";
import { gradientFor } from "@/lib/palette";
import { cn } from "@/lib/utils";
import { getSharedGallery, MAX_SHARED_PHOTOS } from "@/lib/videos";

export const metadata: Metadata = {
  title: "Shared photos",
  // Public links are for the people they're sent to, not for search engines.
  robots: { index: false, follow: false },
};

/** A workspace's photos, for anyone with its public link. No account needed. */
export default function SharedPhotosPage({ params }: PageProps<"/s/[code]">) {
  return (
    <Suspense fallback={<GallerySkeleton />}>
      <SharedPhotos params={params} />
    </Suspense>
  );
}

async function SharedPhotos({ params }: { params: PageProps<"/s/[code]">["params"] }) {
  const { code } = await params;
  // Always read the link's current state at request time, never from a saved copy:
  // turning the link off must take effect immediately.
  await connection();
  const gallery = await getSharedGallery(code);
  if (!gallery) return <LinkInactive />;
  const { workspace, photos, truncated } = gallery;

  return (
    <div>
      <header className="relative overflow-hidden rounded-3xl border bg-card shadow-xs">
        <div aria-hidden className={cn("absolute inset-x-0 top-0 h-20 bg-gradient-to-r opacity-25 sm:h-24", gradientFor(workspace.id))} />
        <div className="relative flex flex-col gap-4 p-5 pt-10 sm:flex-row sm:items-end sm:justify-between sm:p-7 sm:pt-14">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Globe className="size-3" aria-hidden />
              Shared with a link
            </span>
            <h1 className="mt-2.5 truncate text-2xl font-semibold tracking-tight sm:text-3xl">{workspace.name}</h1>
            <p className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
              <Avatar name={workspace.ownerName} size="xs" />
              <span>
                Shared by <span className="font-medium text-foreground">{workspace.ownerName}</span> ·{" "}
                {photos.length === 1 ? "1 photo" : `${photos.length.toLocaleString("en")} photos`}
              </span>
            </p>
          </div>
        </div>
      </header>

      {photos.length === 0 ? (
        <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Images className="size-7" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">No photos yet</h2>
          <p className="mt-1 max-w-sm text-pretty text-muted-foreground">
            Photos added to {workspace.name} will show up here. Check back later.
          </p>
        </div>
      ) : (
        <div className="mt-6">
          <PhotoGallery
            code={code}
            photos={photos.map(({ id, title, fileName, sizeBytes, hasThumbnail, viewable }) => ({
              id,
              title,
              fileName,
              sizeBytes,
              hasThumbnail,
              viewable,
            }))}
          />
          {truncated ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Showing the newest {MAX_SHARED_PHOTOS} photos.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function LinkInactive() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span className="grid size-16 place-items-center rounded-2xl bg-muted text-muted-foreground">
        <ImageOff className="size-8" aria-hidden />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">This link isn&apos;t active</h1>
      <p className="mt-2 text-pretty text-muted-foreground">
        The person who shared it may have turned it off or made a new one. Ask them for the current link.
      </p>
      <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-6 h-10 rounded-full px-5")}>
        <LinkIcon aria-hidden />
        Go to {APP_NAME}
      </Link>
    </div>
  );
}

function GallerySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading photos">
      <Skeleton className="h-40 rounded-3xl" />
      <div className="mt-6 grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="aspect-square rounded-xl sm:rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
