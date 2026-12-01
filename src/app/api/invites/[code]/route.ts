import { handleRoute, requireUser } from "@/lib/http";
import { joinWorkspace } from "@/lib/workspaces";

type Context = { params: Promise<{ code: string }> };

/** Joins the workspace behind an invite link. */
export function POST(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { code } = await params;
    return Response.json(await joinWorkspace(user.id, code));
  });
}
