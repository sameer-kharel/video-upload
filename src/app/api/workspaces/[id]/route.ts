import { handleRoute, readJson, requireUser } from "@/lib/http";
import { renameWorkspace } from "@/lib/workspaces";

type Context = { params: Promise<{ id: string }> };

/** Renames a workspace (owner only): { name } */
export function PATCH(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    return Response.json(await renameWorkspace(user.id, id, await readJson(request)));
  });
}
