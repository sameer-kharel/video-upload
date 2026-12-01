import { handleRoute, readJson, requireUser } from "@/lib/http";
import { addMember } from "@/lib/workspaces";

type Context = { params: Promise<{ id: string }> };

/** Adds someone by username or email (owner only): { identifier } */
export function POST(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    return Response.json(await addMember(user.id, id, await readJson(request)), { status: 201 });
  });
}
