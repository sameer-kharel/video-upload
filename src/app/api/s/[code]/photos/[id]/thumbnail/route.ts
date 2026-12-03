import { HttpError } from "@/lib/errors";
import { handleRoute } from "@/lib/http";
import { getSharedThumbnail } from "@/lib/videos";
import { PUBLIC_PHOTO_HEADERS } from "@/lib/public-headers";

type Context = { params: Promise<{ code: string; id: string }> };

/** A shared photo's small preview, for the grid on the public page. */
export function GET(_request: Request, { params }: Context) {
  return handleRoute(async () => {
    const { code, id } = await params;
    const thumbnail = await getSharedThumbnail(code, id);
    const match = thumbnail ? /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(thumbnail) : null;
    if (!match) throw new HttpError(404, "No preview for this photo.");
    return new Response(Buffer.from(match[2], "base64"), {
      headers: { ...PUBLIC_PHOTO_HEADERS, "Content-Type": match[1] },
    });
  });
}
