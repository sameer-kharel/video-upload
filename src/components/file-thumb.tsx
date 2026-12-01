import Image from "next/image";
import { FileIcon } from "@/components/file-icon";
import type { FileKind } from "@/lib/file-types";
import { formatDuration, KIND_STYLE } from "@/lib/palette";
import { cn } from "@/lib/utils";

/**
 * A file's preview: the real picture when there is one (photos, videos), otherwise
 * a soft gradient in the file type's color with a big icon.
 */
export function FileThumb({
  id,
  kind,
  label,
  hasThumbnail,
  durationSeconds,
  className,
  iconClassName = "size-9",
  priority = false,
}: {
  id: string;
  kind: FileKind;
  label?: string;
  hasThumbnail: boolean;
  durationSeconds?: number | null;
  className?: string;
  iconClassName?: string;
  priority?: boolean;
}) {
  const style = KIND_STYLE[kind];
  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-br", style.wash, className)}>
      {hasThumbnail ? (
        <Image
          src={`/api/videos/${id}/thumbnail`}
          alt=""
          fill
          unoptimized
          priority={priority}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          <span
            className={cn(
              "grid place-items-center rounded-2xl bg-gradient-to-br p-4 text-white shadow-lg ring-1 ring-white/20 transition-transform duration-300 group-hover:scale-105",
              style.solid,
            )}
          >
            <FileIcon kind={kind} className={iconClassName} />
          </span>
        </div>
      )}
      {label ? (
        <span className="absolute top-3 left-3 rounded-full bg-background/90 px-2 py-0.5 text-[0.7rem] font-semibold tracking-wide shadow-sm backdrop-blur">
          {label}
        </span>
      ) : null}
      {durationSeconds ? (
        <span className="absolute right-3 bottom-3 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.7rem] font-medium text-white tabular-nums">
          {formatDuration(durationSeconds)}
        </span>
      ) : null}
    </div>
  );
}
