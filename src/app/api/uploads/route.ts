import { HttpError } from "@/lib/errors";
import { handleRoute, requireUser } from "@/lib/http";
import { createUpload } from "@/lib/videos";

/** Starts an upload: { title, description?, fileName, mimeType, sizeBytes } → { videoId, chunkSize, totalChunks } */
export function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    let input: unknown;
    try {
      input = await request.json();
    } catch {
      throw new HttpError(400, "Send the upload details as JSON.");
    }
    const upload = await createUpload(user.id, input);
    return Response.json(upload, { status: 201 });
  });
}
