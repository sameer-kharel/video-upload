import { File, FileArchive, FileText, Film, Image, Music } from "lucide-react";
import type { FileKind } from "@/lib/file-types";

const ICONS: Record<FileKind, typeof File> = {
  video: Film,
  image: Image,
  audio: Music,
  pdf: FileText,
  document: FileText,
  archive: FileArchive,
  other: File,
};

export function FileIcon({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon className={className} aria-hidden />;
}
