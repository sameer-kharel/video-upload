import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { getAuth } from "@/lib/auth";

export type SessionUser = { id: string; name: string; email: string; username: string };

type SessionResult = {
  user: { id: string; name: string; email: string; username?: string | null; displayUsername?: string | null };
} | null;

function toSessionUser(result: SessionResult): SessionUser | null {
  if (!result) return null;
  const { id, name, email, username, displayUsername } = result.user;
  return { id, name, email, username: displayUsername || username || "" };
}

/** For Route Handlers: the signed-in user for this request, or null. */
export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  return toSessionUser(await getAuth().api.getSession({ headers: request.headers }));
}

/**
 * For Server Components. Reads the request, so render it inside <Suspense>.
 * Cached per request, so the header and the page share one lookup.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // Read the request first: during prerendering this is where rendering stops,
  // before any secret or database is touched.
  const requestHeaders = await headers();
  return toSessionUser(await getAuth().api.getSession({ headers: requestHeaders }));
});
