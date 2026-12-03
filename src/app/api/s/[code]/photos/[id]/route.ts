import { HttpError } from "@/lib/errors";
import { contentDisposition, handleRoute } from "@/lib/http";
import { getSharedPhoto, openVideoStream, recordDownload, VIEWABLE_IMAGE_TYPES } from "@/lib/videos";
import { PUBLIC_PHOTO_HEADERS } from "@/lib/public-headers";

// A large photo can take a while to fetch from storage. (Must be a literal.)
export const maxDuration = 300;

type Context = { params: Promise<{ code: string; id: string }> };

/**
 * A photo from a public link, for anyone who has the link (no account needed).
 * Shown in the browser by default; `?download=1` saves the original instead.
 */
export function GET(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const { code, id } = await params;
    const download = new URL(request.url).searchParams.has("download");
    const { video, chunks } = await getSharedPhoto(code, id);
    if (!download && !VIEWABLE_IMAGE_TYPES.has(video.mimeType)) {
      throw new HttpError(404, "This photo can't be shown in the browser. Download it instead.");
    }

    const body = await openVideoStream(chunks, video.chunkSize, { start: 0, end: video.sizeBytes - 1 });
    if (download) {
      await recordDownload(video.id).catch((error: unknown) => console.error("Couldn't count the download:", error));
    }
    return new Response(body, {
      headers: {
        ...PUBLIC_PHOTO_HEADERS,
        "Content-Type": video.mimeType,
        "Content-Length": String(video.sizeBytes),
        "Content-Disposition": contentDisposition(video.fileName, download ? "attachment" : "inline"),
      },
    });
  });
}
