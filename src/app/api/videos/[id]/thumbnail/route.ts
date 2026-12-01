import { HttpError } from "@/lib/errors";
import { handleRoute, requireUser } from "@/lib/http";
import { getThumbnail } from "@/lib/videos";

type Context = { params: Promise<{ id: string }> };

/** The file's preview image, for members of its workspace only. */
export function GET(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    const thumbnail = await getThumbnail(id, user.id);
    const match = thumbnail ? /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(thumbnail) : null;
    if (!match) throw new HttpError(404, "No preview for this file.");
    return new Response(Buffer.from(match[2], "base64"), {
      headers: {
        "Content-Type": match[1],
        // A file's preview never changes.
        "Cache-Control": "private, max-age=604800, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
