import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Fast, optimistic check: no session cookie → straight to the login page with a
// real redirect. The pages still verify the session itself; this only saves a
// round trip. API routes are deliberately not matched: they check auth on their
// own, and proxy would buffer upload bodies.
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/upload", "/videos/:path*", "/w/:path*", "/join/:path*", "/account"],
};
