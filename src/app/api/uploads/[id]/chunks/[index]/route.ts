import { HttpError } from "@/lib/errors";
import { handleRoute, readBody, requireUser } from "@/lib/http";
import { prepareChunk, storeChunk } from "@/lib/videos";

// One chunk = one Telegram upload, usually a few seconds. (Must be a literal.)
export const maxDuration = 60;

type Context = { params: Promise<{ id: string; index: string }> };

/** Receives one chunk as raw bytes and forwards it to the Telegram group. */
export function PUT(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id, index: rawIndex } = await params;
    if (!/^\d{1,6}$/.test(rawIndex)) throw new HttpError(400, "That chunk number isn't valid.");
    const index = Number(rawIndex);

    const { video, expectedSize } = await prepareChunk(user.id, id, index);
    const declared = request.headers.get("content-length");
    if (declared !== null && Number(declared) !== expectedSize) {
      throw new HttpError(400, `Chunk ${index} should be ${expectedSize} bytes, but ${declared} were sent.`);
    }

    const data = await readBody(request, expectedSize);
    return Response.json(await storeChunk(video, index, data));
  });
}
