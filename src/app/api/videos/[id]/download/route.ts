import { contentDisposition, handleRoute, requireUser } from "@/lib/http";
import { parseRange } from "@/lib/range";
import { getDownloadableVideo, openVideoStream, recordDownload } from "@/lib/videos";

// Vercel Hobby allows 300 s with Fluid compute (Pro: up to 800). Range support
// lets the browser resume a download that gets cut off. (Must be a literal.)
export const maxDuration = 300;

type Context = { params: Promise<{ id: string }> };

async function planDownload(request: Request, { params }: Context) {
  const user = await requireUser(request);
  const { id } = await params;
  const { video, chunks } = await getDownloadableVideo(id, user.id);

  const etag = `"${video.id}"`;
  const lastModified = (video.completedAt ?? video.createdAt).toUTCString();
  // If-Range: only honour Range when the client's copy is this exact file.
  const ifRange = request.headers.get("if-range");
  const rangeHeader =
    ifRange && ifRange !== etag && ifRange !== lastModified ? null : request.headers.get("range");
  const range = parseRange(rangeHeader, video.sizeBytes);

  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    ETag: etag,
    "Last-Modified": lastModified,
    "X-Content-Type-Options": "nosniff",
    // Any file type can be uploaded (HTML, SVG…): never let one run as a page on our site.
    "Content-Security-Policy": "sandbox",
  });

  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${video.sizeBytes}`);
    return { status: 416, headers, video, chunks, span: null };
  }

  const span = range ?? { start: 0, end: video.sizeBytes - 1 };
  headers.set("Content-Type", video.mimeType);
  headers.set("Content-Length", String(span.end - span.start + 1));
  headers.set("Content-Disposition", contentDisposition(video.fileName));
  if (range) headers.set("Content-Range", `bytes ${span.start}-${span.end}/${video.sizeBytes}`);

  return { status: range ? 206 : 200, headers, video, chunks, span };
}

/** Streams the video's chunks from Telegram, in order, as one file. */
export function GET(request: Request, context: Context) {
  return handleRoute(async () => {
    const plan = await planDownload(request, context);
    if (!plan.span) return new Response(null, { status: plan.status, headers: plan.headers });

    const body = await openVideoStream(plan.chunks, plan.video.chunkSize, plan.span);
    if (plan.span.start === 0) {
      await recordDownload(plan.video.id).catch((error: unknown) =>
        console.error("Couldn't count the download:", error),
      );
    }
    return new Response(body, { status: plan.status, headers: plan.headers });
  });
}

/** Same headers as GET, no body — download managers use this before resuming. */
export function HEAD(request: Request, context: Context) {
  return handleRoute(async () => {
    const plan = await planDownload(request, context);
    return new Response(null, { status: plan.status, headers: plan.headers });
  });
}
