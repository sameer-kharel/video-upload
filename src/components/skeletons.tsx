import { Skeleton } from "@/components/ui/skeleton";

export function VideoGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading videos">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-8 w-36" />
      </div>
      <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="overflow-hidden rounded-xl border">
            <Skeleton className="aspect-video rounded-none" />
            <div className="space-y-2 p-4">
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
              <div className="flex justify-between pt-3">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-7 w-24" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function VideoDetailSkeleton() {
  return (
    <div className="mx-auto max-w-3xl" aria-busy="true" aria-label="Loading video">
      <Skeleton className="h-4 w-24" />
      <div className="mt-4 overflow-hidden rounded-2xl border">
        <Skeleton className="h-40 rounded-none" />
        <div className="space-y-4 p-6 sm:p-8">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
          <Skeleton className="h-12 w-56" />
        </div>
      </div>
    </div>
  );
}

export function UploadFormSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading upload form">
      <Skeleton className="h-52 rounded-xl" />
      <div className="space-y-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-9" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-10 w-36" />
    </div>
  );
}
