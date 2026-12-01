import { after } from "next/server";
import { handleRoute, requireUser } from "@/lib/http";
import { deleteFile, removeStoredParts } from "@/lib/videos";

type Context = { params: Promise<{ id: string }> };

/** Deletes a file (its uploader or the workspace owner). Storage is cleaned up after responding. */
export function DELETE(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    const { workspaceId, parts } = await deleteFile(id, user.id);
    after(() => removeStoredParts(parts));
    return Response.json({ deleted: true, workspaceId });
  });
}
