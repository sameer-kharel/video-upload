// Makes a small preview picture (and reads the length) of a photo or video in the
// browser, right after the user picks it. Nothing is uploaded for this: only the
// result is sent along with the file's details. Anything unsupported → no preview.

const MAX_SIDE = 640;
const MAX_LENGTH = 240_000; // data URL characters (~180 KB)

export type FilePreview = { thumbnail: string | null; durationSeconds: number | null };

const NONE: FilePreview = { thumbnail: null, durationSeconds: null };

function once(target: HTMLMediaElement | HTMLImageElement, event: string, timeoutMs: number) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => cleanup(new Error("timeout")), timeoutMs);
    const onEvent = () => cleanup();
    const onError = () => cleanup(new Error("could not decode"));
    function cleanup(error?: Error) {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener("error", onError);
      if (error) reject(error);
      else resolve();
    }
    target.addEventListener(event, onEvent, { once: true });
    target.addEventListener("error", onError, { once: true });
  });
}

function draw(source: CanvasImageSource, width: number, height: number): string | null {
  if (!width || !height) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.72, 0.5, 0.35]) {
    let url = canvas.toDataURL("image/webp", quality);
    if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= MAX_LENGTH) return url;
  }
  return null;
}

async function imagePreview(file: File): Promise<FilePreview> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await once(image, "load", 8000);
    return { thumbnail: draw(image, image.naturalWidth, image.naturalHeight), durationSeconds: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function mediaPreview(file: File, withPicture: boolean): Promise<FilePreview> {
  const url = URL.createObjectURL(file);
  const media = document.createElement(withPicture ? "video" : "audio");
  try {
    media.muted = true;
    media.preload = withPicture ? "auto" : "metadata";
    if (media instanceof HTMLVideoElement) media.playsInline = true;
    media.src = url;
    await once(media, withPicture ? "loadeddata" : "loadedmetadata", 10_000);
    const duration = Number.isFinite(media.duration) && media.duration > 0 ? Math.round(media.duration) : null;
    if (!(media instanceof HTMLVideoElement)) return { thumbnail: null, durationSeconds: duration };

    // A frame a little way in usually says more than the very first (often black) one.
    const target = duration ? Math.min(duration * 0.1, 3) : 0;
    if (target > 0.05) {
      media.currentTime = target;
      await once(media, "seeked", 6000).catch(() => {});
    }
    return { thumbnail: draw(media, media.videoWidth, media.videoHeight), durationSeconds: duration };
  } finally {
    media.removeAttribute("src");
    media.load();
    URL.revokeObjectURL(url);
  }
}

export async function makePreview(file: File): Promise<FilePreview> {
  try {
    const type = file.type.toLowerCase();
    if (type.startsWith("image/") && !/heic|heif|tiff/.test(type)) return await imagePreview(file);
    if (type.startsWith("video/") || /\.(mp4|m4v|mov|webm)$/i.test(file.name)) return await mediaPreview(file, true);
    if (type.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name)) {
      return await mediaPreview(file, false);
    }
  } catch {
    // Unsupported format or codec: no preview, the upload still works.
  }
  return NONE;
}
