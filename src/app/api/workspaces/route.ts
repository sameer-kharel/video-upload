import { handleRoute, readJson, requireUser } from "@/lib/http";
import { createWorkspace } from "@/lib/workspaces";

/** Creates a shared workspace owned by you: { name } → { id, name } */
export function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    return Response.json(await createWorkspace(user.id, await readJson(request)), { status: 201 });
  });
}
