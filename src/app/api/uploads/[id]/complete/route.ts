import { handleRoute, requireUser } from "@/lib/http";
import { completeUpload } from "@/lib/videos";

type Context = { params: Promise<{ id: string }> };

/** Marks an upload as ready once every chunk has been stored. */
export function POST(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    return Response.json(await completeUpload(user.id, id));
  });
}
