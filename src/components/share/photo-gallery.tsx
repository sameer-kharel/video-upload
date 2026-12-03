"use client";

import { Dialog } from "@base-ui/react/dialog";
import { AlertCircle, ChevronLeft, ChevronRight, Download, ImageIcon, Loader2, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/file-types";
import { cn } from "@/lib/utils";

export type GalleryPhoto = {
  id: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  hasThumbnail: boolean;
  viewable: boolean;
};

const photoUrl = (code: string, id: string) => `/api/s/${code}/photos/${id}`;
const thumbUrl = (code: string, id: string) => `/api/s/${code}/photos/${id}/thumbnail`;

/** The grid of photos on a public link, and a full-screen viewer. */
export function PhotoGallery({ code, photos }: { code: string; photos: GalleryPhoto[] }) {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-4 xl:grid-cols-5">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <button
              type="button"
              onClick={() => setOpen(index)}
              className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/60 sm:rounded-2xl"
              aria-label={`Open ${photo.title}`}
            >
              {photo.hasThumbnail ? (
                <Image
                  src={thumbUrl(code, photo.id)}
                  alt={photo.title}
                  fill
                  unoptimized
                  sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              ) : (
                <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-emerald-500/15 to-teal-500/10">
                  <span className="flex flex-col items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <ImageIcon className="size-8" aria-hidden />
                    <span className="text-xs font-semibold tracking-wide">{formatLabel(photo.fileName)}</span>
                  </span>
                </span>
              )}
              <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2.5 pt-8 pb-2 text-left text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <span className="line-clamp-1">{photo.title}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Viewer code={code} photos={photos} index={open} onIndexChange={setOpen} />
    </>
  );
}

function Viewer({
  code,
  photos,
  index,
  onIndexChange,
}: {
  code: string;
  photos: GalleryPhoto[];
  index: number | null;
  onIndexChange: (index: number | null) => void;
}) {
  const photo = index === null ? null : photos[index];
  const count = photos.length;

  const go = useCallback(
    (step: 1 | -1) => {
      if (index === null || count < 2) return;
      onIndexChange((index + step + count) % count);
    },
    [index, count, onIndexChange],
  );

  // Arrow keys move between photos (Escape is handled by the dialog). Listened for
  // in the capture phase: the dialog stops key events before they bubble up.
  useEffect(() => {
    if (index === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, go]);

  // Fetch the neighbours in the background so the next swipe is instant.
  useEffect(() => {
    if (index === null || count < 2) return;
    for (const near of [photos[(index + 1) % count], photos[(index - 1 + count) % count]]) {
      if (near.viewable) new window.Image().src = photoUrl(code, near.id);
    }
  }, [index, count, photos, code]);

  // Swipe left/right on phones.
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  return (
    <Dialog.Root open={photo !== null} onOpenChange={(next) => !next && onIndexChange(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[70] bg-black transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          className="fixed inset-0 z-[70] flex flex-col text-white outline-none transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0"
          onTouchStart={(event) => {
            const touch = event.touches[0];
            touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(touch.clientY - start.y)) go(dx < 0 ? 1 : -1);
          }}
        >
          {photo && index !== null ? (
            <>
              <div className="flex items-center gap-3 px-3 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2 sm:px-5">
                <div className="min-w-0 flex-1">
                  <Dialog.Title className="truncate text-sm font-medium sm:text-base">{photo.title}</Dialog.Title>
                  <Dialog.Description className="text-xs text-white/60 tabular-nums">
                    {index + 1} of {count} · {formatBytes(photo.sizeBytes)}
                  </Dialog.Description>
                </div>
                <a
                  href={`${photoUrl(code, photo.id)}?download=1`}
                  download={photo.fileName}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium transition-colors hover:bg-white/20"
                >
                  <Download className="size-4" aria-hidden />
                  <span className="max-sm:sr-only">Download</span>
                </a>
                <Dialog.Close
                  className="grid size-10 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
                  aria-label="Close"
                >
                  <X className="size-5" aria-hidden />
                </Dialog.Close>
              </div>

              <div className="relative min-h-0 flex-1">
                <Stage key={photo.id} code={code} photo={photo} />
                {count > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => go(-1)}
                      aria-label="Previous photo"
                      className="absolute top-1/2 left-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 backdrop-blur transition-colors hover:bg-black/60 max-sm:hidden sm:left-4"
                    >
                      <ChevronLeft className="size-6" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => go(1)}
                      aria-label="Next photo"
                      className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 backdrop-blur transition-colors hover:bg-black/60 max-sm:hidden sm:right-4"
                    >
                      <ChevronRight className="size-6" aria-hidden />
                    </button>
                  </>
                ) : null}
              </div>

              {count > 1 ? (
                <p className="pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2 text-center text-xs text-white/50 sm:hidden">
                  Swipe to see more
                </p>
              ) : (
                <div className="h-3" />
              )}
            </>
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One photo, full size: the small preview shows at once, the original fades in over it. */
function Stage({ code, photo }: { code: string; photo: GalleryPhoto }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">(photo.viewable ? "loading" : "failed");
  const [attempt, setAttempt] = useState(0);

  return (
    <div className="absolute inset-0 mx-2 sm:mx-20">
      {photo.hasThumbnail && state !== "loaded" ? (
        <Image
          src={thumbUrl(code, photo.id)}
          alt=""
          fill
          unoptimized
          sizes="100vw"
          className={cn("object-contain", state === "loading" && "blur-sm")}
        />
      ) : null}
      {photo.viewable ? (
        <Image
          key={attempt}
          src={attempt ? `${photoUrl(code, photo.id)}?try=${attempt}` : photoUrl(code, photo.id)}
          alt={photo.title}
          fill
          unoptimized
          sizes="100vw"
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
          className={cn("object-contain transition-opacity duration-300", state === "loaded" ? "opacity-100" : "opacity-0")}
        />
      ) : null}

      {state === "loading" ? (
        <span className="absolute inset-0 grid place-items-center" aria-live="polite">
          <span className="inline-flex items-center gap-2 rounded-full bg-black/50 px-3 py-1.5 text-xs backdrop-blur">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Loading full size…
          </span>
        </span>
      ) : null}

      {state === "failed" ? (
        <div className="absolute inset-x-0 bottom-6 flex justify-center px-4">
          <div className="flex max-w-sm items-center gap-3 rounded-2xl bg-black/70 px-4 py-3 text-sm backdrop-blur">
            <AlertCircle className="size-5 shrink-0 text-white/70" aria-hidden />
            <p className="text-pretty">
              {photo.viewable ? (
                <>
                  Couldn&apos;t load this photo.{" "}
                  <button
                    type="button"
                    className="font-medium underline underline-offset-4"
                    onClick={() => {
                      setState("loading");
                      setAttempt((n) => n + 1);
                    }}
                  >
                    Try again
                  </button>
                </>
              ) : (
                `${formatLabel(photo.fileName)} photos can't be shown in the browser. Download it to see it.`
              )}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
