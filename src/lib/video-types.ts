// Which files count as videos. Shared by the upload form (browser) and the API (server).

export const MiB = 1024 * 1024;

export const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "mkv", "m4v", "avi"] as const;
export type VideoExtension = (typeof VIDEO_EXTENSIONS)[number];

const MIME_BY_EXTENSION: Record<VideoExtension, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  m4v: "video/x-m4v",
  avi: "video/x-msvideo",
};

/** Value for `<input type="file" accept>`. */
export const VIDEO_ACCEPT = [...VIDEO_EXTENSIONS.map((ext) => `.${ext}`), "video/*"].join(",");

/** "MP4, MOV, WebM, MKV, M4V or AVI" */
export const VIDEO_FORMATS_LABEL = "MP4, MOV, WebM, MKV, M4V or AVI";

export function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase();
}

export function isAllowedVideoFile(fileName: string): boolean {
  return (VIDEO_EXTENSIONS as readonly string[]).includes(getExtension(fileName));
}

/** Prefer the browser-reported type when it is a video type, else derive it from the extension. */
export function resolveMimeType(fileName: string, reported?: string | null): string {
  if (reported && reported.startsWith("video/")) return reported;
  const ext = getExtension(fileName);
  return ext in MIME_BY_EXTENSION ? MIME_BY_EXTENSION[ext as VideoExtension] : "application/octet-stream";
}

/** "my_holiday-2024.mp4" → "my holiday 2024" */
export function titleFromFileName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return base.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** Returns a message for the user, or null when the file is acceptable. */
export function validateVideoFile(file: { name: string; size: number }, maxBytes: number): string | null {
  if (!isAllowedVideoFile(file.name)) {
    return `That file isn't a supported video. Choose ${VIDEO_FORMATS_LABEL}.`;
  }
  if (file.size === 0) return "That file is empty.";
  if (file.size > maxBytes) {
    return `That video is too large. The limit is ${Math.floor(maxBytes / MiB)} MB.`;
  }
  return null;
}
