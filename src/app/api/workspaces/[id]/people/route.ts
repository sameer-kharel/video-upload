import { handleRoute, requireUser } from "@/lib/http";
import { searchPeople } from "@/lib/workspaces";

type Context = { params: Promise<{ id: string }> };

/** Suggestions for the "Add people" box: ?q=tes → people whose username starts with "tes"… (owner only). */
export function GET(request: Request, { params }: Context) {
  return handleRoute(async () => {
    const user = await requireUser(request);
    const { id } = await params;
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return Response.json({ people: await searchPeople(user.id, id, query) });
  });
}
