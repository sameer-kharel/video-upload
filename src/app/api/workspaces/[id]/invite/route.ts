import { handleRoute, requireUser } from "@/lib/http";
import { resetInviteCode } from "@/lib/workspaces";

type Context = { params: Promise<{ id: string }> };

/** Makes a new invite link; the old one stops working (owner only). */
export function POST(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    return Response.json(await resetInviteCode(user.id, id));
  });
}
