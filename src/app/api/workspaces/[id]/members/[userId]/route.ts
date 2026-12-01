import { handleRoute, requireUser } from "@/lib/http";
import { removeMember } from "@/lib/workspaces";

type Context = { params: Promise<{ id: string; userId: string }> };

/** Removes a member (owner), or leaves the workspace (when userId is you). */
export function DELETE(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id, userId } = await params;
    return Response.json(await removeMember(user.id, id, userId));
  });
}
