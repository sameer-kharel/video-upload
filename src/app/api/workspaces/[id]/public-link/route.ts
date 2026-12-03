import { handleRoute, requireUser } from "@/lib/http";
import { disablePublicLink, enablePublicLink } from "@/lib/workspaces";

type Context = { params: Promise<{ id: string }> };

/** Turns the public photo link on. `{ "reset": true }` replaces it with a new one. Owners only. */
export function POST(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as { reset?: unknown } | null;
    return Response.json(await enablePublicLink(user.id, id, { reset: body?.reset === true }));
  });
}

/** Turns the public photo link off. It stops working at once. Owners only. */
export function DELETE(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    return Response.json(await disablePublicLink(user.id, id));
  });
}
