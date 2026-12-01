// File-type helpers. Any file type can be uploaded; these only pick a sensible
// content type, an icon and a label. Shared by the browser and the server.

export const MiB = 1024 * 1024;

export const FILE_TYPES_LABEL = "Any file: videos, photos, music, PDFs, documents…";

const MIME_BY_EXTENSION: Record<string, string> = {
  // video
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  // images
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  svg: "image/svg+xml",
  // audio
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
  // documents
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  // archives & apps
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  apk: "application/vnd.android.package-archive",
};

export type FileKind = "video" | "image" | "audio" | "pdf" | "document" | "archive" | "other";

export function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase();
}

/** Prefer the type the browser reports; otherwise guess from the extension. */
export function resolveMimeType(fileName: string, reported?: string | null): string {
  if (reported && /^[\w.+-]+\/[\w.+-]+$/.test(reported)) return reported.toLowerCase();
  return MIME_BY_EXTENSION[getExtension(fileName)] ?? "application/octet-stream";
}

export function fileKind(fileName: string, mimeType?: string | null): FileKind {
  const mime = resolveMimeType(fileName, mimeType);
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  if (/zip|rar|7z|tar|gzip|android/.test(mime)) return "archive";
  if (mime.startsWith("text/") || /word|excel|sheet|powerpoint|presentation|json/.test(mime)) return "document";
  return "other";
}

/** Short badge text: "MP4", "PDF", or "FILE" when there's no extension. */
export function formatLabel(fileName: string): string {
  const ext = getExtension(fileName);
  return ext && ext.length <= 5 ? ext.toUpperCase() : "FILE";
}

/** "my_holiday-2024.mp4" → "my holiday-2024" */
export function titleFromFileName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return base.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** Returns a message for the user, or null when the file can be uploaded. */
export function validateFile(file: { name: string; size: number }, maxBytes: number): string | null {
  if (file.size === 0) return "That file is empty.";
  if (file.size > maxBytes) {
    return `That file is too large. The limit is ${Math.floor(maxBytes / MiB)} MB.`;
  }
  return null;
}
